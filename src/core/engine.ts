import { assumptions, GAME_MINUTES_PER_REAL_SECOND } from './config';
import { applyDailyWater, isRainBlocked, moisturePctFromWater, weatherForDate, weatherKind } from './weather';
import { applyMarketTrade, catchUpMarket, marketPrice } from './market';
import { legacySeedPrice, legacyWaterPrice } from './legacyPrices';
import { checkDeclineRaise, checkGrantRaise, evaluateMoodDay, raiseTargetUah, workerLabel } from './mood';
import { startingWorkerMood } from './workerWork';
import { checkBuyMachine, checkServiceMachine, serviceCostUah } from './fleet';
import { creditMachineHours } from './machineWork';
import { checkFireWorker, checkHireWorker, checkTrainWorker, creditOperatorHours, finalSettlementUah, operatorBlockCode, processWorkersDay, trainingCostUah, trainingEndMinute, workerForHire } from './staffing';
import { dateForGameMinute } from './calendar';
import {
  getAnimal, getAgronomy, getCrop, getDevelopmentStage, getInfrastructure, getMachine, getOperation, getProcessedProduct, getRisk,
  getProcessingRecipe, getRegion, getResource, getRoute, getSpecialty,
} from '../data/catalog';
import { enqueueEvent, takeDueEvents } from './eventQueue';
import { checkParcelAction } from './parcels';
import { fieldRentUahFor } from './lease';
import { operationDurationMinutes } from './operations';
import type { FieldInstance } from '../data/fields/schema';
import type {
  ActiveTask, Batch, Command, CommandResult, LedgerEntry, ScheduledDailyWorldUpdateEvent,
  ScheduledTaskCompletionEvent, SpecialtyId, WorldState, WorldStateV40,
} from './types';

function cloneState(state: WorldState): WorldState {
  return structuredClone(state);
}

function recordWorldEvent(state: WorldState, message: string): void {
  const minuteOfDay = state.gameMinute % (24 * 60);
  const hours = String(Math.floor(minuteOfDay / 60)).padStart(2, '0');
  const minutes = String(minuteOfDay % 60).padStart(2, '0');
  state.eventLog.push(`${state.calendarDate} ${hours}:${minutes} — ${message}`);
}

function addLedger(
  state: Pick<WorldState, 'ledger' | 'gameMinute' | 'balance'>,
  commandKey: string,
  kind: 'INCOME' | 'EXPENSE',
  amount: number,
  description: string,
  targetFieldId?: string,
): void {
  const entry: LedgerEntry = { key: commandKey, minute: state.gameMinute, kind, currency: 'UAH', amount, description,
    ...(targetFieldId ? { targetFieldId } : {}) };
  state.ledger.push(entry);
  state.balance.UAH += kind === 'INCOME' ? amount : -amount;
}

function recordFuelMovement(
  state: WorldState,
  movementId: string,
  direction: 'IN' | 'OUT',
  liters: number,
  reason: string,
): void {
  const quantity = Number(liters.toFixed(3));
  if (!Number.isFinite(quantity) || quantity <= 0
    || (direction === 'OUT' && quantity > state.fuelStockLiters + 1e-9)) {
    throw new Error('INVALID_FUEL_MOVEMENT');
  }
  state.fuelStockLiters = Number((
    state.fuelStockLiters + (direction === 'IN' ? quantity : -quantity)
  ).toFixed(3));
  state.fuelMovements.push({
    movementId,
    minute: state.gameMinute,
    direction,
    liters: quantity,
    reason,
  });
}

export function settlePayrollArrears(
  state: Pick<WorldState, 'payrollArrearsUah' | 'balance' | 'processedCommandKeys' | 'ledger' | 'gameMinute'>,
  commandKey: string,
): string | null {
  if (state.payrollArrearsUah <= 0) return null;
  const paid = Number(Math.min(state.balance.UAH, state.payrollArrearsUah).toFixed(2));
  if (paid <= 0) return null;
  const arrearsKey = `PAYROLL-ARREARS-${commandKey}`;
  state.processedCommandKeys.push(arrearsKey);
  addLedger(state, arrearsKey, 'EXPENSE', paid, 'Погашення заборгованості із зарплати');
  state.payrollArrearsUah = Number((state.payrollArrearsUah - paid).toFixed(2));
  return `Погашено зарплатну заборгованість: ${paid} UAH.`;
}

export function unlockAfterFirstCycle(state: WorldState | WorldStateV40, events: string[]): void {
  const completedCycle = 'cycleHistory' in state
    ? state.cycleHistory.length > 0 || state.fields.some((field) => field.previousCropId !== null)
    : state.field.previousCropId !== null;
  if (!completedCycle || !state.batches.every((batch) => batch.quantityTons === 0)) return;
  if (state.unlockedUiTabs.includes('UI-04') && state.unlockedUiTabs.includes('UI-10')) return;
  state.unlockedUiTabs = [...new Set([...state.unlockedUiTabs, 'UI-04', 'UI-10'])];
  events.push('Урожай реалізовано або перероблено.');
}

export function payrollDueUah(state: Pick<WorldState, 'workers' | 'payrollArrearsUah'>): number {
  return Number((state.payrollArrearsUah + state.workers.reduce((sum, worker) => sum
    + Math.max(0, worker.monthlySalaryUah - (worker.sickSalaryDeductionUah ?? 0))
    + (worker.sickPayPendingUah ?? 0), 0)).toFixed(2));
}

function processPayroll(state: WorldState, previousDate: string): string | null {
  const date = state.calendarDate;
  if (date.slice(8, 10) !== assumptions.payrollDayOfMonth || date.slice(0, 7) === previousDate.slice(0, 7)) return null;
  const payrollKey = `PAYROLL-${date.slice(0, 7)}`;
  if (state.ledger.some((entry) => entry.key === payrollKey)) return null;
  const due = payrollDueUah(state);
  if (due <= 0) {
    for (const worker of state.workers) {
      if (worker.sickPayPendingUah !== undefined) worker.sickPayPendingUah = 0;
      if (worker.sickSalaryDeductionUah !== undefined) worker.sickSalaryDeductionUah = 0;
    }
    return null;
  }
  const paid = Number(Math.min(state.balance.UAH, due).toFixed(2));
  state.processedCommandKeys.push(payrollKey);
  let remaining = paid;
  for (const worker of state.workers) {
    const benefit = Number(Math.min(remaining, worker.sickPayPendingUah ?? 0).toFixed(2));
    if (benefit > 0) addLedger(state, `${payrollKey}:sick:${worker.workerId}`, 'EXPENSE', benefit,
      `Лікарняні: ${getSpecialty(worker.specialtyId).name} (перші ${getRisk('WORKER_ILL').employerPaidDays.value} днів)`);
    remaining = Number((remaining - benefit).toFixed(2));
    if (worker.sickPayPendingUah !== undefined) worker.sickPayPendingUah = 0;
    if (worker.sickSalaryDeductionUah !== undefined) worker.sickSalaryDeductionUah = 0;
  }
  addLedger(state, payrollKey, 'EXPENSE', remaining, 'Місячний фонд оплати праці');
  state.payrollArrearsUah = Number((due - paid).toFixed(2));
  return paid === due
    ? `Нараховано зарплату: ${paid} UAH.`
    : `Касовий розрив: виплачено ${paid} з ${due} UAH; борг із зарплати ${state.payrollArrearsUah} UAH.`;
}

