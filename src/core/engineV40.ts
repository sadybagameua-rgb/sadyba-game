import { getAgronomy, getCrop, getInput, getMachine } from '../data/catalog';
import { completeMachineRepair, creditMachineHours, machineRepairReadyMinute, rollMachineFault } from './machineWork';
import { assumptions } from './config';
import { dateForGameMinute, shortDateForGameMinute } from './calendar';
import {
  applyCropDay, expectedYieldT, fertilizerNeedKgAiPerHa, phaseIndex, soilSupply, yieldFactors,
} from './agronomy';
import { quoteOperation } from './operations';
import { fieldLabel, getField } from './fields';
import { executeCommand, settlePayrollArrears, unlockAfterFirstCycle } from './engine';
import { fieldRentUah } from './lease';
import { applyMarketTrade, marketPrice } from './market';
import { createParcelField } from './fields';
import { checkParcelAction } from './parcels';
import { mergeV39IntoV40, projectV40ToV39 } from './saveV40Migration';
import { weatherForDate } from './weather';
import type { FieldInstance } from '../data/fields/schema';
import type {
  CommandV40, FieldTaskV40, InputId, OperationId, WorldStateV40,
} from './types';

type SetupCommand = Extract<CommandV40, {
  commandType: 'BUY_INPUT' | 'RENT_FIELD' | 'ANALYZE_SOIL' | 'SKIP_SOIL_ANALYSIS'
    | 'SELECT_CROP' | 'ADVISER_SET' | 'ADVISER_TIP_SEEN'
}>;
type FieldOperationCommand = Extract<CommandV40, {
  commandType: 'TILL_FIELD' | 'DISC_FIELD' | 'FERTILIZE_FIELD' | 'SPRAY_FIELD' | 'SOW_CROP' | 'HARVEST_FIELD'
}>;
type ParcelCommand = Extract<CommandV40, { commandType: 'RENT_PARCEL' | 'BUY_PARCEL' }>;

const operationLabels: Record<OperationId, string> = {
  TILL: 'Оранка', DISC: 'Дискування', FERTILIZE: 'Внесення добрив', SOW: 'Сівба',
  SPRAY: 'Обприскування', HARVEST: 'Збирання',
};

export interface CommandResultV40 {
  ok: boolean;
  code: string;
  state: WorldStateV40;
  events: string[];
}

