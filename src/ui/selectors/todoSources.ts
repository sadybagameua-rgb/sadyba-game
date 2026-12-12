import { assumptions } from '../../core/config';
import { dateForGameMinute } from '../../core/calendar';
import { marketPrice } from '../../core/market';
import { nextPayrollDate } from '../../core/staffing';
import { projectV41ToV39, projectV41ToV40, projectV41ForExecution } from '../../core/saveV41Migration';
import { riskDescription } from '../../core/riskChoices';
import type { WorldStateV41 } from '../../core/types';
import { getCrop, getMachine, MARKET_IDS } from '../../data/catalog';
import { formatGameDate, formatGameDateTime, formatMoney, formatPricePerTon, formatTons } from '../format';
import { fieldLabel, productLabel } from './labels';
import { effectiveHistory, marketPriceText } from './market';
import { selectLoopStep } from './loopStep';
import { workerIdentity } from './workerIdentity';
import type { TodoItem } from './todo';
import { selectNextExpansion } from './nextExpansion';
import { explainRefusal } from './action';
import { machineFieldTask } from '../../core/machineRisks';
import { machineRepairReadyMinute } from '../../core/machineWork';
import { checkServiceMachineFor } from '../../core/fleet';

const navigation = (label: string, route: string): TodoItem['primary'] => ({
  label, route, attr: '', enabled: true, reason: null, nextStep: null,
});

export function selectFieldTodo(state: WorldStateV41): TodoItem[] {
  const projected = projectV41ForExecution(state);
  return state.fields.flatMap((field) => {
    const cropId = field.plannedCropId ?? field.cropId ?? 'C-03';
    const step = selectLoopStep(projected, cropId, field.fieldId, Boolean(field.plannedCropId));
    if (!step.primary.enabled) return [];
    const commands = step.primary.commands ?? (step.primary.command ? [step.primary.command] : undefined);
    const crop = getCrop(cropId);
    const window = field.stage === 'READY' ? crop.harvestWindow : crop.sowingWindow;
    const today = state.calendarDate.slice(5);
    const dueText = (step.id === 'SOW' || step.id === 'HARVEST') && today >= window.start && today <= window.end
      ? `Вікно до ${formatGameDate(`${state.calendarDate.slice(0, 4)}-${window.end}`)}`
      : step.nextEvent ? `${step.nextEvent.text} · ${formatGameDate(step.nextEvent.date)}` : null;
    return [{
      id: `field:${field.fieldId}`, kind: 'FIELD', title: `${fieldLabel(field, state)} · ${step.title}`,
      detail: step.detail || step.primary.label, urgency: 'NOW',
      dueText,
      primary: { label: step.primary.label, attr: step.primary.attr, commands,
        enabled: true, reason: null, nextStep: null },
      mapTarget: { fieldId: field.fieldId },
    }];
  });
}

export function selectRiskTodo(state: WorldStateV41): TodoItem[] {
  return state.riskEvents.filter((risk) => risk.resolvedOptionId === null).map((risk) => {
    const targetField = risk.kind === 'MACHINE_FAULT' && risk.targetId ? machineFieldTask(state, risk.targetId)?.targetFieldId : risk.targetId;
    const field = state.fields.find((item) => item.fieldId === targetField);
    const kind = { HAIL: 'Град', PEST: 'Шкідники', MACHINE_FAULT: 'Поломка', WORKER_ILL: 'Хвороба', MARKET_NEWS: 'Новини ринку' }[risk.kind];
    return {
      id: `risk:${risk.eventId}`, kind: 'RISK', title: `${field ? `${fieldLabel(field, state)} · ` : ''}${kind}`,
      detail: riskDescription(state, risk),
      urgency: risk.deadlineMinute !== null && risk.deadlineMinute - state.gameMinute <= 1440 ? 'NOW' : 'SOON',
      dueText: risk.deadlineMinute === null ? null : `Рішення до ${formatGameDateTime(dateForGameMinute(risk.deadlineMinute), risk.deadlineMinute % 1440)}`,
      primary: navigation('Розглянути рішення', `#/mapa?risk=${encodeURIComponent(risk.eventId)}`),
      mapTarget: null,
    };
  });
}