function reject(state: WorldState, code: string, events: string[] = []): CommandResult {
  return { ok: false, code, state, stateDiff: {}, events };
}

function accept(previous: WorldState, state: WorldState, code: string, events: string[]): CommandResult {
  const keys = (Object.keys(state) as (keyof WorldState)[])
    .filter((key) => JSON.stringify(previous[key]) !== JSON.stringify(state[key]));
  const stateDiff = Object.fromEntries(keys.map((key) => [key, state[key]])) as Partial<WorldState>;
  return { ok: true, code, state, stateDiff, events };
}

function completeActiveTask(state: WorldState): void {
  const task = state.activeTask;
  if (!task) return;
  if (task.kind === 'DELIVERY') {
    const batch = state.batches.find((item) => item.batchId === task.batchId);
    if (!batch || batch.reservedTons < task.quantityTons || batch.quantityTons < task.quantityTons) {
      throw new Error('DELIVERY_CARGO_RESERVATION_INVALID');
    }
    batch.reservedTons = Number((batch.reservedTons - task.quantityTons).toFixed(3));
    batch.quantityTons = Number((batch.quantityTons - task.quantityTons).toFixed(3));
    const cropId = batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08';
    state.market = applyMarketTrade(state.market, cropId, -task.quantityTons, state.calendarDate);
    const incomeKey = `SALE-${task.taskId}`;
    const revenue = Number((task.quantityTons * task.salePriceUahPerTon).toFixed(2));
    state.processedCommandKeys.push(incomeKey);
    addLedger(state, incomeKey, 'INCOME', revenue, `Доставка до ${getRegion(getRoute(task.routeId).destinationRegionId).name}`);
    state.deliveredTonsTotal = Number((state.deliveredTonsTotal + task.quantityTons).toFixed(3));
    const truck = state.machines.find((machine) => machine.unitId === task.truckUnitId);
    if (!truck) throw new Error('DELIVERY_TRUCK_MISSING');
    creditMachineHours(truck, task.operationHours);
    creditOperatorHours(state, 'S-04', task.operationHours);
    const payrollEvent = settlePayrollArrears(state, incomeKey);
    recordWorldEvent(state, `Доставлено ${task.quantityTons} т до ${getRegion(getRoute(task.routeId).destinationRegionId).name}; виручка ${revenue} UAH.`);
    if (payrollEvent) recordWorldEvent(state, payrollEvent);
    const cycleEvents: string[] = [];
    unlockAfterFirstCycle(state, cycleEvents);
    cycleEvents.forEach((event) => recordWorldEvent(state, event));
  } else if (task.kind === 'SOIL_ANALYSIS') {
    state.field.soilAnalyzed = true;
    state.field.stage = 'FALLOW';
  } else if (task.kind === 'SOWING') {
    state.field.stage = 'GROWING';
    state.field.growthRemainingMinutes = state.field.cropId === 'C-03'
      ? assumptions.barleyGrowthDurationGameMinutes
      : assumptions.soybeanGrowthDurationGameMinutes;
  } else if (task.kind === 'HARVEST') {
    const cropId = state.field.cropId;
    if (!cropId) return;
    const yieldPerHa = getAgronomy(cropId).referenceYieldTPerHa;
    const quantity = Number((yieldPerHa * state.field.areaHa).toFixed(3));
    const batch: Batch = {
      batchId: `BATCH-${state.gameMinute}-${cropId}`,
      skuCode: cropId === 'C-03' ? 'SKU-21' : 'SKU-26',
      quantityTons: quantity,
      reservedTons: 0,
      moisturePct: getCrop(cropId).targetMoisturePct,
      qualityPct: 95,
      harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + getCrop(cropId).storageMonths * 30 * 24 * 60,
      storageId: 'ST-LOCAL',
    };
    state.batches.push(batch);
    if (task.machineUnitId && task.operationHours !== undefined) {
      const machine = state.machines.find((item) => item.unitId === task.machineUnitId);
      if (machine) {
        creditOperatorHours(state, getMachine(machine.modelId).specialtyId as SpecialtyId, task.operationHours);
        creditMachineHours(machine, task.operationHours);
      }
    }
    state.field.previousCropId = cropId;
    state.field.cropId = null;
    state.field.stage = 'FALLOW';
    state.field.progressPct = 0;
  }
  state.activeTask = null;
  recordWorldEvent(state, `Завдання завершено: ${task.kind}.`);
}

function scheduleActiveTask(state: WorldState, task: ActiveTask): void {
  const sequence = state.nextScheduledEventSequence;
  const event: ScheduledTaskCompletionEvent = {
    eventId: `EVENT-${sequence}-${task.taskId}`,
    dueGameMinute: state.gameMinute + task.remainingMinutes,
    priority: 1,
    sequence,
    kind: 'TASK_COMPLETION',
    taskId: task.taskId,
  };
  state.activeTask = task;
  state.scheduledEvents = enqueueEvent(state.scheduledEvents, event);
  state.nextScheduledEventSequence += 1;
}

function scheduleDailyWorldUpdate(state: WorldState): void {
  const sequence = state.nextScheduledEventSequence;
  const dueGameMinute = (Math.floor(state.gameMinute / (24 * 60)) + 1) * 24 * 60;
  const event: ScheduledDailyWorldUpdateEvent = {
    eventId: `EVENT-${sequence}-DAILY-${dueGameMinute}`,
    dueGameMinute,
    priority: 0,
    sequence,
    kind: 'DAILY_WORLD_UPDATE',
  };
  state.scheduledEvents = enqueueEvent(state.scheduledEvents, event);
  state.nextScheduledEventSequence += 1;
}