function recordWorldEvent(state: WorldStateV40, message: string, atMinute = state.gameMinute): void {
  const minuteOfDay = atMinute % 1440;
  const time = `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;
  state.eventLog.push(`${dateForGameMinute(atMinute)} ${time} — ${message}`);
}

function rejectV40(state: WorldStateV40, code: string): CommandResultV40 {
  return { ok: false, code, state, events: [] };
}

export function consumeInput(state: WorldStateV40, inputId: InputId, quantity: number): number {
  const stock = state.inputs[inputId];
  if (!Number.isFinite(quantity) || quantity <= 0 || stock.quantity < quantity) {
    throw new Error('INSUFFICIENT_INPUT');
  }
  const cost = Number((stock.valueUah * quantity / stock.quantity).toFixed(2));
  stock.quantity = Number((stock.quantity - quantity).toFixed(3));
  stock.valueUah = Number(Math.max(0, stock.valueUah - cost).toFixed(2));
  if (stock.quantity === 0) stock.valueUah = 0;
  return cost;
}

export function executeV40SetupCommand(
  current: WorldStateV40,
  command: SetupCommand,
): CommandResultV40 {
  if (current.processedCommandKeys.includes(command.commandKey)) {
    return { ok: true, code: 'IDEMPOTENT', state: current, events: [] };
  }
  const state = structuredClone(current);
  state.processedCommandKeys.push(command.commandKey);
  let event: string;

  if (command.commandType === 'BUY_INPUT') {
    const input = getInput(command.payload.inputId);
    const { quantity } = command.payload;
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity % input.packUnits !== 0) {
      return rejectV40(current, 'INVALID_QUANTITY');
    }
    const cost = Math.ceil(quantity * input.priceUahPerUnit);
    if (state.balance.UAH < cost) return rejectV40(current, 'INSUFFICIENT_FUNDS');
    state.balance.UAH -= cost;
    state.ledger.push({
      key: command.commandKey, minute: state.gameMinute, kind: 'EXPENSE', currency: 'UAH',
      amount: cost, description: `Закупівля: ${input.name} · ${quantity} ${input.unit}`,
    });
    state.inputs[command.payload.inputId].quantity += quantity;
    state.inputs[command.payload.inputId].valueUah += cost;
    event = `Закуплено ${input.name}: ${quantity} ${input.unit}.`;
  } else if (command.commandType === 'RENT_FIELD') {
    const field = getField(state, command.payload.fieldId);
    if (field.tenure === 'OWNED') return rejectV40(current, 'FIELD_ALREADY_RENTED');
    const renewal = field.tenure === 'LEASED';
    const renewalWindow = assumptions.fieldLeaseRenewWindowDays * 1440;
    if (renewal && (field.leaseUntilMinute === null
      || state.gameMinute < field.leaseUntilMinute - renewalWindow)) {
      return rejectV40(current, 'LEASE_NOT_RENEWABLE_YET');
    }
    const cost = fieldRentUah(field);
    if (state.balance.UAH < cost) return rejectV40(current, 'INSUFFICIENT_FUNDS');
    state.balance.UAH -= cost;
    state.ledger.push({
      key: command.commandKey, minute: state.gameMinute, kind: 'EXPENSE', currency: 'UAH',
      amount: cost, description: renewal ? 'Продовження оренди поля на рік' : 'Оренда поля на рік',
    });
    field.tenure = 'LEASED';
    field.leaseUntilMinute = (renewal ? field.leaseUntilMinute! : state.gameMinute)
      + assumptions.parcelRentTermGameMinutes;
    field.cycle.costs.RENT += cost;
    const label = fieldLabel(state, field);
    event = renewal ? `Оренду (${label}) продовжено на рік.` : `${label} орендовано на рік.`;
  } else if (command.commandType === 'ANALYZE_SOIL') {
    const field = getField(state, command.payload.fieldId);
    if (field.tenure === 'NONE') return rejectV40(current, 'FIELD_NOT_RENTED');
    if (field.soilAnalyzed) return rejectV40(current, 'SOIL_ALREADY_ANALYZED');
    if (field.stage !== 'FALLOW') return rejectV40(current, 'FIELD_NOT_AVAILABLE');
    if (state.activeTasks.some((task) => task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId)) {
      return rejectV40(current, 'FIELD_BUSY');
    }
    if (state.balance.UAH < assumptions.soilAnalysisCostUah) return rejectV40(current, 'INSUFFICIENT_FUNDS');
    const taskId = `TASK-${state.gameMinute}-SOIL-${field.fieldId}`;
    const task: FieldTaskV40 = {
      taskId, kind: 'SOIL_ANALYSIS', targetFieldId: field.fieldId,
      durationMinutes: assumptions.soilSamplingDurationGameMinutes,
      remainingMinutes: assumptions.soilSamplingDurationGameMinutes, executor: 'CONTRACTOR',
    };
    const sequence = state.nextScheduledEventSequence++;
    state.scheduledEvents.push({
      eventId: `EVENT-${sequence}-${taskId}`,
      dueGameMinute: state.gameMinute + task.remainingMinutes,
      priority: 1, sequence, kind: 'TASK_COMPLETION', taskId,
    });
    state.scheduledEvents.sort((a, b) =>
      a.dueGameMinute - b.dueGameMinute || a.priority - b.priority || a.sequence - b.sequence);
    state.activeTasks.push(task);
    state.balance.UAH -= assumptions.soilAnalysisCostUah;
    state.ledger.push({
      key: command.commandKey, minute: state.gameMinute, kind: 'EXPENSE', currency: 'UAH',
      amount: assumptions.soilAnalysisCostUah, description: 'Аналіз ґрунту',
    });
    field.cycle.costs.SOIL += assumptions.soilAnalysisCostUah;
    field.soilAnalysisSkipped = false;
    field.stage = 'SOIL_ANALYSIS';
    event = `Аналіз ґрунту: ${fieldLabel(state, field)} · розпочато.`;
  } else if (command.commandType === 'SKIP_SOIL_ANALYSIS') {
    const field = getField(state, command.payload.fieldId);
    if (field.tenure === 'NONE') return rejectV40(current, 'FIELD_NOT_RENTED');
    if (field.soilAnalyzed) return rejectV40(current, 'SOIL_ALREADY_ANALYZED');
    if (field.stage !== 'FALLOW') return rejectV40(current, 'FIELD_NOT_AVAILABLE');
    if (state.activeTasks.some((task) => task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId)) {
      return rejectV40(current, 'FIELD_BUSY');
    }
    field.soilAnalysisSkipped = true;
    event = `Аналіз ґрунту: ${fieldLabel(state, field)} · пропущено; для плану використано повну норму добрив.`;
  } else if (command.commandType === 'SELECT_CROP') {
    const field = getField(state, command.payload.fieldId);
    if (field.cropId !== null) return rejectV40(current, 'FIELD_NOT_AVAILABLE');
    if (command.payload.cropId !== 'C-03' && command.payload.cropId !== 'C-08') {
      return rejectV40(current, 'INVALID_CROP');
    }
    field.plannedCropId = command.payload.cropId;
    event = `Обрано культуру: ${getCrop(command.payload.cropId).name}.`;
  } else if (command.commandType === 'ADVISER_SET') {
    state.adviser.enabled = command.payload.enabled;
    if (command.payload.resetSeen) state.adviser.seenTipIds = [];
    event = command.payload.enabled ? 'Поради агронома ввімкнено.' : 'Поради агронома вимкнено.';
  } else {
    if (!command.payload.tipId.trim()) return rejectV40(current, 'INVALID_TIP_ID');
    if (!state.adviser.seenTipIds.includes(command.payload.tipId)) {
      state.adviser.seenTipIds.push(command.payload.tipId);
    }
    event = 'Пораду агронома закрито.';
  }

  const isUiConfirmation = command.commandType === 'SELECT_CROP' || command.commandType === 'ADVISER_SET'
    || command.commandType === 'ADVISER_TIP_SEEN';
  if (!isUiConfirmation) recordWorldEvent(state, event);
  return { ok: true, code: 'OK', state, events: isUiConfirmation ? [] : [event] };
}

export function executeV40ParcelCommand(
  current: WorldStateV40,
  command: ParcelCommand,
  catalog: readonly FieldInstance[] | undefined,
): CommandResultV40 {
  if (current.processedCommandKeys.includes(command.commandKey)) {
    return { ok: true, code: 'IDEMPOTENT', state: current, events: [] };
  }
  const kind = command.commandType === 'RENT_PARCEL' ? 'rent' : 'buy';
  const checked = checkParcelAction(current, catalog, command.payload.parcelId, kind);
  if (!checked.ok) return rejectV40(current, checked.code);

  const state = structuredClone(current);
  const mode = kind === 'rent' ? 'rented' : 'owned';
  let field = state.fields.find((item) => item.fieldId === checked.field.id);
  if (!field) {
    field = createParcelField(checked.field, mode, state.gameMinute, state.seed);
    state.fields.push(field);
  } else {
    field.tenure = mode === 'rented' ? 'LEASED' : 'OWNED';
    field.leaseUntilMinute = mode === 'rented'
      ? state.gameMinute + assumptions.parcelRentTermGameMinutes : null;
  }
  if (mode === 'rented') field.cycle.costs.RENT += checked.costUah;
  state.catalog.parcels[field.fieldId] = { mode, since: state.gameMinute };
  state.balance.UAH -= checked.costUah;
  state.ledger.push({
    key: command.commandKey,
    minute: state.gameMinute,
    kind: 'EXPENSE',
    currency: 'UAH',
    amount: checked.costUah,
    description: kind === 'rent' ? `Оренда: ${fieldLabel(state, field)} на рік` : `Купівля: ${fieldLabel(state, field)}`,
    targetFieldId: field.fieldId,
  });
  state.processedCommandKeys.push(command.commandKey);
  const event = kind === 'rent'
    ? `${fieldLabel(state, field)} орендовано на рік за ${checked.costUah.toLocaleString('uk-UA')} ₴.`
    : `${fieldLabel(state, field)} придбано за ${checked.costUah.toLocaleString('uk-UA')} ₴.`;
  recordWorldEvent(state, event);
  return { ok: true, code: 'OK', state, events: [event] };
}

export function executeV40FieldOperation(
  current: WorldStateV40,
  command: FieldOperationCommand,
): CommandResultV40 {
  if (current.processedCommandKeys.includes(command.commandKey)) {
    return { ok: true, code: 'IDEMPOTENT', state: current, events: [] };
  }
  const operation: OperationId = command.commandType === 'TILL_FIELD' ? 'TILL'
    : command.commandType === 'DISC_FIELD' ? 'DISC'
    : command.commandType === 'FERTILIZE_FIELD' ? 'FERTILIZE'
      : command.commandType === 'SPRAY_FIELD' ? 'SPRAY'
        : command.commandType === 'SOW_CROP' ? 'SOW' : 'HARVEST';
  const fieldId = command.payload.fieldId;
  const executor = command.payload.executor;
  const cropId = command.commandType === 'SOW_CROP' || command.commandType === 'FERTILIZE_FIELD'
    ? command.payload.cropId : undefined;
  const treatment = command.commandType === 'SPRAY_FIELD' ? command.payload.inputId
    : command.commandType === 'FERTILIZE_FIELD' ? command.payload.riskTreatment : undefined;
  const selected = command.commandType === 'TILL_FIELD' || command.commandType === 'DISC_FIELD'
    ? { tractorUnitId: command.payload.tractorUnitId, implementUnitId: command.payload.implementUnitId } : undefined;
  const quote = quoteOperation(current, fieldId, operation, executor, cropId, undefined, treatment, selected);
  if (!quote.ok) return rejectV40(current, quote.code ?? 'OPERATION_BLOCKED');

  const state = structuredClone(current);
  const field = getField(state, fieldId);
  state.processedCommandKeys.push(command.commandKey);
  const costCategory = operation === 'SOW' ? 'SEED'
    : operation === 'FERTILIZE' ? 'FERTILIZER' : operation === 'SPRAY' ? 'HERBICIDE' : null;
  for (const input of quote.inputs) {
    const cost = consumeInput(state, input.inputId, input.quantity);
    if (costCategory) field.cycle.costs[costCategory] += cost;
  }

  if (executor === 'CONTRACTOR') {
    const fee = Number(quote.feeUah.toFixed(2));
    state.balance.UAH -= fee;
    state.ledger.push({
      key: command.commandKey, minute: state.gameMinute, kind: 'EXPENSE', currency: 'UAH',
      amount: fee, description: `Підрядник: ${operationLabels[operation]} · ${fieldLabel(state, field)}`,
    });
    field.cycle.costs.SERVICES += fee;
  } else {
    const fuelCost = Number((quote.fuelLiters * marketPrice(state, 'SKU-55')).toFixed(2));
    state.fuelStockLiters = Number((state.fuelStockLiters - quote.fuelLiters).toFixed(3));
    state.fuelMovements.push({
      movementId: command.commandKey, minute: state.gameMinute, direction: 'OUT',
      liters: quote.fuelLiters, reason: `${operationLabels[operation]} · ${fieldLabel(state, field)}`,
    });
    field.cycle.costs.FUEL += fuelCost;
  }

  const taskKind: FieldTaskV40['kind'] = operation === 'SOW' ? 'SOWING' : operation;
  const task: FieldTaskV40 = {
    ...(command.commandType === 'SPRAY_FIELD' && treatment === 'INSECT-01' ? { inputId: treatment } : {}),
    ...(command.commandType === 'FERTILIZE_FIELD' && treatment === 'FOLIAR' ? { riskTreatment: treatment } : {}),
    taskId: `TASK-${state.gameMinute}-${operation}-${field.fieldId}-${state.processedCommandKeys.length}`,
    kind: taskKind,
    targetFieldId: field.fieldId,
    durationMinutes: quote.durationMinutes,
    remainingMinutes: quote.durationMinutes,
    executor,
    machineUnitId: quote.machineUnitIds[0],
    machineUnitIds: quote.machineUnitIds,
    operatorWorkerId: quote.operatorWorkerId ?? undefined,
    operationHours: quote.hours,
    ...(cropId ? { cropId } : field.cropId ? { cropId: field.cropId } : {}),
  };
  const sequence = state.nextScheduledEventSequence++;
  state.activeTasks.push(task);
  state.scheduledEvents.push({
    eventId: `EVENT-${sequence}-${task.taskId}`,
    dueGameMinute: state.gameMinute + task.remainingMinutes,
    priority: 1, sequence, kind: 'TASK_COMPLETION', taskId: task.taskId,
  });
  state.scheduledEvents.sort((a, b) =>
    a.dueGameMinute - b.dueGameMinute || a.priority - b.priority || a.sequence - b.sequence);
  if (operation === 'SOW') {
    field.cropId = cropId!;
    field.stage = 'SOWN';
  } else if (operation === 'HARVEST') {
    field.stage = 'HARVESTING';
  }
  const endMinute = state.gameMinute + task.durationMinutes;
  const tractor = operation === 'DISC' && executor === 'OWN'
    ? state.machines.find((machine) => machine.unitId === quote.machineUnitIds[0]) : undefined;
  const endTime = `${String(Math.floor(endMinute % 1440 / 60)).padStart(2, '0')}:${String(endMinute % 60).padStart(2, '0')}`;
  const event = tractor
    ? `${getMachine(tractor.modelId).name} почав дискування · ${fieldLabel(state, field)} · до ${shortDateForGameMinute(endMinute)}, ${endTime}.`
    : `${executor === 'CONTRACTOR' ? 'Підрядник' : 'Власна техніка'}: ${operationLabels[operation]} · ${fieldLabel(state, field)} · до ${shortDateForGameMinute(endMinute)}.`;
  recordWorldEvent(state, event);
  return { ok: true, code: 'OK', state, events: [event] };
}

export function executeV40Sale(
  current: WorldStateV40,
  command: Extract<CommandV40, { commandType: 'SELL_BATCH' }>,
): CommandResultV40 {
  if (current.processedCommandKeys.includes(command.commandKey)) {
    return { ok: true, code: 'IDEMPOTENT', state: current, events: [] };
  }
  const state = structuredClone(current);
  const batch = state.batches.find((item) => item.batchId === command.payload.batchId);
  if (!batch) return rejectV40(current, 'BATCH_NOT_FOUND');
  const quantity = command.payload.quantityTons;
  const available = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
  if (!Number.isFinite(quantity) || quantity <= 0 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-8
    || quantity > available) return rejectV40(current, 'INVALID_QUANTITY');
  const cropId = batch.skuCode === 'SKU-21' ? 'C-03' : batch.skuCode === 'SKU-26' ? 'C-08' : null;
  if (!cropId) return rejectV40(current, 'WRONG_PRODUCT');

  const price = marketPrice(state, cropId);
  const revenue = Number((quantity * price).toFixed(2));
  batch.quantityTons = Number((batch.quantityTons - quantity).toFixed(3));
  state.market = applyMarketTrade(state.market, cropId, -quantity, state.calendarDate);
  state.balance.UAH += revenue;
  const cycleReport = state.cycleHistory.find((item) => `${item.fieldId}#${item.cycleNo}` === batch.cycleRef);
  state.ledger.push({
    key: command.commandKey,
    minute: state.gameMinute,
    kind: 'INCOME',
    currency: 'UAH',
    amount: revenue,
    description: `Продаж урожаю: ${getCrop(cropId).name}`,
    targetFieldId: cycleReport?.fieldId ?? state.fields[0]?.fieldId,
    marketId: cropId, quantityTons: quantity,
  });
  state.processedCommandKeys.push(command.commandKey);

  if (cycleReport) {
    cycleReport.soldTons = Number((cycleReport.soldTons + quantity).toFixed(3));
    cycleReport.revenueUah = Number((cycleReport.revenueUah + revenue).toFixed(2));
  }
  const events = [`Продано ${quantity} т, виручка ${revenue} UAH.`];
  const payrollEvent = settlePayrollArrears(state, command.commandKey);
  if (payrollEvent) events.push(payrollEvent);
  unlockAfterFirstCycle(state, events);
  events.forEach((event) => recordWorldEvent(state, event));
  return { ok: true, code: 'OK', state, events };
}

