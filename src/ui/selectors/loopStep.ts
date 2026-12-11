import { getAgronomy, getCrop, getInput } from '../../data/catalog';
import { dateForGameMinute } from '../../core/calendar';
import { fertilizerPlan, herbicideNeedL, seedNeedKg, yieldFactors } from '../../core/agronomy';
import { getField, taskForField } from '../../core/fields';
import { fieldRentUah } from '../../core/lease';
import { quoteOperation } from '../../core/operations';
import { selectCropForecast } from './cropForecast';
import { selectNextExpansion } from './nextExpansion';
import type { ActiveTaskV40, CommandV40, CropId, Executor, FieldV40, InputId, OperationId, WorldStateV40 } from '../../core/types';

export type LoopStepId = 'RENT' | 'SOIL' | 'CROP' | 'INPUTS' | 'TILL' | 'FERTILIZE'
  | 'SOW' | 'SPRAY' | 'GROW' | 'HARVEST' | 'SELL' | 'REVIEW';
export interface LoopAction {
  label: string;
  attr: string;
  command?: CommandV40;
  enabled: boolean;
  code: string | null;
  costText: string | null;
  commands?: CommandV40[];
}
export interface NextEventHint { text: string; date: string; inDays: number }
export interface LoopStepView {
  id: LoopStepId;
  index: number;
  total: 12;
  title: string;
  detail: string;
  primary: LoopAction;
  secondary: LoopAction[];
  nextEvent: NextEventHint | null;
  fieldId: string;
}

export interface LoopStepFieldIndex {
  field: FieldV40;
  task: ActiveTaskV40 | null;
  unsoldBatch: WorldStateV40['batches'][number] | null;
  unreviewedCycle: boolean;
  reviewedCycle: boolean;
}

const ORDER: LoopStepId[] = ['RENT', 'SOIL', 'CROP', 'INPUTS', 'TILL', 'FERTILIZE', 'SOW', 'SPRAY', 'GROW', 'HARVEST', 'SELL', 'REVIEW'];

function action(
  label: string,
  attr: string,
  enabled = true,
  code: string | null = null,
  costText: string | null = null,
  command?: CommandV40,
  commands?: CommandV40[],
): LoopAction {
  return {
    label, attr, enabled, code, costText,
    ...(command ? { command } : {}),
    ...(commands ? { commands } : {}),
  };
}

function commandKey(state: WorldStateV40, commandType: CommandV40['commandType']): string {
  return `loop-${commandType}-${state.gameMinute}-${state.processedCommandKeys.length}`;
}

function eventHint(state: WorldStateV40, text: string, minute: number): NextEventHint {
  const date = dateForGameMinute(minute);
  return { text, date, inDays: Math.max(0, Math.ceil((minute - state.gameMinute) / 1440)) };
}

function quoteFor(state: WorldStateV40, fieldId: string, operation: OperationId, cropId: CropId) {
  const own = quoteOperation(state, fieldId, operation, 'OWN', cropId);
  const contractor = quoteOperation(state, fieldId, operation, 'CONTRACTOR', cropId);
  const executor: Executor = own.ok ? 'OWN' : 'CONTRACTOR';
  return { executor, selected: executor === 'OWN' ? own : contractor, own, contractor };
}

function hasAllInputs(state: WorldStateV40, fieldId: string, cropId: CropId, fieldOverride?: FieldV40): boolean {
  const field = fieldOverride ?? getField(state, fieldId);
  const seedId = getCrop(cropId).seedSku as InputId;
  if (state.inputs[seedId].quantity < seedNeedKg(field, cropId)) return false;
  if (fertilizerPlan(field, cropId).some((item) => state.inputs[item.inputId].quantity < item.totalKg)) return false;
  return state.inputs['HERB-01'].quantity >= herbicideNeedL(field);
}