export function selectMachineTodo(state: WorldStateV41): TodoItem[] {
  return state.machines.flatMap((machine): TodoItem[] => {
    const name = getMachine(machine.modelId).name;
    const task = machineFieldTask(state, machine.unitId);
    const action = (serviceType: 'REPAIR' | 'TO250'): TodoItem['primary'] => {
      const code = checkServiceMachineFor(machine, Boolean(task), state.balance.UAH, serviceType);
      const availability = state.isPaused ? explainRefusal('GAME_PAUSED') : code ? explainRefusal(code)
        : { enabled: true, reason: null, nextStep: null };
      const ready = machineRepairReadyMinute(machine);
      if (ready !== null && !availability.enabled) availability.reason = `Ремонт завершиться ${formatGameDate(dateForGameMinute(ready))}.`;
      return { ...availability, attr: '', label: serviceType === 'REPAIR' ? 'Ремонт' : 'Виконати ТО-250',
        commands: [{ commandKey: `todo-machine:${machine.unitId}:${serviceType}:${state.gameMinute}`,
          commandType: 'SERVICE_MACHINE', payload: { unitId: machine.unitId, serviceType }, issuedAtGameMinute: state.gameMinute }] };
    };
    if (machine.fault || machine.conditionPct <= 10) return [{
      id: `fault:${machine.unitId}`, kind: 'MACHINE', title: `${name} · потрібен ремонт`,
      detail: machine.fault ? `Ремонт: ${formatMoney(machine.fault.repairCostUah)} · ${machine.fault.repairDays} діб.` : 'Техніка несправна і не може працювати.',
      urgency: 'NOW', dueText: null, primary: action('REPAIR'), mapTarget: task ? { fieldId: task.targetFieldId } : { yard: true },
    }];
    if (machine.hoursSinceTo250 < assumptions.to250IntervalEngineHours * 0.9) return [];
    const overdue = machine.hoursSinceTo250 > assumptions.to250IntervalEngineHours;
    return [{
      id: `service:${machine.unitId}`, kind: 'MACHINE',
      title: `${name} · ${overdue ? 'ТО-250 прострочене' : 'ТО-250 скоро'}`,
      detail: `${machine.hoursSinceTo250} мотогодин після ТО · ${formatMoney(assumptions.to250ServiceCostUah)}.`,
      urgency: overdue ? 'NOW' : 'SOON', dueText: null,
      primary: action('TO250'), mapTarget: { yard: true },
    }];
  });
}

export function selectWorkerTodo(state: WorldStateV41): TodoItem[] {
  return state.workers.flatMap((worker): TodoItem[] => {
    const name = workerIdentity(state.seed, worker).fullName;
    const common = { kind: 'WORKER' as const, dueText: null, primary: navigation('До людей', '#/pratsivnyky'), mapTarget: { yard: true as const } };
    const items: TodoItem[] = [];
    if (worker.notice) items.push({ ...common, id: `notice:${worker.workerId}`, title: `${name} · попередження про звільнення`,
      detail: `Останній день: ${formatGameDate(dateForGameMinute(worker.notice.untilMinute))}.`, urgency: 'NOW' });
    if (worker.raise) items.push({ ...common, id: `raise:${worker.workerId}`, title: `${name} · запит на підвищення`,
      detail: `Просить ${formatMoney(worker.raise.requestedSalaryUah)}/міс.`, urgency: 'SOON' });
    if (worker.sickUntilMinute !== null && worker.sickUntilMinute > state.gameMinute
      && !state.workers.some((other) => other.workerId !== worker.workerId && other.specialtyId === worker.specialtyId
        && (other.sickUntilMinute === null || other.sickUntilMinute <= state.gameMinute) && !other.training && other.fatiguePct < assumptions.fatigueBlockPct)) {
      items.push({ ...common, id: `ill:${worker.workerId}`, title: `${name} · хворіє, заміни немає`,
        detail: `Не працює до ${formatGameDate(dateForGameMinute(worker.sickUntilMinute))}.`, urgency: 'NOW',
        primary: navigation('Найняти заміну', '#/pratsivnyky/naimannia') });
    }
    const planned = state.fields.some((field) => field.plannedCropId || field.cropId)
      && state.machines.some((machine) => getMachine(machine.modelId).specialtyId === worker.specialtyId);
    if (worker.fatiguePct >= assumptions.fatigueBlockPct && planned) items.push({ ...common, id: `fatigue:${worker.workerId}`,
      title: `${name} · потрібен відпочинок`, detail: 'Дайте втомленому оператору відпочити до наступної доби.', urgency: 'SOON' });
    return items;
  });
}