export function advanceV40Time(current: WorldStateV40, minutes: number): CommandResultV40 {
  const projected = projectV40ToV39(current);
  const delivery = current.activeTasks.find((task) => task.kind === 'DELIVERY');
  const targetMinute = current.gameMinute + minutes;
  for (const field of current.fields.slice(1)) {
    const hasWork = field.cropId !== null || current.activeTasks.some((task) =>
      task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId);
    if (field.tenure !== 'LEASED' || field.leaseUntilMinute === null
      || field.leaseUntilMinute > targetMinute || !hasWork) continue;
    const parcel = projected.catalog.parcels[field.fieldId];
    if (parcel?.mode === 'rented') parcel.since = targetMinute;
  }
  const legacyState = {
    ...projected,
    field: {
      ...projected.field,
      leased: false,
      soilAnalyzed: false,
      cropId: null,
      stage: 'FALLOW' as const,
      progressPct: 0,
      growthRemainingMinutes: 0,
    },
    activeTask: delivery ?? null,
    scheduledEvents: projected.scheduledEvents.filter((event) =>
      event.kind === 'DAILY_WORLD_UPDATE'
      || (delivery !== undefined && event.kind === 'TASK_COMPLETION' && event.taskId === delivery.taskId)),
  };
  const result = executeCommand(legacyState, {
    commandKey: `clock-v40-${current.gameMinute}-${current.processedCommandKeys.length}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes },
    issuedAtGameMinute: current.gameMinute,
  });
  if (!result.ok) return rejectV40(current, result.code);

  const merged = mergeV39IntoV40(current, result.state);
  const migratedFieldIds = new Set(merged.fields.map((field) => field.fieldId));
  const restored = {
    ...merged,
    fields: current.fields.filter((field) => migratedFieldIds.has(field.fieldId)),
  };
  const advanced = advanceNonHomeFields(restored, current.gameMinute, result.state.gameMinute, new Set(), current);
  return {
    ok: true,
    code: result.code,
    state: advanced,
    events: [...result.events, ...advanced.eventLog.slice(merged.eventLog.length)],
  };
}

export function advanceNonHomeFields(
  current: WorldStateV40,
  fromMinute: number,
  toMinute: number,
  excludedTaskIds: ReadonlySet<string> = new Set(),
  previousState?: WorldStateV40,
): WorldStateV40 {
  if (toMinute <= fromMinute) return current;
  const state = structuredClone(current);
  const previousFields = previousState?.fields ?? state.fields;
  for (const previousField of previousFields) {
    if (previousField.tenure !== 'LEASED' || previousField.leaseUntilMinute === null) continue;
    const warningMinute = previousField.leaseUntilMinute - assumptions.fieldLeaseRenewWindowDays * 1440;
    const warningKey = `LEASE-WARN-${previousField.fieldId}-${previousField.leaseUntilMinute}`;
    if (warningMinute >= fromMinute && warningMinute <= toMinute
      && !state.processedCommandKeys.includes(warningKey)) {
      state.processedCommandKeys.push(warningKey);
      recordWorldEvent(state, `Оренда (${fieldLabel(previousState ?? state, previousField)}) спливає ${shortDateForGameMinute(previousField.leaseUntilMinute)}.`, warningMinute);
    }
  }
  const home = state.fields[0];
  const previousHome = previousFields[0];
  if (home?.tenure === 'LEASED' && home.leaseUntilMinute !== null
    && home.leaseUntilMinute <= toMinute) {
    const hasWork = Boolean(previousHome?.cropId
      || previousState?.activeTasks.some((task) =>
        task.kind !== 'DELIVERY' && task.targetFieldId === home.fieldId)
      || state.activeTasks.some((task) =>
        task.kind !== 'DELIVERY' && task.targetFieldId === home.fieldId));
    const expiryKey = `LEASE-DEFER-${home.fieldId}-${home.leaseUntilMinute}`;
    if (hasWork) {
      if (!state.processedCommandKeys.includes(expiryKey)) {
        state.processedCommandKeys.push(expiryKey);
        recordWorldEvent(state, `Оренду (${fieldLabel(state, home)}) буде завершено після збирання.`, home.leaseUntilMinute);
      }
    } else {
      home.tenure = 'NONE';
      home.leaseUntilMinute = null;
      recordWorldEvent(state, 'Оренда поля завершилась. Продовжте, щоб сіяти далі.', previousHome?.leaseUntilMinute ?? toMinute);
    }
  }
  for (const field of state.fields.slice(1)) {
    const previousField = previousState?.fields.find((item) => item.fieldId === field.fieldId) ?? field;
    const hasWork = previousField.cropId !== null
      || previousState?.activeTasks.some((task) =>
        task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId) === true
      || state.activeTasks.some((task) =>
        task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId);
    if (field.tenure !== 'LEASED' || field.leaseUntilMinute === null
      || field.leaseUntilMinute > toMinute || !hasWork) continue;
    const warningKey = `LEASE-DEFER-${field.fieldId}-${field.leaseUntilMinute}`;
    if (state.processedCommandKeys.includes(warningKey)) continue;
    state.processedCommandKeys.push(warningKey);
    recordWorldEvent(state, `Оренду (${fieldLabel(state, field)}) буде завершено після збирання.`, field.leaseUntilMinute);
  }
  for (const field of state.fields) {
    const isHome = field.fieldId === state.fields[0]?.fieldId;
    const previousField = previousState?.fields.find((item) => item.fieldId === field.fieldId);
    const simulateHomeCrop = isHome && previousField
      && previousField.cropId === field.cropId
      && (previousField.stage === 'GROWING' || previousField.stage === 'READY');
    if (simulateHomeCrop) {
      field.stage = previousField.stage;
      field.cropId = previousField.cropId;
      field.progressPct = previousField.progressPct;
      field.growthRemainingMinutes = previousField.growthRemainingMinutes;
      field.growth = previousField.growth ? { ...previousField.growth } : null;
      field.waterMm = previousField.waterMm;
      field.moisturePct = previousField.moisturePct;
    }
    let task = state.activeTasks.find((item) =>
      item.kind !== 'DELIVERY' && item.targetFieldId === field.fieldId
      && !excludedTaskIds.has(item.taskId));
    let minute = fromMinute;
    while (minute < toMinute) {
      const workTask = task?.kind !== 'DELIVERY' ? task : undefined;
      const ids = workTask?.executor === 'OWN'
        ? workTask.machineUnitIds ?? (workTask.machineUnitId ? [workTask.machineUnitId] : []) : [];
      const units = ids.map((id) => {
        const machine = state.machines.find((entry) => entry.unitId === id);
        if (!machine) throw new Error(`OPERATION_MACHINE_MISSING:${id}`);
        return machine;
      });
      for (const machine of units) {
        if (completeMachineRepair(machine, minute)) recordWorldEvent(state, `Ремонт завершено: ${getMachine(machine.modelId).name}.`, minute);
      }
      const operatorId = workTask?.executor === 'OWN' ? workTask.operatorWorkerId : undefined;
      const sickUntil = previousState?.workers.find((worker) => worker.workerId === operatorId)?.sickUntilMinute
        ?? state.workers.find((worker) => worker.workerId === operatorId)?.sickUntilMinute ?? 0;
      const blocked = units.some((machine) => machine.fault !== undefined && machine.fault !== null)
        || sickUntil > minute;
      const nextDay = (Math.floor(minute / 1440) + 1) * 1440;
      const taskDue = task && !blocked ? minute + task.remainingMinutes : Number.POSITIVE_INFINITY;
      const rate = task?.kind !== 'DELIVERY' && task?.operationHours && task.durationMinutes > 0
        ? task.operationHours / task.durationMinutes : 0;
      const nextHour = rate > 0 && !blocked ? Math.min(...units.map((machine) =>
        minute + Math.max(1, Math.ceil((Math.floor(machine.engineHours + 1e-9) + 1 - machine.engineHours) / rate - 1e-9)))) : Infinity;
      const repairDue = Math.min(...units.map((machine) => machineRepairReadyMinute(machine) ?? Infinity));
      const nextMinute = Math.min(toMinute, nextDay, taskDue, nextHour, repairDue, sickUntil > minute ? sickUntil : Infinity);
      const elapsed = nextMinute - minute;
      if (field.stage === 'GROWING') {
        field.growthRemainingMinutes = Math.max(0, field.growthRemainingMinutes - elapsed);
        const totalGrowth = field.cropId === 'C-03'
          ? assumptions.barleyGrowthDurationGameMinutes
          : assumptions.soybeanGrowthDurationGameMinutes;
        field.progressPct = Number((((totalGrowth - field.growthRemainingMinutes) / totalGrowth) * 100).toFixed(1));
        if (field.growthRemainingMinutes === 0) field.stage = 'READY';
      }
      if (task && !blocked) {
        task.remainingMinutes = Math.max(0, task.remainingMinutes - elapsed);
        if (task.kind !== 'DELIVERY' && task.executor === 'OWN' && rate > 0) {
          const operatorWorkerId = task.operatorWorkerId;
          const operator = state.workers.find((worker) => worker.workerId === operatorWorkerId);
          const faultOperator = previousState?.workers.find((worker) => worker.workerId === operatorWorkerId) ?? operator;
          for (const machine of units) {
            const before = Math.floor(machine.engineHours + 1e-9);
            creditMachineHours(machine, elapsed * rate);
            for (let hour = before + 1; hour <= Math.floor(machine.engineHours + 1e-9); hour += 1) {
              if (rollMachineFault(machine, faultOperator, state.seed, hour, nextMinute)) {
                recordWorldEvent(state, `Поломка: ${getMachine(machine.modelId).name} · ${fieldLabel(state, field)}. Роботу призупинено.`, nextMinute);
                break;
              }
            }
          }
          if (operator) {
            operator.workedHours += elapsed * rate;
            operator.fatiguePct = Math.min(100, operator.fatiguePct + elapsed * rate
              / assumptions.shiftNormHours * assumptions.fatiguePctPerNormShift);
          }
        }
      }
      minute = nextMinute;
      if (minute === nextDay) {
        const day = weatherForDate(state.seed, field.oblastId, dateForGameMinute(minute));
        const oldPhase = field.cropId && field.growth ? field.growth.lastPhaseIndex : -1;
        const oldWeedMissed = field.growth?.weedWindowMissed ?? false;
        const oldFrostLoss = field.growth?.frostLossPct ?? 0;
        const crop = field.cropId ? getAgronomy(field.cropId) : null;
        const ks = crop && field.growth
          ? Math.max(0, Math.min(1, field.waterMm
            / ((1 - crop.depletionFraction) * assumptions.soilWaterCapacityMm)))
          : 1;
        const result = applyCropDay(field, day);
        field.waterMm = result.field.waterMm;
        field.moisturePct = result.field.moisturePct;
        if (result.field.growth) {
          field.growth = result.field.growth;
          if (field.cropId && crop) {
            const nextPhase = phaseIndex(field.cropId, field.progressPct);
            if (nextPhase > oldPhase) {
              const phase = crop.phases[nextPhase]!;
              recordWorldEvent(state, `${getCrop(field.cropId).name}: ${phase.name.toLowerCase()} (${phase.fromPct} %).`, minute);
              field.growth.lastPhaseIndex = nextPhase;
            }
            const frostLoss = field.growth.frostLossPct - oldFrostLoss;
            if (result.frostHit && frostLoss > 0) {
              const frostTemperature = day.tMinC < 0 ? `−${Math.abs(day.tMinC)}` : String(day.tMinC);
              recordWorldEvent(state, `Заморозок ${frostTemperature} °C пошкодив ${getCrop(field.cropId).name.toLowerCase()}: −${frostLoss} % урожаю.`, minute);
            }
            if (!oldWeedMissed && field.growth.weedWindowMissed) {
              recordWorldEvent(state, `Бур'яни взяли гору: −${assumptions.weedYieldLossPct} % урожаю.`, minute);
            }
            const droughtKey = `DROUGHT-${field.fieldId}-${field.cycle.no}`;
            if (ks < 0.5 && !state.processedCommandKeys.includes(droughtKey)) {
              state.processedCommandKeys.push(droughtKey);
              recordWorldEvent(state, `${getCrop(field.cropId).name} страждає від посухи.`, minute);
            }
            if (!field.growth.weedsControlled && field.progressPct >= crop.weedWindowPct[0]
              && field.progressPct <= crop.weedWindowPct[1]) {
              const weedKey = `WEED-WINDOW-${field.fieldId}-${field.cycle.no}`;
              if (!state.processedCommandKeys.includes(weedKey)) {
                state.processedCommandKeys.push(weedKey);
                recordWorldEvent(state, `Відкрито вікно обприскування: ${fieldLabel(state, field)}.`, minute);
              }
            }
          }
        }
        if (field.stage === 'READY' && field.cropId
          && dateForGameMinute(minute).slice(5) > getCrop(field.cropId).harvestWindow.end
          && field.growth) {
          const firstLateDay = field.growth.lateLossPct === 0;
          field.growth.lateLossPct = Math.min(
            assumptions.lateHarvestLossCapPct,
            field.growth.lateLossPct + assumptions.lateHarvestLossPctPerDay,
          );
          if (firstLateDay) recordWorldEvent(state, 'Урожай осипається: збирайте якнайшвидше.', minute);
        }
      }
      if (task && task.kind !== 'DELIVERY' && task.remainingMinutes === 0) {
        completeV40FieldTask(state, task, minute);
        task = undefined;
      }
      for (const machine of state.machines) {
        const ready = machineRepairReadyMinute(machine);
        if (ready !== null && completeMachineRepair(machine, toMinute)) {
          recordWorldEvent(state, `Ремонт завершено: ${getMachine(machine.modelId).name}.`, ready);
        }
      }
    }
  }
  const activeTaskIds = new Set(state.activeTasks.map((task) => task.taskId));
  state.scheduledEvents = state.scheduledEvents
    .filter((event) => event.kind === 'DAILY_WORLD_UPDATE' || activeTaskIds.has(event.taskId))
    .map((event) => {
      if (event.kind !== 'TASK_COMPLETION') return event;
      const task = state.activeTasks.find((item) => item.taskId === event.taskId);
      return task ? { ...event, dueGameMinute: toMinute + task.remainingMinutes } : event;
    })
    .sort((a, b) => a.dueGameMinute - b.dueGameMinute || a.priority - b.priority || a.sequence - b.sequence);
  return state;
}

