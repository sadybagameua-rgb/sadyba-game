import { assumptions } from '../../core/config';
import { dateForGameMinute } from '../../core/calendar';
import { machineRepairReadyMinute } from '../../core/machineWork';
import { getCrop, getMachine } from '../../data/catalog';
import type { ActiveTaskV40, WorldStateV41 } from '../../core/types';
import { fieldLabel } from './labels';
import { taskLabel } from './newsTicker';
import { marketName } from './market';
import { MARKET_IDS } from '../../core/market';

export interface CalendarEntry {
  id: string; kind: 'WINDOW' | 'MATURITY' | 'TASK' | 'TO250' | 'LEASE' | 'PAYROLL' | 'RISK' | 'NOTICE' | 'PRICE_ALERT';
  title: string; detail: string; urgency: 'NOW' | 'SOON' | 'LATER'; fieldId?: string;
  openTarget: { route: string; fieldId?: string };
}
export interface CalendarDay { date: string; entries: CalendarEntry[] }

function taskDelay(state: WorldStateV41, task: ActiveTaskV40): number | null {
  if (task.kind === 'DELIVERY' || task.executor !== 'OWN') return 0;
  const units = state.machines.filter((unit) => task.machineUnitIds?.includes(unit.unitId) || task.machineUnitId === unit.unitId);
  let delay = 0;
  for (const unit of units.filter((unit) => unit.fault)) {
    const ready = machineRepairReadyMinute(unit);
    if (ready === null) return null;
    delay = Math.max(delay, ready - state.gameMinute);
  }
  const worker = state.workers.find((worker) => worker.workerId === task.operatorWorkerId);
  return Math.max(0, delay, (worker?.sickUntilMinute ?? 0) - state.gameMinute);
}