export function selectMarketTodo(state: WorldStateV41): TodoItem[] {
  const items: TodoItem[] = state.priceAlerts.flatMap((alert) => {
    const marketId = MARKET_IDS.find((id) => id === alert.marketId);
    if (!marketId) throw new Error('INVALID_PRICE_ALERT');
    const price = marketPrice(state, marketId);
    if (alert.direction === 'ABOVE' ? price < alert.targetUahPerTon : price > alert.targetUahPerTon) return [];
    return [{ id: `alert:${alert.marketId}`, kind: 'MARKET', title: `${productLabel(alert.marketId)} · ціновий сигнал`,
      detail: `Ціна ${marketPriceText(marketId, price)} · ваш поріг ${marketPriceText(marketId, alert.targetUahPerTon)}.`,
      urgency: 'NOW', dueText: null, primary: navigation('До Базару', '#/bazar'), mapTarget: null }];
  });
  for (const [index, line] of state.eventLog.entries()) {
    if (!line.startsWith(state.calendarDate) || !line.includes('Ціновий сигнал:')) continue;
    items.push({ id: `price-signal:${index}`, kind: 'MARKET', title: 'Ціновий сигнал спрацював',
      detail: line.slice(line.indexOf('Ціновий сигнал:') + 'Ціновий сигнал:'.length).trim(),
      urgency: 'NOW', dueText: null, primary: navigation('До Базару', '#/bazar'), mapTarget: null });
  }
  const projected = projectV41ToV39(state);
  for (const batch of state.batches) {
    const available = batch.quantityTons - batch.reservedTons;
    if (available <= 0 || state.gameMinute - batch.harvestedAtMinute < 14 * 1440) continue;
    const cropId = batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08';
    const history = effectiveHistory(projected, cropId).slice(-30);
    if (!history.length) continue;
    const price = marketPrice(state, cropId);
    const average = history.reduce((sum, value) => sum + value, 0) / history.length;
    if (price <= average) continue;
    items.push({ id: `sale:${batch.batchId}`, kind: 'MARKET', title: `${productLabel(batch.skuCode)} · нагода продати`,
      detail: `${formatTons(available)} на складі; ціна ${formatPricePerTon(price)} вища за середню ${formatPricePerTon(average)}.`,
      urgency: 'NOW', dueText: null, primary: navigation('До Базару', '#/bazar'), mapTarget: null });
  }
  return items;
}