function completeV40FieldTask(state: WorldStateV40, task: FieldTaskV40, atMinute: number): void {
  const field = getField(state, task.targetFieldId);
  const cropId = task.cropId ?? field.cropId;
  let event: string;
  if (task.kind === 'PEST_SCOUT') {
    field.pestScoutedAtMinute = atMinute;
    event = `Огляд шкідників завершено · ${fieldLabel(state, field)}.`;
  } else if (task.kind === 'SOIL_ANALYSIS') {
    field.npk = soilSupply(state.seed, field.fieldId);
    field.soilAnalyzed = true;
    field.stage = 'FALLOW';
    event = `Аналіз ґрунту: N ${field.npk.n} · P ${field.npk.p} · K ${field.npk.k} кг/га. План добрив оновлено.`;
  } else if (task.kind === 'TILL' || task.kind === 'DISC') {
    field.tilled = true;
    event = task.kind === 'DISC' ? `Дискування завершено · ${fieldLabel(state, field)}.`
      : `${fieldLabel(state, field)} культивовано.`;
  } else if (task.kind === 'FERTILIZE') {
    if (!cropId) throw new Error('FERTILIZER_CROP_MISSING');
    const need = fertilizerNeedKgAiPerHa(field, cropId);
    if (task.riskTreatment === 'FOLIAR') {
      need.n = getAgronomy(cropId).foliarNkgPerHa;
      need.p = 0;
      need.k = 0;
    }
    field.appliedNpk.n += need.n;
    field.appliedNpk.p += need.p;
    field.appliedNpk.k += need.k;
    event = `Добрива внесено: N ${need.n} · P ${need.p} · K ${need.k} кг/га.`;
  } else if (task.kind === 'SOWING') {
    if (!cropId) throw new Error('SOWING_CROP_MISSING');
    field.cropId = cropId;
    field.stage = 'GROWING';
    field.progressPct = 0;
    field.growthRemainingMinutes = cropId === 'C-03'
      ? assumptions.barleyGrowthDurationGameMinutes : assumptions.soybeanGrowthDurationGameMinutes;
    field.growth = {
      sownAtMinute: atMinute, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    event = `${getCrop(cropId).name} посіяно · ${fieldLabel(state, field)}.`;
  } else if (task.kind === 'SPRAY') {
    if (!field.growth) throw new Error('FIELD_GROWTH_MISSING');
    if (task.inputId !== 'INSECT-01') field.growth.weedsControlled = true;
    event = `Посіви оброблено ${task.inputId === 'INSECT-01' ? 'від шкідників' : "від бур'янів"} · ${fieldLabel(state, field)}.`;
  } else if (task.kind === 'HARVEST') {
    if (!cropId || !field.growth) throw new Error('HARVEST_CROP_MISSING');
    const quantity = expectedYieldT(field);
    const cycleRef = `${field.fieldId}#${field.cycle.no}`;
    const crop = getCrop(cropId);
    state.batches.push({
      batchId: `BATCH-${atMinute}-${field.fieldId}-${cropId}`,
      skuCode: cropId === 'C-03' ? 'SKU-21' : 'SKU-26',
      quantityTons: quantity, reservedTons: 0, moisturePct: crop.targetMoisturePct,
      qualityPct: 95, harvestedAtMinute: atMinute,
      expiresAtMinute: atMinute + crop.storageMonths * 30 * 1440,
      storageId: 'ST-LOCAL', cycleRef,
    });
    state.cycleHistory.push({
      fieldId: field.fieldId, cycleNo: field.cycle.no, cropId, areaHa: field.areaHa,
      sownAtMinute: field.growth.sownAtMinute, harvestedAtMinute: atMinute,
      costs: { ...field.cycle.costs }, harvestedTons: quantity, soldTons: 0, revenueUah: 0,
      factors: yieldFactors(field),
    });
    field.previousCropId = cropId;
    field.plannedCropId = null;
    field.cropId = null;
    field.stage = 'FALLOW';
    field.progressPct = 0;
    field.growthRemainingMinutes = 0;
    field.tilled = false;
    field.appliedNpk = { n: 0, p: 0, k: 0 };
    field.growth = null;
    field.riskLossPct = 0;
    field.pestScoutedAtMinute = null;
    field.cycle = {
      no: field.cycle.no + 1, openedAtMinute: atMinute,
      costs: { RENT: 0, SOIL: 0, SEED: 0, FERTILIZER: 0, HERBICIDE: 0, SERVICES: 0, FUEL: 0 },
    };
    event = `Зібрано ${quantity} т ${crop.name.toLowerCase()} · ${fieldLabel(state, field)}.`;
  } else {
    throw new Error(`UNSUPPORTED_FIELD_TASK:${task.kind}`);
  }
  state.activeTasks = state.activeTasks.filter((active) => active.taskId !== task.taskId);
  state.scheduledEvents = state.scheduledEvents.filter((scheduled) =>
    scheduled.kind !== 'TASK_COMPLETION' || scheduled.taskId !== task.taskId);
  recordWorldEvent(state, event, atMinute);
}