function inputPurchasePlan(state: WorldStateV40, fieldId: string, cropId: CropId): Array<{
  inputId: InputId;
  quantity: number;
  cost: number;
  command: CommandV40;
}> {
  const field = getField(state, fieldId);
  const crop = getCrop(cropId);
  const requirements: Array<{ inputId: InputId; quantity: number }> = [
    { inputId: crop.seedSku as InputId, quantity: seedNeedKg(field, cropId) },
    ...fertilizerPlan(field, cropId).map((item) => ({ inputId: item.inputId, quantity: item.totalKg })),
    { inputId: 'HERB-01', quantity: herbicideNeedL(field) },
  ];
  const plan: Array<{ inputId: InputId; quantity: number; cost: number; command: CommandV40 }> = [];
  for (const requirement of requirements) {
    const shortfall = requirement.quantity - state.inputs[requirement.inputId].quantity;
    if (shortfall <= 0) continue;
    const item = getInput(requirement.inputId);
    const quantity = Math.ceil(shortfall / item.packUnits) * item.packUnits;
    const cost = Math.ceil(quantity * item.priceUahPerUnit);
    const offset = plan.length;
    plan.push({
      inputId: requirement.inputId,
      quantity,
      cost,
      command: {
        commandKey: `loop-BUY_INPUT-${state.gameMinute}-${state.processedCommandKeys.length + offset}`,
        commandType: 'BUY_INPUT',
        payload: { inputId: requirement.inputId, quantity },
        issuedAtGameMinute: state.gameMinute,
      },
    });
  }
  return plan;
}

function fieldOperationCommand(
  state: WorldStateV40,
  operation: OperationId,
  fieldId: string,
  cropId: CropId,
  executor: Executor,
): CommandV40 {
  const common = {
    commandKey: commandKey(state, operation === 'SOW' ? 'SOW_CROP'
      : operation === 'HARVEST' ? 'HARVEST_FIELD'
        : operation === 'FERTILIZE' ? 'FERTILIZE_FIELD'
          : operation === 'TILL' ? 'TILL_FIELD' : 'SPRAY_FIELD'),
    issuedAtGameMinute: state.gameMinute,
  };
  if (operation === 'SOW') {
    return { ...common, commandType: 'SOW_CROP', payload: { fieldId, cropId, executor } };
  }
  if (operation === 'HARVEST') {
    return { ...common, commandType: 'HARVEST_FIELD', payload: { fieldId, executor } };
  }
  if (operation === 'FERTILIZE') {
    return { ...common, commandType: 'FERTILIZE_FIELD', payload: { fieldId, executor, cropId } };
  }
  if (operation === 'TILL') {
    return { ...common, commandType: 'TILL_FIELD', payload: { fieldId, executor } };
  }
  return { ...common, commandType: 'SPRAY_FIELD', payload: { fieldId, executor } };
}