export function selectGoalTodo(state: WorldStateV41): TodoItem[] {
  if (!state.fields.some((field) => field.cropId || state.cycleHistory.some((cycle) => cycle.fieldId === field.fieldId))) return [];
  const projected = projectV41ToV40(state);
  const expansion = selectNextExpansion(projected);
  const items: TodoItem[] = [];
  const second = expansion.find((item) => item.id === 'SECOND_FIELD');
  if (second && (state.fields[0]?.cropId || state.cycleHistory.some((cycle) => cycle.fieldId === state.fields[0]?.fieldId))) {
    if (!second.parcelId || !second.cropId || !second.sowingDate) throw new Error('SECOND_FIELD_FORECAST_MISSING');
    const availability = state.isPaused ? explainRefusal('GAME_PAUSED', projected)
      : !second.enabled ? explainRefusal('INSUFFICIENT_FUNDS', projected)
        : { enabled: true, reason: null, nextStep: null };
    items.push({ id: 'goal:second-field', kind: 'GOAL', title: `Друге поле: ${getCrop(second.cropId).name.toLowerCase()}`,
      detail: second.detail, urgency: 'SOON', dueText: null,
      primary: { ...availability, label: 'Орендувати', attr: '', route: '#/polya',
        commands: [
          { commandKey: `todo-rent-${second.parcelId}-${state.gameMinute}`, commandType: 'RENT_PARCEL',
            payload: { parcelId: second.parcelId }, issuedAtGameMinute: state.gameMinute },
          { commandKey: `todo-plan-${second.parcelId}-${state.gameMinute}`, commandType: 'SELECT_CROP',
            payload: { fieldId: second.parcelId, cropId: second.cropId }, issuedAtGameMinute: state.gameMinute },
        ] },
      mapTarget: { fieldId: second.parcelId } });
  }
  const equipment = expansion.find((item) => item.id === 'OWN_EQUIPMENT');
  if (equipment) items.push({ id: 'goal:equipment', kind: 'GOAL', title: 'Власна техніка', detail: equipment.detail,
    urgency: 'LATER', dueText: null, primary: navigation('До магазину', '#/tekhnika/kupivlia'), mapTarget: { yard: true } });
  return items;
}

export function selectMoneyTodo(state: WorldStateV41): TodoItem[] {
  const payrollDate = nextPayrollDate(state.calendarDate);
  const untilPayroll = (Date.parse(`${payrollDate}T00:00:00Z`) - Date.parse(`${state.calendarDate}T00:00:00Z`)) / 60000;
  const due = state.payrollArrearsUah + (untilPayroll <= 14 * 1440
    ? state.workers.reduce((sum, worker) => sum + worker.monthlySalaryUah, 0) : 0);
  if (due <= state.balance.UAH) return [];
  return [{ id: 'money:payroll', kind: 'MONEY', title: 'Каса не покриває найближчі виплати',
    detail: `Не вистачає ${formatMoney(due - state.balance.UAH)} на зарплату; продайте частину урожаю.`,
    urgency: state.payrollArrearsUah > 0 ? 'NOW' : 'SOON',
    dueText: state.payrollArrearsUah > 0 ? 'Є заборгованість' : `Виплата ${formatGameDate(payrollDate)}`,
    primary: navigation('До Базару', '#/bazar'), mapTarget: null }];
}

export function selectWeeklyTodo(state: WorldStateV41): TodoItem[] {
  const week = Math.floor(state.gameMinute / (7 * 1440));
  const items: TodoItem[] = [];
  if (state.weeklySummary.lastWeekIndex < week) items.push({
    id: 'weekly:summary', kind: 'WEEKLY', title: 'Тижневий підсумок не переглянуто',
    detail: `Минуло ${week - state.weeklySummary.lastWeekIndex} тижнів після останнього перегляду.`,
    urgency: 'SOON', dueText: null, primary: navigation('До огляду', '#/mapa/hospodarstvo/oglyad'), mapTarget: null,
  });
  if (state.pendingReturnReport) items.push({
    id: 'weekly:return', kind: 'WEEKLY', title: 'Поки вас не було',
    detail: `${formatGameDate(dateForGameMinute(state.pendingReturnReport.fromMinute))} — ${formatGameDate(dateForGameMinute(state.pendingReturnReport.toMinute))}.`,
    urgency: 'NOW', dueText: null, primary: navigation('До огляду', '#/mapa/hospodarstvo/oglyad'), mapTarget: null,
  });
  return items;
}