function dispatchDueEvents(state: WorldState, events: string[]): void {
  const { due, remaining } = takeDueEvents(state.scheduledEvents, state.gameMinute);
  state.scheduledEvents = remaining;
  for (const event of due) {
    if (event.kind === 'DAILY_WORLD_UPDATE') {
      const previousDate = dateForGameMinute(state.gameMinute - 1);
      updateWeatherAndSoil(state, previousDate);
      state.market = catchUpMarket(state.market, state.seed, Math.floor(state.gameMinute / 1440),
        (day) => dateForGameMinute(day * 1440));
      const label = { CLEAR: 'ясно', RAIN: 'дощ', SNOW: 'сніг' }[weatherKind(state.weatherDay)];
      const dailySummary = `Добове оновлення: ${label} · ${Math.round(state.weatherDay.tMaxC)} / ${Math.round(state.weatherDay.tMinC)} °C, опади ${state.weatherDay.rainMm.toFixed(1)} мм, вологість ґрунту ${state.field.moisturePct} %.`;
      events.push(dailySummary);
      recordWorldEvent(state, dailySummary);
      for (const animalEvent of processAnimalDay(state)) {
        events.push(animalEvent);
        recordWorldEvent(state, animalEvent);
      }
      const mood = evaluateMoodDay(state);
      state.workers = mood.workers;
      for (const moodEvent of mood.events) {
        events.push(moodEvent);
        recordWorldEvent(state, moodEvent);
      }
      for (const workerId of mood.quitWorkerIds) {
        const worker = state.workers.find((item) => item.workerId === workerId);
        if (!worker) throw new Error(`QUIT_WORKER_MISSING:${workerId}`);
        const settlement = finalSettlementUah(state, worker);
        const paid = Number(Math.min(state.balance.UAH, settlement).toFixed(2));
        if (paid > 0) {
          const key = `QUIT-${worker.workerId}-${state.calendarDate}`;
          state.processedCommandKeys.push(key);
          addLedger(state, key, 'EXPENSE', paid, `Розрахунок при звільненні за власним бажанням · ${getSpecialty(worker.specialtyId).name}`);
        }
        state.payrollArrearsUah = Number((state.payrollArrearsUah + settlement - paid).toFixed(2));
        state.workers = state.workers.filter((item) => item.workerId !== workerId);
      }
      for (const workersEvent of processWorkersDay(state)) {
        events.push(workersEvent);
        recordWorldEvent(state, workersEvent);
      }
      const payrollEvent = processPayroll(state, previousDate);
      if (payrollEvent) {
        events.push(payrollEvent);
        recordWorldEvent(state, payrollEvent);
      }
      scheduleDailyWorldUpdate(state);
    } else {
      if (state.activeTask?.taskId !== event.taskId) {
        throw new Error(`SCHEDULED_EVENT_STATE_MISMATCH:${event.eventId}`);
      }
      state.activeTask.remainingMinutes = 0;
      completeActiveTask(state);
    }
  }
}

function isWithinSowingWindow(cropId: 'C-03' | 'C-08', date: string): boolean {
  const monthDay = date.slice(5);
  const { sowingWindow } = getCrop(cropId);
  return monthDay >= sowingWindow.start && monthDay <= sowingWindow.end;
}

function isWithinHarvestWindow(cropId: 'C-03' | 'C-08', date: string): boolean {
  const monthDay = date.slice(5);
  const { harvestWindow } = getCrop(cropId);
  return monthDay >= harvestWindow.start && monthDay <= harvestWindow.end;
}

function updateWeatherAndSoil(state: WorldState, previousDate: string): void {
  if (state.calendarDate === previousDate) return;
  state.weatherDay = weatherForDate(state.seed, state.catalog.startOblastId, state.calendarDate);
  state.weather = isRainBlocked(state.weatherDay) ? 'RAIN' : 'CLEAR';
  state.field.waterMm = applyDailyWater(state.field.waterMm, state.weatherDay);
  state.field.moisturePct = moisturePctFromWater(state.field.waterMm);
}

function processAnimalDay(state: WorldState): string[] {
  const events: string[] = [];
  for (const herd of state.animals) {
    const animal = getAnimal(herd.animalId);
    const feedNeed = animal.dailyFeedKgPerHead * herd.heads;
    const waterNeed = (animal.dailyWaterLitersPerHead * herd.heads) / 1000;
    const feedRatio = feedNeed === 0 ? 1 : Math.min(1, state.feedStockKg / feedNeed);
    const waterRatio = waterNeed === 0 ? 1 : Math.min(1, state.waterStockCubicMeters / waterNeed);
    state.feedStockKg = Math.max(0, Number((state.feedStockKg - Math.min(feedNeed, state.feedStockKg)).toFixed(3)));
    state.waterStockCubicMeters = Math.max(0, Number((state.waterStockCubicMeters - Math.min(waterNeed, state.waterStockCubicMeters)).toFixed(6)));
    const stress = Math.max(1 - feedRatio, 1 - waterRatio);
    if (stress > 0) {
      herd.healthPct = Math.max(0, Number((herd.healthPct - stress * assumptions.animalHealthLossPctPerStressDay).toFixed(2)));
      events.push(`Нестача корму або води: здоров’я поголів’я ${herd.healthPct}%.`);
    } else {
      herd.healthPct = Math.min(100, Number((herd.healthPct + assumptions.animalHealthRecoveryPctPerGoodDay).toFixed(2)));
    }
    herd.ageDays += 1;
    if (herd.animalId === 'A-07' && animal.eggsPerDayPerHead !== undefined
      && animal.layingAgeDays !== undefined && herd.ageDays >= animal.layingAgeDays
      && feedRatio === 1 && waterRatio === 1 && herd.healthPct > 0) {
      const quantityThousands = Number((herd.heads * animal.eggsPerDayPerHead * herd.healthPct / 100 / 1000).toFixed(6));
      if (quantityThousands > 0) {
        state.eggBatches.push({
          batchId: `EGGS-${herd.batchId}-${state.gameMinute}`,
          quantityThousands,
          harvestedAtMinute: state.gameMinute,
          expiresAtMinute: state.gameMinute + assumptions.eggShelfLifeDays * 24 * 60,
        });
      }
    }
  }
  return events;
}

function expireEggs(state: WorldState): string[] {
  const expired = state.eggBatches.filter((batch) => batch.expiresAtMinute <= state.gameMinute);
  if (!expired.length) return [];
  state.eggBatches = state.eggBatches.filter((batch) => batch.expiresAtMinute > state.gameMinute);
  return [`Зіпсувалися яйця: ${expired.reduce((sum, batch) => sum + batch.quantityThousands, 0).toFixed(3)} тис. шт.`];
}