export function selectLoopStep(
  state: WorldStateV40,
  selectedCropId: CropId,
  fieldId = 'FIELD-01',
  cropChoiceConfirmed = false,
  fieldIndex?: LoopStepFieldIndex,
): LoopStepView {
  const field = fieldIndex?.field ?? getField(state, fieldId);
  const task = fieldIndex ? fieldIndex.task : taskForField(state, fieldId);
  const unsoldBatch = fieldIndex ? fieldIndex.unsoldBatch : state.batches.find((batch) =>
    batch.cycleRef?.startsWith(`${fieldId}#`) && batch.quantityTons > batch.reservedTons) ?? null;
  const unreviewedCycle = fieldIndex?.unreviewedCycle ?? state.cycleHistory.some((report) =>
    report.fieldId === fieldId
    && (report.soldTons >= report.harvestedTons || state.gameMinute - report.harvestedAtMinute >= 3 * 1440)
    && !state.adviser.seenTipIds.includes(`cycle-summary:${fieldId}#${report.cycleNo}`));
  const reviewedCycle = fieldIndex?.reviewedCycle ?? state.cycleHistory.some((report) =>
    report.fieldId === fieldId
    && state.adviser.seenTipIds.includes(`cycle-summary:${fieldId}#${report.cycleNo}`));
  const crop = getCrop(selectedCropId);
  const agronomy = getAgronomy(selectedCropId);
  let id: LoopStepId;
  if (field.tenure === 'NONE') id = 'RENT';
  else if (!field.soilAnalyzed && !field.soilAnalysisSkipped) id = 'SOIL';
  else if (field.stage === 'READY' || field.stage === 'HARVESTING') id = 'HARVEST';
  else if (unsoldBatch) id = 'SELL';
  else if (field.stage === 'GROWING' || field.stage === 'SOWN') {
    const weedWindowOpen = field.progressPct >= agronomy.weedWindowPct[0];
    id = field.growth && !field.growth.weedsControlled && !field.growth.weedWindowMissed && weedWindowOpen
      ? 'SPRAY' : 'GROW';
  } else if ((unreviewedCycle || reviewedCycle) && !field.cropId) id = 'REVIEW';
  else if (!field.cropId && !field.plannedCropId && !cropChoiceConfirmed) id = 'CROP';
  else if (!hasAllInputs(state, fieldId, selectedCropId, field)) id = 'INPUTS';
  else if (!field.tilled) id = 'TILL';
  else if (fertilizerPlan(field, selectedCropId).length > 0
    && field.appliedNpk.n === 0 && field.appliedNpk.p === 0 && field.appliedNpk.k === 0) id = 'FERTILIZE';
  else id = 'SOW';

  const stepIndex = ORDER.indexOf(id) + 1;
  const busy = Boolean(task);
  const rent = fieldRentUah(field);
  const amountAvailable = state.balance.UAH;
  let title = '';
  let detail = '';
  let primary = action('Посіви ростуть', 'data-action="goal"', false, 'WAITING_FOR_CROP_GROWTH');
  let secondary: LoopAction[] = [];
  let nextEvent: NextEventHint | null = null;

  if (id === 'RENT') {
    title = 'Орендуйте перше поле';
    primary = action(`Орендувати · ${rent.toLocaleString('uk-UA')} ₴`, 'data-action="goal"',
      !state.isPaused && amountAvailable >= rent,
      state.isPaused ? 'GAME_PAUSED' : amountAvailable >= rent ? null : 'INSUFFICIENT_FUNDS', `${rent} ₴`,
      { commandKey: commandKey(state, 'RENT_FIELD'), commandType: 'RENT_FIELD', payload: { fieldId }, issuedAtGameMinute: state.gameMinute });
  } else if (id === 'SOIL') {
    title = 'Перевірте ґрунт перед сівбою';
    const enabled = !state.isPaused && !busy && amountAvailable >= 4_000;
    primary = action('Здати ґрунт на аналіз · 4 000 ₴', 'data-action="goal"', enabled,
      busy ? 'FIELD_BUSY' : state.isPaused ? 'GAME_PAUSED'
        : amountAvailable >= 4_000 ? null : 'INSUFFICIENT_FUNDS', '4 000 ₴',
      { commandKey: commandKey(state, 'ANALYZE_SOIL'), commandType: 'ANALYZE_SOIL', payload: { fieldId }, issuedAtGameMinute: state.gameMinute });
    secondary = [action('Пропустити аналіз', 'data-loop-skip-soil', !state.isPaused && !busy,
      busy ? 'FIELD_BUSY' : state.isPaused ? 'GAME_PAUSED' : null, null,
      { commandKey: commandKey(state, 'SKIP_SOIL_ANALYSIS'), commandType: 'SKIP_SOIL_ANALYSIS',
        payload: { fieldId }, issuedAtGameMinute: state.gameMinute })];
  } else if (id === 'CROP') {
    const forecast = selectCropForecast(state, fieldId, selectedCropId);
    title = 'Оберіть культуру';
    detail = 'Порівняйте прогноз і виберіть культуру перед закупівлею вводів.';
    primary = action(`Обрати ${selectedCropId === 'C-08' ? 'сою' : 'ячмінь'} · ${forecast.profitUah.toLocaleString('uk-UA')} ₴ (прогноз)`,
      'data-loop-focus-crop', true);
    secondary = [action('Порівняти прогноз', 'data-open-crop-forecast')];
  } else if (id === 'INPUTS') {
    const plan = inputPurchasePlan(state, fieldId, selectedCropId);
    if (!plan.length) throw new Error('LOOP_INPUT_REQUIREMENT_MISSING');
    const cost = plan.reduce((sum, item) => sum + item.cost, 0);
    title = 'Підготуйте насіння й засоби';
    detail = plan.map(({ inputId, quantity }) => {
      const definition = getInput(inputId);
      return `${definition.name} · ${quantity} ${definition.unit}`;
    }).join(' · ');
    const enabled = !state.isPaused && amountAvailable >= cost;
    primary = action(`Купити все за планом · ${cost.toLocaleString('uk-UA')} ₴`,
      'data-action="goal"', enabled, enabled ? null : state.isPaused ? 'GAME_PAUSED' : 'INSUFFICIENT_FUNDS', `${cost} ₴`,
      enabled ? plan[0]!.command : undefined, enabled ? plan.map((item) => item.command) : undefined);
  } else if (id === 'TILL' || id === 'FERTILIZE' || id === 'SOW' || id === 'SPRAY' || id === 'HARVEST') {
    const operation = id;
    const quotes = quoteFor(state, fieldId, operation, selectedCropId);
    const { executor, selected } = quotes;
    title = {
      TILL: 'Підготуйте ґрунт',
      FERTILIZE: 'Внесіть добрива',
      SOW: 'Посійте',
      SPRAY: 'Захистіть посіви',
      HARVEST: 'Зберіть урожай',
    }[id];
    detail = selected.code === 'WEATHER_BLOCKED' ? 'Дощ: робота можлива в сухий день' : '';
    const operationCommand = fieldOperationCommand(state, operation, fieldId, selectedCropId, executor);
    primary = action(
      `${executor === 'OWN' ? 'Власна техніка' : 'Підрядник'} · ${executor === 'OWN' ? `${selected.fuelLiters} л` : `${Math.round(selected.feeUah).toLocaleString('uk-UA')} ₴`}`,
      'data-action="goal"',
      !state.isPaused && !busy && selected.ok,
      busy ? 'FIELD_BUSY' : state.isPaused ? 'GAME_PAUSED' : selected.code,
      executor === 'OWN' ? `${selected.fuelLiters} л` : `${selected.feeUah} ₴`,
      operationCommand,
    );
    const alternative = executor === 'OWN' ? quotes.contractor : quotes.own;
    const alternateExecutor: Executor = executor === 'OWN' ? 'CONTRACTOR' : 'OWN';
    if (alternative.ok) {
      const alternateCommand = fieldOperationCommand(state, operation, fieldId, selectedCropId, alternateExecutor);
      secondary.push(action(
        `${alternateExecutor === 'OWN' ? 'Власна техніка' : 'Підрядник'} · ${alternateExecutor === 'OWN' ? `${alternative.fuelLiters} л` : `${Math.round(alternative.feeUah).toLocaleString('uk-UA')} ₴`}`,
        'data-loop-alternative',
        !state.isPaused && !busy && alternative.ok,
        busy ? 'FIELD_BUSY' : state.isPaused ? 'GAME_PAUSED' : alternative.code,
        alternateExecutor === 'OWN' ? `${alternative.fuelLiters} л` : `${alternative.feeUah} ₴`,
        alternateCommand,
      ));
    }
    if (!selected.ok && selected.code === 'WEATHER_BLOCKED') {
      nextEvent = eventHint(state, 'Наступна суха доба', state.gameMinute + 1440);
    }
    if (id === 'SOW' && state.calendarDate.slice(5) < crop.sowingWindow.start) {
      const target = Date.parse(`${state.calendarDate.slice(0, 4)}-${crop.sowingWindow.start}T00:00:00Z`);
      const inDays = Math.max(0, Math.ceil((target - Date.parse(`${state.calendarDate}T00:00:00Z`)) / 86_400_000));
      nextEvent = eventHint(state, `Вікно сівби ${crop.name}`, state.gameMinute + inDays * 1440);
      primary.enabled = false;
      primary.code = 'OUTSIDE_SOWING_WINDOW';
    }
  } else if (id === 'GROW') {
    title = 'Посіви ростуть';
    const factors = yieldFactors(field);
    detail = `${crop.name} · ${field.progressPct.toFixed(1)} % · вода ${Math.round(factors.water * 100)} %`
      + ` · живлення ${Math.round(factors.nutrients * 100)} % · бур’яни ${Math.round(factors.weeds * 100)} %`;
    const phases = agronomy.phases.filter((phase) => phase.fromPct > field.progressPct);
    const nextPhase = phases[0];
    const remaining = Math.max(0, field.growthRemainingMinutes);
    const minutesToPct = (targetPct: number) => field.progressPct < 100
      ? Math.ceil(remaining * (targetPct - field.progressPct) / (100 - field.progressPct))
      : remaining;
    const events = nextPhase
      ? [{ text: `Фаза ${nextPhase.name.toLowerCase()} ${crop.name}`, minutes: minutesToPct(nextPhase.fromPct) }]
      : [{ text: `Дозрівання ${crop.name}`, minutes: remaining }];
    if (field.growth && !field.growth.weedsControlled && !field.growth.weedWindowMissed
      && field.progressPct < agronomy.weedWindowPct[0]) {
      events.push({
        text: `Вікно обприскування ${crop.name}`,
        minutes: minutesToPct(agronomy.weedWindowPct[0]),
      });
    }
    const next = events.sort((a, b) => a.minutes - b.minutes)[0]!;
    nextEvent = eventHint(state, next.text, state.gameMinute + next.minutes);
  } else if (id === 'SELL') {
    title = 'Продайте врожай';
    if (!unsoldBatch) throw new Error('LOOP_SELL_BATCH_MISSING');
    const quantityTons = Number((unsoldBatch.quantityTons - unsoldBatch.reservedTons).toFixed(3));
    primary = action(`Продати ${quantityTons.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} т`, 'data-action="goal"', !state.isPaused,
      state.isPaused ? 'GAME_PAUSED' : null, null,
      { commandKey: commandKey(state, 'SELL_BATCH'), commandType: 'SELL_BATCH', payload: { batchId: unsoldBatch.batchId, quantityTons }, issuedAtGameMinute: state.gameMinute });
    secondary = [action('На Базар', 'data-route="bazar"')];
  } else {
    const report = [...state.cycleHistory]
      .filter((item) => item.fieldId === fieldId)
      .sort((a, b) => b.cycleNo - a.cycleNo)[0];
    const hasBeenReviewed = report
      ? state.adviser.seenTipIds.includes(`cycle-summary:${fieldId}#${report.cycleNo}`)
      : false;
    if (!hasBeenReviewed) {
      title = 'Підсумок циклу';
      primary = action('Відкрити підсумок', 'data-cycle-summary');
    } else {
      const expansion = selectNextExpansion(state)[0];
      title = expansion ? `Розширення: ${expansion.title.toLowerCase()}` : 'Підсумок циклу';
      if (expansion?.action === 'RENT_PARCEL' && expansion.parcelId) {
        primary = action(
          `${expansion.title === 'Друге поле' ? 'Орендувати' : expansion.title} · ${expansion.costUah.toLocaleString('uk-UA')} ₴`,
          'data-action="goal"',
          !state.isPaused && expansion.enabled,
          state.isPaused ? 'GAME_PAUSED' : expansion.enabled ? null : 'INSUFFICIENT_FUNDS',
          `${expansion.costUah} ₴`,
          {
            commandKey: commandKey(state, 'RENT_PARCEL'),
            commandType: 'RENT_PARCEL',
            payload: { parcelId: expansion.parcelId },
            issuedAtGameMinute: state.gameMinute,
          },
        );
        secondary = [action('Показати на мапі', `data-expansion-map="${expansion.parcelId}"`)];
      } else {
        primary = action('Відкрити підсумок', 'data-cycle-summary');
      }
    }
  }

  if (task) {
    const progressPct = Math.max(0, Math.min(100, 100 * (task.durationMinutes - task.remainingMinutes) / task.durationMinutes));
    detail = `${task.kind} · ${Math.round(progressPct)} % · ще ${Math.ceil(task.remainingMinutes / 60)} год`;
    primary.enabled = false;
    primary.code = 'FIELD_BUSY';
    nextEvent = eventHint(state, 'Завершення роботи', state.gameMinute + task.remainingMinutes);
  }
  return { id, index: stepIndex, total: 12, title, detail, primary, secondary: secondary.slice(0, 2), nextEvent, fieldId };
}