export function selectFarmCalendar(state: WorldStateV41, horizonDays = 56): CalendarDay[] {
  if (!Number.isInteger(horizonDays) || horizonDays <= 0) throw new Error('INVALID_CALENDAR_HORIZON');
  const end = state.gameMinute + horizonDays * 1440;
  const days = new Map<string, CalendarEntry[]>();
  const add = (minute: number, entry: Omit<CalendarEntry, 'urgency'>) => {
    if (minute < state.gameMinute || minute > end) return;
    const date = dateForGameMinute(minute);
    const entries = days.get(date) ?? [];
    entries.push({ ...entry, urgency: minute - state.gameMinute <= 1440 ? 'NOW'
      : minute - state.gameMinute <= 7 * 1440 ? 'SOON' : 'LATER' });
    days.set(date, entries);
  };
  const year = Number(state.calendarDate.slice(0, 4));
  const minuteForDate = (date: string) => state.gameMinute - state.gameMinute % 1440
    + (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${state.calendarDate}T00:00:00Z`)) / 60_000;
  for (const field of state.fields) {
    const label = fieldLabel(field, state);
    const target = { route: '#/mapa', fieldId: field.fieldId };
    const cropId = field.cropId ?? field.plannedCropId;
    if (cropId) {
      const crop = getCrop(cropId);
      const window = field.cropId ? crop.harvestWindow : crop.sowingWindow;
      for (const windowYear of [year, year + 1]) {
        for (const boundary of ['start', 'end'] as const) {
          add(minuteForDate(`${windowYear}-${window[boundary]}`) + (boundary === 'end' ? 1439 : 0), { id: `window:${field.fieldId}:${windowYear}:${boundary}`, kind: 'WINDOW',
            title: `${label} · ${boundary === 'start' ? 'відкривається' : 'закривається'} вікно ${field.cropId ? 'збирання' : 'сівби'}`,
            detail: crop.name, fieldId: field.fieldId, openTarget: target });
        }
      }
      if (field.stage === 'GROWING') add(state.gameMinute + field.growthRemainingMinutes,
        { id: `maturity:${field.fieldId}`, kind: 'MATURITY', title: `${label} · дозрівання`, detail: crop.name,
          fieldId: field.fieldId, openTarget: target });
    }
    if (field.tenure === 'LEASED' && field.leaseUntilMinute !== null) {
      add(field.leaseUntilMinute - assumptions.fieldLeaseRenewWindowDays * 1440, { id: `renew-window:${field.fieldId}`, kind: 'LEASE',
        title: `${label} · можна продовжити оренду`, detail: 'Продовження потребує вашого рішення.', fieldId: field.fieldId, openTarget: target });
      add(field.leaseUntilMinute, { id: `lease:${field.fieldId}`, kind: 'LEASE', title: `${label} · строк оренди`,
        detail: field.cropId ? 'За активного посіву оренда завершиться після збирання.' : 'Оренда завершиться без автоматичного списання.',
        fieldId: field.fieldId, openTarget: target });
    }
  }
  for (const task of state.activeTasks) {
    const delay = taskDelay(state, task);
    if (delay === null) continue;
    const fieldId = task.kind === 'DELIVERY' ? undefined : task.targetFieldId;
    add(state.gameMinute + delay + task.remainingMinutes, { id: `task:${task.taskId}`, kind: 'TASK',
      title: `Завершення: ${taskLabel(task.kind)}`, detail: delay > 0 ? 'Враховано відомий ремонт або лікарняний.' : 'За поточним залишком роботи.',
      fieldId, openTarget: fieldId ? { route: '#/mapa', fieldId } : { route: '#/tekhnika' } });
    if (task.kind === 'DELIVERY' || task.executor !== 'OWN' || !task.operationHours) continue;
    const rate = task.operationHours / task.durationMinutes;
    for (const unit of state.machines.filter((unit) => task.machineUnitIds?.includes(unit.unitId) || task.machineUnitId === unit.unitId)) {
      const hours = assumptions.to250IntervalEngineHours - unit.hoursSinceTo250;
      if (hours <= 0 || hours / rate > task.remainingMinutes) continue;
      add(state.gameMinute + delay + Math.ceil(hours / rate), { id: `to:${unit.unitId}`, kind: 'TO250',
        title: `ТО-250 · ${getMachine(unit.modelId).name}`, detail: 'За мотогодинами вже запущеної роботи.',
        openTarget: { route: '#/tekhnika' } });
    }
  }
  if (state.workers.length || state.payrollArrearsUah > 0) {
    for (let day = Math.floor(state.gameMinute / 1440) + 1; day * 1440 <= end; day++) {
      const date = dateForGameMinute(day * 1440);
      if (date.slice(8, 10) !== assumptions.payrollDayOfMonth
        || date.slice(0, 7) === dateForGameMinute((day - 1) * 1440).slice(0, 7)) continue;
      add(day * 1440, { id: `payroll:${date}`, kind: 'PAYROLL', title: 'Зарплата · день виплати',
        detail: 'За чинними окладами та відомими лікарняними.', openTarget: { route: '#/mapa/hospodarstvo/groshi' } });
    }
  }
  for (const risk of state.riskEvents.filter((risk) => risk.resolvedOptionId === null && risk.deadlineMinute !== null)) {
    add(risk.deadlineMinute!, { id: `risk:${risk.eventId}`, kind: 'RISK', title: 'Дедлайн рішення',
      detail: risk.options.find((option) => option.id === risk.defaultOptionId)!.label,
      fieldId: state.fields.some((field) => field.fieldId === risk.targetId) ? risk.targetId! : undefined,
      openTarget: { route: `#/mapa?risk=${encodeURIComponent(risk.eventId)}` } });
  }
  for (const worker of state.workers.filter((worker) => worker.notice)) {
    add(worker.notice!.untilMinute, { id: `notice:${worker.workerId}`, kind: 'NOTICE', title: 'Строк попередження про звільнення',
      detail: 'Якщо причина не усунена і працівник не зайнятий, він звільниться.', openTarget: { route: '#/pratsivnyky' } });
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b))
    .map(([date, entries]) => ({ date, entries: entries.sort((a, b) => a.id.localeCompare(b.id)) }));
}

export function selectUndatedCalendar(state: WorldStateV41): CalendarEntry[] {
  const entries: CalendarEntry[] = state.priceAlerts.map((alert) => {
    const id = MARKET_IDS.find((id) => id === alert.marketId);
    if (!id) throw new Error(`INVALID_PRICE_ALERT:${alert.marketId}`);
    return { id: `alert:${id}`, kind: 'PRICE_ALERT', title: `Ціновий сигнал · ${marketName(id)}`,
      detail: `${alert.direction === 'ABOVE' ? 'Не нижче' : 'Не вище'} ${alert.targetUahPerTon.toLocaleString('uk-UA')} ₴.`,
      urgency: 'LATER', openTarget: { route: `#/bazar?item=${id}` } };
  });
  for (const task of state.activeTasks.filter((task) => taskDelay(state, task) === null)) {
    entries.push({ id: `blocked:${task.taskId}`, kind: 'TASK', title: `${taskLabel(task.kind)} · призупинено`,
      detail: 'Дату завершення буде визначено після початку ремонту.', urgency: 'NOW', openTarget: { route: '#/tekhnika' } });
  }
  return entries;
}