export function executeCommand(
  current: WorldState, command: Command, context: { catalog?: readonly FieldInstance[] } = {},
): CommandResult {
  if (current.processedCommandKeys.includes(command.commandKey)) {
    return { ok: true, code: 'IDEMPOTENT', state: current, stateDiff: {}, events: [] };
  }
  const state = cloneState(current);
  state.processedCommandKeys.push(command.commandKey);
  let events: string[] = [];

  if (command.commandType === 'ADVANCE_TIME') {
    if (command.payload.minutes <= 0) return reject(current, 'INVALID_TIME_STEP');
    if (command.payload.minutes % 15 !== 0) return reject(current, 'TICK_MUST_BE_15_MINUTES');
    let remaining = command.payload.minutes;
    while (remaining > 0) {
      dispatchDueEvents(state, events);
      const nextTickMinute = (Math.floor(state.gameMinute / 15) + 1) * 15;
      const nextEventMinute = state.scheduledEvents[0]?.dueGameMinute ?? Number.POSITIVE_INFINITY;
      const nextTaskEventMinute = state.scheduledEvents.find((event) => event.kind === 'TASK_COMPLETION')?.dueGameMinute;
      const nextTickAtOrAfter = (minute: number) => Math.max(nextTickMinute, Math.ceil(minute / 15) * 15);
      const nextGrowthMinute = state.field.stage === 'GROWING'
        ? nextTickAtOrAfter(state.gameMinute + state.field.growthRemainingMinutes) : Infinity;
      const nextLeaseMinute = Object.values(state.catalog.parcels).reduce((next, parcel) =>
        parcel.mode === 'rented' ? Math.min(next, nextTickAtOrAfter(parcel.since + assumptions.parcelRentTermGameMinutes)) : next, Infinity);
      const nextEggMinute = state.eggBatches.reduce((next, batch) =>
        Math.min(next, nextTickAtOrAfter(batch.expiresAtMinute)), Infinity);
      const step = Math.min(remaining, nextEventMinute - state.gameMinute, nextGrowthMinute - state.gameMinute,
        nextLeaseMinute - state.gameMinute, nextEggMinute - state.gameMinute);
      state.gameMinute += step;
      remaining -= step;
      if (state.activeTask) {
        if (nextTaskEventMinute === undefined) throw new Error('ACTIVE_TASK_COMPLETION_EVENT_MISSING');
        state.activeTask.remainingMinutes = Math.max(0, nextTaskEventMinute - state.gameMinute);
      }
      if (state.field.stage === 'GROWING') {
        state.field.growthRemainingMinutes = Math.max(0, state.field.growthRemainingMinutes - step);
        const totalGrowth = state.field.cropId === 'C-03'
          ? assumptions.barleyGrowthDurationGameMinutes
          : assumptions.soybeanGrowthDurationGameMinutes;
        state.field.progressPct = Number((((totalGrowth - state.field.growthRemainingMinutes) / totalGrowth) * 100).toFixed(1));
        if (state.field.growthRemainingMinutes === 0) state.field.stage = 'READY';
      }
      state.calendarDate = dateForGameMinute(state.gameMinute);
      for (const [parcelId, parcel] of Object.entries(state.catalog.parcels)) {
        if (parcel.mode !== 'rented' || parcel.since + assumptions.parcelRentTermGameMinutes > state.gameMinute) continue;
        delete state.catalog.parcels[parcelId];
        const event = `Строк оренди ділянки ${parcelId} завершився.`;
        events.push(event);
        recordWorldEvent(state, event);
      }
      for (const event of expireEggs(state)) {
        events.push(event);
        recordWorldEvent(state, event);
      }
      dispatchDueEvents(state, events);
    }
  } else if (command.commandType === 'RENT_FIELD') {
    if (state.field.leased) return reject(current, 'FIELD_ALREADY_RENTED');
    const cost = fieldRentUahFor(state.field.areaHa, state.catalog.startOblastId);
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    state.field.leased = true;
    addLedger(state, command.commandKey, 'EXPENSE', cost, 'Оренда поля на рік');
    events = ['Поле FIELD-01 орендовано на рік.'];
  } else if (command.commandType === 'RENT_PARCEL' || command.commandType === 'BUY_PARCEL') {
    const kind = command.commandType === 'RENT_PARCEL' ? 'rent' : 'buy';
    const checked = checkParcelAction(current, context.catalog, command.payload.parcelId, kind);
    if (!checked.ok) return reject(current, checked.code);
    const { field, costUah } = checked;
    const event = kind === 'rent'
      ? `Ділянку орендовано на рік за ${costUah} UAH.`
      : `Ділянку придбано за ${costUah} UAH.`;
    addLedger(state, command.commandKey, 'EXPENSE', costUah,
      kind === 'rent' ? 'Оренда ділянки на рік' : 'Купівля ділянки', field.id);
    state.catalog.parcels[field.id] = { mode: kind === 'rent' ? 'rented' : 'owned', since: state.gameMinute };
    events = [event];
  } else if (command.commandType === 'ANALYZE_SOIL') {
    if (!state.field.leased) return reject(current, 'FIELD_NOT_RENTED');
    if (state.field.soilAnalyzed) return reject(current, 'SOIL_ALREADY_ANALYZED');
    if (state.activeTask) return reject(current, 'ACTIVE_TASK_EXISTS');
    if (state.balance.UAH < assumptions.soilAnalysisCostUah) return reject(current, 'INSUFFICIENT_FUNDS');
    addLedger(state, command.commandKey, 'EXPENSE', assumptions.soilAnalysisCostUah, 'Аналіз ґрунту');
    state.field.stage = 'SOIL_ANALYSIS';
    scheduleActiveTask(state, {
      taskId: `TASK-${state.gameMinute}-SOIL`,
      kind: 'SOIL_ANALYSIS',
      targetFieldId: 'FIELD-01',
      durationMinutes: assumptions.soilSamplingDurationGameMinutes,
      remainingMinutes: assumptions.soilSamplingDurationGameMinutes,
    });
    events = ['Аналіз ґрунту запущено.'];
  } else if (command.commandType === 'SOW_CROP') {
    if (!state.field.soilAnalyzed) return reject(current, 'SOIL_NOT_ANALYZED');
    if (state.field.stage !== 'FALLOW') return reject(current, 'FIELD_NOT_AVAILABLE');
    if (state.activeTask) return reject(current, 'ACTIVE_TASK_EXISTS');
    if (!isWithinSowingWindow(command.payload.cropId, state.calendarDate)) return reject(current, 'OUTSIDE_SOWING_WINDOW');
    if (state.weather === 'RAIN' || state.field.moisturePct > 85) return reject(current, 'WEATHER_BLOCKED');
    const crop = getCrop(command.payload.cropId);
    const costPerHa = crop.seedRateKgPerHa * legacySeedPrice(state, crop.id, crop.seedPriceUahPerTon) / 1000;
    const cost = costPerHa * state.field.areaHa;
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    state.field.cropId = command.payload.cropId;
    state.field.stage = 'SOWN';
    addLedger(state, command.commandKey, 'EXPENSE', cost, `Посів: ${crop.name}`, state.field.fieldId);
    scheduleActiveTask(state, {
      taskId: `TASK-${state.gameMinute}-SOW`,
      kind: 'SOWING',
      targetFieldId: 'FIELD-01',
      durationMinutes: operationDurationMinutes('SOW', state.field.areaHa, 'CONTRACTOR'),
      remainingMinutes: operationDurationMinutes('SOW', state.field.areaHa, 'CONTRACTOR'),
    });
    events = ['Підрядник розпочав посівну операцію.'];
  } else if (command.commandType === 'HARVEST_FIELD') {
    if (!state.field.cropId) return reject(current, 'NO_CROP');
    if (state.field.stage !== 'READY') return reject(current, 'CROP_NOT_READY');
    if (!isWithinHarvestWindow(state.field.cropId, state.calendarDate)) return reject(current, 'OUTSIDE_HARVEST_WINDOW');
    if (state.activeTask) return reject(current, 'ACTIVE_TASK_EXISTS');
    if (state.weather === 'RAIN') return reject(current, 'WEATHER_BLOCKED');
    const combine = state.machines.find((machine) =>
      machine.modelId === 'M-06' && machine.conditionPct > 10
      && state.workers.some((worker) => worker.specialtyId === 'S-02'));
    if (combine) {
      const block = operatorBlockCode(state, 'S-02');
      if (block) return reject(current, block);
    }
    const combineDefinition = combine ? getMachine('M-06') : null;
    let operationHours = 0;
    let fuelLiters = 0;
    if (combineDefinition) {
      const { workRateHaPerHour, fuelLitersPerHour } = combineDefinition;
      if (workRateHaPerHour === undefined || fuelLitersPerHour === undefined) {
        throw new Error('M06_HARVEST_PARAMETERS_MISSING');
      }
      operationHours = state.field.areaHa / workRateHaPerHour;
      fuelLiters = operationHours * fuelLitersPerHour;
    }
    const requiredFuelLiters = Number(fuelLiters.toFixed(3));
    if (combineDefinition && state.fuelStockLiters + 1e-9 < requiredFuelLiters) {
      return reject(current, 'INSUFFICIENT_FUEL_STOCK');
    }
    const contractorCost = getOperation('HARVEST').contractorFeeUahPerHa * state.field.areaHa;
    const cost = combineDefinition ? 0 : contractorCost;
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    if (!combineDefinition) addLedger(state, command.commandKey, 'EXPENSE', cost, 'Підрядник на жнива');
    else recordFuelMovement(state, command.commandKey, 'OUT', requiredFuelLiters, 'Комбайнування M-06');
    state.field.stage = 'HARVESTING';
    scheduleActiveTask(state, {
      taskId: `TASK-${state.gameMinute}-HARVEST`,
      kind: 'HARVEST',
      targetFieldId: 'FIELD-01',
      durationMinutes: operationDurationMinutes('HARVEST', state.field.areaHa, combineDefinition ? 'OWN' : 'CONTRACTOR'),
      remainingMinutes: operationDurationMinutes('HARVEST', state.field.areaHa, combineDefinition ? 'OWN' : 'CONTRACTOR'),
      ...(combine ? { machineUnitId: combine.unitId, operationHours } : {}),
    });
    events = [combine
      ? `Комбайнування власним М-06 розпочато. Пальне: ${fuelLiters.toFixed(1)} л.`
      : 'Комбайнування підрядником розпочато.'];
  } else if (command.commandType === 'BUY_FUEL') {
    if (!Number.isFinite(command.payload.liters)) return reject(current, 'INVALID_QUANTITY');
    const liters = Number(command.payload.liters.toFixed(3));
    if (liters <= 0 || Math.abs(liters * 1000 - Math.round(liters * 1000)) > 1e-8) {
      return reject(current, 'INVALID_QUANTITY');
    }
    if (state.fuelStockLiters + liters > assumptions.fuelStoreCapacityLiters + 1e-9) {
      return reject(current, 'STORAGE_CAPACITY_EXCEEDED');
    }
    const unitPrice = marketPrice(state, 'SKU-55');
    const cost = Math.ceil(liters * unitPrice);
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    addLedger(state, command.commandKey, 'EXPENSE', cost, `Закупівля дизельного пального · ${liters.toFixed(3)} л`);
    recordFuelMovement(state, command.commandKey, 'IN', liters, 'Закупівля дизельного пального SKU-55');
    state.market = applyMarketTrade(state.market, 'SKU-55', liters, state.calendarDate);
    events = [`Закуплено дизель: ${liters.toFixed(1)} л. Ціна ${unitPrice.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴/л.`];
  } else if (command.commandType === 'SERVICE_MACHINE') {
    const code = checkServiceMachine(state, command.payload.unitId, command.payload.serviceType);
    if (code) return reject(current, code);
    const machine = state.machines.find((item) => item.unitId === command.payload.unitId)!;
    if (command.payload.serviceType === 'TO250') {
      addLedger(state, command.commandKey, 'EXPENSE', serviceCostUah('TO250'), 'Регламентне ТО-250 · комплект SKU-53');
      machine.hoursSinceTo250 = 0;
      machine.conditionPct = Math.min(100, machine.conditionPct + 10);
      events = [`Виконано ТО-250 для ${machine.unitId}.`];
    } else {
      addLedger(state, command.commandKey, 'EXPENSE', machine.fault?.repairCostUah ?? serviceCostUah('REPAIR'), 'Ремонт техніки · ремкомплект SKU-54');
      if (machine.fault) {
        machine.fault.taskId = `REPAIR-${command.commandKey}`;
        machine.fault.repairStartedAtMinute = state.gameMinute;
        events = [`Ремонт: ${getMachine(machine.modelId).name} · ${machine.fault.repairDays} діб.`];
      } else {
        machine.conditionPct = Math.min(100, Number((machine.conditionPct + assumptions.machineRepairConditionGainPct).toFixed(2)));
        events = [`Відремонтовано ${machine.unitId}; стан ${machine.conditionPct}%.`];
      }
    }
  } else if (command.commandType === 'UPGRADE_DEVELOPMENT_STAGE') {
    if (command.payload.stage !== state.developmentStage + 1) return reject(current, 'INVALID_DEVELOPMENT_STAGE');
    const stage = getDevelopmentStage(command.payload.stage);
    if (state.deliveredTonsTotal < stage.requiredDeliveredTons) return reject(current, 'DELIVERY_MILESTONE_REQUIRED');
    if (state.balance.UAH < stage.upgradeCostUah) return reject(current, 'INSUFFICIENT_FUNDS');
    addLedger(state, command.commandKey, 'EXPENSE', stage.upgradeCostUah, `Перехід на рівень: ${stage.name}`);
    state.developmentStage = stage.stage;
    state.unlockedRegions = [...new Set([...state.unlockedRegions, ...stage.unlocksRegions])];
    events = [`Господарство перейшло на рівень ${stage.stage}: ${stage.name}.`];
  } else if (command.commandType === 'DELIVER_BATCH') {
    if (state.activeTask) return reject(current, 'ACTIVE_TASK_EXISTS');
    const route = getRoute(command.payload.routeId);
    if (state.developmentStage < route.requiredDevelopmentStage
      || !state.unlockedRegions.includes(route.destinationRegionId)) return reject(current, 'ROUTE_LOCKED');
    const truck = state.machines.find((machine) => machine.modelId === 'M-22' && machine.conditionPct > 10);
    if (!truck) return reject(current, 'FREIGHT_TRUCK_REQUIRED');
    if (!state.workers.some((worker) => worker.specialtyId === 'S-04')) return reject(current, 'DRIVER_REQUIRED');
    const operatorBlock = operatorBlockCode(state, 'S-04');
    if (operatorBlock) return reject(current, operatorBlock);
    const truckDefinition = getMachine('M-22');
    if (truckDefinition.payloadTons === undefined || truckDefinition.fuelLitersPer100Km === undefined) {
      throw new Error('M22_ROUTE_PARAMETERS_MISSING');
    }
    const batch = state.batches.find((item) => item.batchId === command.payload.batchId);
    if (!batch) return reject(current, 'BATCH_NOT_FOUND');
    if (batch.reservedTons > 0) return reject(current, 'BATCH_RESERVED');
    if (!Number.isFinite(command.payload.quantityTons) || command.payload.quantityTons <= 0
      || !Number.isInteger(command.payload.quantityTons * 1000)
      || command.payload.quantityTons > batch.quantityTons) return reject(current, 'INVALID_QUANTITY');
    if (command.payload.quantityTons > truckDefinition.payloadTons) return reject(current, 'TRUCK_PAYLOAD_EXCEEDED');
    const crop = batch.skuCode === 'SKU-21' ? getCrop('C-03') : getCrop('C-08');
    const operationHours = (route.distanceKmOneWay * 2) / route.averageSpeedKph;
    const fuelLiters = Number((route.distanceKmOneWay * 2 * truckDefinition.fuelLitersPer100Km / 100).toFixed(3));
    if (state.fuelStockLiters + 1e-9 < fuelLiters) return reject(current, 'INSUFFICIENT_FUEL_STOCK');
    batch.reservedTons = Number((batch.reservedTons + command.payload.quantityTons).toFixed(3));
    recordFuelMovement(state, command.commandKey, 'OUT', fuelLiters, `Рейс M-22 · ${fuelLiters.toFixed(1)} л`);
    const unitPrice = marketPrice(state, crop.id);
    const salePriceUahPerTon = Number((unitPrice * route.marketPriceMultiplier).toFixed(2));
    scheduleActiveTask(state, {
      taskId: `DELIVERY-${command.commandKey}`,
      kind: 'DELIVERY',
      durationMinutes: Math.ceil(operationHours * 60),
      remainingMinutes: Math.ceil(operationHours * 60),
      batchId: batch.batchId,
      quantityTons: command.payload.quantityTons,
      routeId: route.id,
      salePriceUahPerTon,
      truckUnitId: truck.unitId,
      operationHours,
    });
    events = [`Рейс M-22 до ${getRegion(route.destinationRegionId).name} вирушив із ${command.payload.quantityTons} т.`];
  } else if (command.commandType === 'SELL_BATCH') {
    const batch = state.batches.find((b) => b.batchId === command.payload.batchId);
    if (!batch) return reject(current, 'BATCH_NOT_FOUND');
    const available = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
    if (command.payload.quantityTons <= 0 || command.payload.quantityTons > available) {
      return reject(current, 'INVALID_QUANTITY');
    }
    const crop = batch.skuCode === 'SKU-21' ? getCrop('C-03') : getCrop('C-08');
    const price = marketPrice(state, crop.id);
    const revenue = Number((command.payload.quantityTons * price).toFixed(2));
    batch.quantityTons = Number((batch.quantityTons - command.payload.quantityTons).toFixed(3));
    state.market = applyMarketTrade(state.market, crop.id, -command.payload.quantityTons, state.calendarDate);
    addLedger(state, command.commandKey, 'INCOME', revenue, `Продаж урожаю: ${crop.name}`, state.field.fieldId);
    events = [`Продано ${command.payload.quantityTons} т, виручка ${revenue} UAH.`];
    const payrollEvent = settlePayrollArrears(state, command.commandKey);
    if (payrollEvent) events.push(payrollEvent);
    unlockAfterFirstCycle(state, events);
  } else if (command.commandType === 'BUY_MACHINE') {
    const code = checkBuyMachine(state, command.payload.machineId);
    if (code) return reject(current, code);
    const machine = getMachine(command.payload.machineId);
    const unitNumber = state.machines.filter((item) => item.modelId === machine.id).length + 1;
    state.machines.push({
      unitId: `${machine.id}-${String(unitNumber).padStart(2, '0')}`,
      modelId: machine.id,
      conditionPct: 100,
      engineHours: 0,
      hoursSinceTo250: 0,
    });
    addLedger(state, command.commandKey, 'EXPENSE', machine.priceUah, `Придбання ${machine.name}`);
    events = [`Куплено ${machine.name} за ${machine.priceUah.toLocaleString('uk-UA')} ₴.`];
  } else if (command.commandType === 'HIRE_WORKER') {
    const code = checkHireWorker(state, command.payload.specialtyId, command.payload.grade);
    if (code) return reject(current, code);
    const specialty = getSpecialty(command.payload.specialtyId);
    state.workers.push(workerForHire(state, specialty.id, command.payload.grade));
    const hiredWorker = state.workers.at(-1)!;
    hiredWorker.moodPct = startingWorkerMood(state.seed, hiredWorker);
    events = [`Найнято: ${specialty.name}, ${state.workers.at(-1)?.monthlySalaryUah} UAH/місяць.`];
  } else if (command.commandType === 'FIRE_WORKER') {
    const code = checkFireWorker(state, command.payload.workerId);
    if (code) return reject(current, code);
    const worker = state.workers.find((item) => item.workerId === command.payload.workerId)!;
    const specialty = getSpecialty(worker.specialtyId);
    const settlement = finalSettlementUah(state, worker);
    if (settlement > 0) {
      addLedger(state, command.commandKey, 'EXPENSE', settlement, `Остаточний розрахунок · ${specialty.name}`);
    }
    state.workers = state.workers.filter((item) => item.workerId !== worker.workerId);
    events = [`Звільнено: ${specialty.name}; розрахунок ${settlement} UAH.`];
  } else if (command.commandType === 'TRAIN_WORKER') {
    const code = checkTrainWorker(state, command.payload.workerId);
    if (code) return reject(current, code);
    const worker = state.workers.find((item) => item.workerId === command.payload.workerId)!;
    const specialty = getSpecialty(worker.specialtyId);
    const cost = trainingCostUah(worker);
    if (cost === null) throw new Error('TRAINING_COST_MISSING');
    const targetGrade = (worker.grade + 1) as 2 | 3 | 4 | 5;
    worker.training = { targetGrade, untilMinute: trainingEndMinute(state.gameMinute) };
    addLedger(state, command.commandKey, 'EXPENSE', cost, `Навчання · ${specialty.name}`);
    events = [`Навчання розпочато: ${specialty.name} → розряд ${targetGrade}, до ${dateForGameMinute(worker.training.untilMinute)}.`];
  } else if (command.commandType === 'GRANT_RAISE' || command.commandType === 'DECLINE_RAISE') {
    const grant = command.commandType === 'GRANT_RAISE';
    const code = grant ? checkGrantRaise(state, command.payload.workerId) : checkDeclineRaise(state, command.payload.workerId);
    if (code) return reject(current, code);
    const worker = state.workers.find((item) => item.workerId === command.payload.workerId)!;
    if (grant) {
      worker.monthlySalaryUah = Math.max(worker.monthlySalaryUah, worker.raise?.requestedSalaryUah ?? raiseTargetUah(worker));
      worker.raise = null;
      worker.notice = null;
      worker.underpaidDays = 0;
      worker.moodPct = Math.min(100, worker.moodPct + assumptions.raiseGrantedMoodGain);
      events = [`Підвищено оклад: ${workerLabel(worker)} → ${worker.monthlySalaryUah.toLocaleString('uk-UA')} ₴/міс.`];
    } else {
      worker.raise = null;
      worker.underpaidDays = 0;
      worker.nextRaiseMinute = state.gameMinute + assumptions.raiseCooldownDays * 1440;
      worker.moodPct = Math.max(0, worker.moodPct - assumptions.raiseDeclinedMoodLoss);
      events = [`Відмовлено в підвищенні: ${workerLabel(worker)}.`];
    }
  } else if (command.commandType === 'BUILD_POULTRY_HOUSE') {
    if (state.poultryHouseOwned) return reject(current, 'POULTRY_HOUSE_ALREADY_OWNED');
    const building = getInfrastructure(command.payload.infrastructureId);
    if (state.balance.UAH < building.priceUah) return reject(current, 'INSUFFICIENT_FUNDS');
    state.poultryHouseOwned = true;
    addLedger(state, command.commandKey, 'EXPENSE', building.priceUah, `Будівництво: ${building.name}`);
    events = [`Збудовано ${building.name}.`];
  } else if (command.commandType === 'BUY_LAYERS') {
    if (!state.poultryHouseOwned) return reject(current, 'POULTRY_HOUSE_REQUIRED');
    const building = getInfrastructure('INF-11');
    const currentHeads = state.animals.reduce((sum, herd) => sum + herd.heads, 0);
    if (!Number.isInteger(command.payload.heads) || command.payload.heads <= 0
      || currentHeads + command.payload.heads > building.capacityHeads) return reject(current, 'INVALID_ANIMAL_COUNT');
    const price = assumptions.layerHenPriceUahEach * command.payload.heads;
    if (state.balance.UAH < price) return reject(current, 'INSUFFICIENT_FUNDS');
    const layingAgeDays = getAnimal('A-07').layingAgeDays;
    if (layingAgeDays === undefined) throw new Error('LAYER_LAYING_AGE_MISSING');
    const batchId = `HERD-A07-${state.gameMinute}-${state.animals.length + 1}`;
    state.animals.push({
      batchId, animalId: 'A-07', heads: command.payload.heads,
      healthPct: 100, ageDays: layingAgeDays,
    });
    addLedger(state, command.commandKey, 'EXPENSE', price, `Придбання курей-несучок · ${command.payload.heads} гол.`);
    events = [`Придбано ${command.payload.heads} курей-несучок.`];
  } else if (command.commandType === 'BUY_ANIMAL_RESOURCE') {
    if (!state.poultryHouseOwned || state.animals.length === 0) return reject(current, 'ANIMALS_REQUIRED');
    if (!Number.isFinite(command.payload.quantity) || command.payload.quantity <= 0) return reject(current, 'INVALID_QUANTITY');
    const resource = getResource(command.payload.skuCode);
    const isFeed = resource.id === 'SKU-60';
    const currentQuantity = isFeed ? state.feedStockKg : state.waterStockCubicMeters;
    const capacity = isFeed ? assumptions.feedStoreCapacityKg : assumptions.waterStoreCapacityCubicMeters;
    if (currentQuantity + command.payload.quantity > capacity + 1e-9) return reject(current, 'STORAGE_CAPACITY_EXCEEDED');
    const price = isFeed
      ? command.payload.quantity / 1000 * marketPrice(state, 'SKU-60')
      : command.payload.quantity * legacyWaterPrice(state, resource.priceUah);
    if (state.balance.UAH < price) return reject(current, 'INSUFFICIENT_FUNDS');
    if (isFeed) state.feedStockKg = Number((state.feedStockKg + command.payload.quantity).toFixed(3));
    else state.waterStockCubicMeters = Number((state.waterStockCubicMeters + command.payload.quantity).toFixed(6));
    if (isFeed) state.market = applyMarketTrade(state.market, 'SKU-60', command.payload.quantity / 1000, state.calendarDate);
    addLedger(state, command.commandKey, 'EXPENSE', price, `Закупівля ресурсу ${resource.id}`);
    events = [`Закуплено ${command.payload.quantity} ${isFeed ? 'кг корму' : 'м³ води'}.`];
  } else if (command.commandType === 'SELL_EGGS') {
    const batch = state.eggBatches.find((item) => item.batchId === command.payload.batchId);
    if (!batch) return reject(current, 'EGG_BATCH_NOT_FOUND');
    if (!Number.isFinite(command.payload.quantityThousands) || command.payload.quantityThousands <= 0
      || command.payload.quantityThousands > batch.quantityThousands) return reject(current, 'INVALID_QUANTITY');
    const price = marketPrice(state, 'SKU-64');
    const revenue = Number((command.payload.quantityThousands * price).toFixed(2));
    batch.quantityThousands = Number((batch.quantityThousands - command.payload.quantityThousands).toFixed(6));
    state.market = applyMarketTrade(state.market, 'SKU-64', -command.payload.quantityThousands, state.calendarDate);
    addLedger(state, command.commandKey, 'INCOME', revenue, 'Продаж яєць');
    events = [`Продано ${command.payload.quantityThousands.toFixed(3)} тис. яєць за ${revenue} UAH.`];
    if (batch.quantityThousands === 0) state.eggBatches = state.eggBatches.filter((item) => item.batchId !== batch.batchId);
    const payrollEvent = settlePayrollArrears(state, command.commandKey);
    if (payrollEvent) events.push(payrollEvent);
  } else if (command.commandType === 'BUILD_PROCESSING_PLANT') {
    if (state.processingPlantOwned) return reject(current, 'PROCESSING_PLANT_ALREADY_OWNED');
    const recipe = getProcessingRecipe(command.payload.recipeId);
    if (state.balance.UAH < recipe.plantPriceUah) return reject(current, 'INSUFFICIENT_FUNDS');
    state.processingPlantOwned = true;
    addLedger(state, command.commandKey, 'EXPENSE', recipe.plantPriceUah, `Придбання: ${recipe.name}`);
    events = [`Встановлено ${recipe.name}. Найміть оператора S-29 для запуску.`];
  } else if (command.commandType === 'PROCESS_SOYBEANS') {
    if (!state.processingPlantOwned) return reject(current, 'PROCESSING_PLANT_REQUIRED');
    if (!state.workers.some((worker) => worker.specialtyId === 'S-29')) return reject(current, 'PROCESSING_OPERATOR_REQUIRED');
    const recipe = getProcessingRecipe('PR-01');
    const batch = state.batches.find((item) => item.batchId === command.payload.batchId);
    if (!batch) return reject(current, 'BATCH_NOT_FOUND');
    if (batch.skuCode !== recipe.inputSku) return reject(current, 'WRONG_INPUT_PRODUCT');
    if (batch.reservedTons > 0) return reject(current, 'BATCH_RESERVED');
    const quantity = command.payload.quantityTons;
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isInteger(quantity * 1000)
      || quantity > batch.quantityTons) return reject(current, 'INVALID_QUANTITY');
    const processedToday = state.processingDay === state.calendarDate ? state.processedTonsToday : 0;
    if (processedToday + quantity > recipe.capacityTonsPerGameDay + 1e-9) return reject(current, 'DAILY_PROCESSING_CAPACITY_EXCEEDED');
    const cost = Number((quantity * recipe.processingCostUahPerInputTon).toFixed(2));
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    batch.quantityTons = Number((batch.quantityTons - quantity).toFixed(3));
    for (const output of recipe.outputs) {
      state.processedBatches.push({
        batchId: `PROCESSED-${state.gameMinute}-${state.processedCommandKeys.length}-${output.skuCode}`,
        skuCode: output.skuCode,
        quantityTons: Number((quantity * output.tonsPerInputTon).toFixed(6)),
        createdAtMinute: state.gameMinute,
      });
    }
    state.processingDay = state.calendarDate;
    state.processedTonsToday = Number((processedToday + quantity).toFixed(3));
    addLedger(state, command.commandKey, 'EXPENSE', cost, `Переробка сої · ${quantity} т`);
    events = [`Перероблено ${quantity} т сої; витрати цеху ${cost} UAH.`];
    unlockAfterFirstCycle(state, events);
  } else if (command.commandType === 'SELL_PROCESSED_PRODUCT') {
    const batch = state.processedBatches.find((item) => item.batchId === command.payload.batchId);
    if (!batch) return reject(current, 'PROCESSED_BATCH_NOT_FOUND');
    const quantity = command.payload.quantityTons;
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > batch.quantityTons) return reject(current, 'INVALID_QUANTITY');
    const product = getProcessedProduct(batch.skuCode);
    const revenue = Number((quantity * marketPrice(state, batch.skuCode)).toFixed(2));
    batch.quantityTons = Number((batch.quantityTons - quantity).toFixed(6));
    state.market = applyMarketTrade(state.market, batch.skuCode, -quantity, state.calendarDate);
    addLedger(state, command.commandKey, 'INCOME', revenue, `Продаж: ${product.name}`);
    events = [`Продано ${quantity.toFixed(3)} т · ${product.name} за ${revenue} UAH.`];
    if (batch.quantityTons === 0) state.processedBatches = state.processedBatches.filter((item) => item.batchId !== batch.batchId);
    const payrollEvent = settlePayrollArrears(state, command.commandKey);
    if (payrollEvent) events.push(payrollEvent);
  } else if (command.commandType === 'SAVE_STATE') {
    events = ['SaveState запитано UI-збереженням.'];
  }

  if (command.commandType !== 'ADVANCE_TIME') {
    events.forEach((event) => recordWorldEvent(state, event));
  }
  return accept(current, state, 'OK', events);
}

export function calculateOfflineMinutes(state: WorldState, now: number): number {
  if (state.lastRealTimestamp <= 0 || now <= state.lastRealTimestamp) return 0;
  const elapsedSeconds = (now - state.lastRealTimestamp) / 1000;
  const wholeTicks = Math.floor((elapsedSeconds * GAME_MINUTES_PER_REAL_SECOND) / 15);
  return wholeTicks * 15;
}
