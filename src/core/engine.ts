import { assumptions } from './config';
import { getCrop } from '../data/catalog';
import type { Batch, Command, CommandResult, LedgerEntry, WorldState } from './types';

function cloneState(state: WorldState): WorldState {
  return structuredClone(state);
}

function addLedger(state: WorldState, commandKey: string, kind: 'INCOME' | 'EXPENSE', amount: number, description: string): void {
  const entry: LedgerEntry = { key: commandKey, minute: state.gameMinute, kind, currency: 'UAH', amount, description };
  state.ledger.push(entry);
  state.balance.UAH += kind === 'INCOME' ? amount : -amount;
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
  if (task.kind === 'SOIL_ANALYSIS') {
    state.field.soilAnalyzed = true;
    state.field.stage = 'FALLOW';
  }
  if (task.kind === 'SOWING') {
    state.field.stage = 'GROWING';
    state.field.growthRemainingMinutes = state.field.cropId === 'C-03'
      ? assumptions.barleyGrowthDurationGameMinutes
      : assumptions.soybeanGrowthDurationGameMinutes;
  }
  if (task.kind === 'HARVEST') {
    const cropId = state.field.cropId;
    if (!cropId) return;
    const yieldPerHa = cropId === 'C-03' ? assumptions.barleyYieldPerHaTons : assumptions.soybeanYieldPerHaTons;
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
    state.field.previousCropId = cropId;
    state.field.cropId = null;
    state.field.stage = 'FALLOW';
    state.field.progressPct = 0;
  }
  state.activeTask = null;
  state.eventLog.push(`Завдання завершено: ${task.kind}.`);
}

function dateForMinute(gameMinute: number): string {
  const date = new Date(Date.UTC(2026, 2, 1) + gameMinute * 60_000);
  return date.toISOString().slice(0, 10);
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
  const day = Math.floor(state.gameMinute / (24 * 60));
  const mixed = Math.imul((state.seed ^ day) >>> 0, 0x45d9f3b) >>> 0;
  const rain = mixed % 100 < assumptions.rainProbabilityPercent;
  state.weather = rain ? 'RAIN' : 'CLEAR';
  state.field.moisturePct = Math.max(0, Math.min(100,
    state.field.moisturePct + (rain ? assumptions.rainMoistureIncreasePct : -assumptions.dailyMoistureDryingPct)));
}

export function executeCommand(current: WorldState, command: Command): CommandResult {
  if (current.processedCommandKeys.includes(command.commandKey)) {
    return { ok: true, code: 'IDEMPOTENT', state: current, stateDiff: {}, events: [] };
  }
  if (command.commandType !== 'TOGGLE_PAUSE' && command.commandType !== 'SAVE_STATE' && current.isPaused) {
    return reject(current, 'GAME_PAUSED');
  }

  const state = cloneState(current);
  state.processedCommandKeys.push(command.commandKey);
  let events: string[] = [];

  if (command.commandType === 'ADVANCE_TIME') {
    if (command.payload.minutes <= 0) return reject(current, 'INVALID_TIME_STEP');
    if (command.payload.minutes % 15 !== 0) return reject(current, 'TICK_MUST_BE_15_MINUTES');
    let remaining = command.payload.minutes;
    while (remaining > 0) {
      if (state.isPaused) break;
      const step = Math.min(15, remaining);
      const previousDate = state.calendarDate;
      state.gameMinute += step;
      remaining -= step;
      if (state.activeTask) {
        state.activeTask.remainingMinutes -= step;
        if (state.activeTask.remainingMinutes <= 0) completeActiveTask(state);
      }
      if (state.field.stage === 'GROWING') {
        state.field.growthRemainingMinutes = Math.max(0, state.field.growthRemainingMinutes - step);
        const totalGrowth = state.field.cropId === 'C-03'
          ? assumptions.barleyGrowthDurationGameMinutes
          : assumptions.soybeanGrowthDurationGameMinutes;
        state.field.progressPct = Number((((totalGrowth - state.field.growthRemainingMinutes) / totalGrowth) * 100).toFixed(1));
        if (state.field.growthRemainingMinutes === 0) state.field.stage = 'READY';
      }
      state.calendarDate = dateForMinute(state.gameMinute);
      updateWeatherAndSoil(state, previousDate);
    }
    state.lastRealTimestamp = Date.now();
  } else if (command.commandType === 'TOGGLE_PAUSE') {
    state.isPaused = command.payload.isPaused;
    state.lastRealTimestamp = Date.now();
    events = [state.isPaused ? 'Гру поставлено на чесну паузу.' : 'Гру відновлено.'];
  } else if (command.commandType === 'RENT_FIELD') {
    if (state.field.leased) return reject(current, 'FIELD_ALREADY_RENTED');
    const cost = assumptions.initialFieldAreaHa * assumptions.leaseCostPerHaPerSeasonUah;
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    state.field.leased = true;
    addLedger(state, command.commandKey, 'EXPENSE', cost, 'Оренда поля на сезон');
    events = ['Поле FIELD-01 орендовано на сезон.'];
  } else if (command.commandType === 'ANALYZE_SOIL') {
    if (!state.field.leased) return reject(current, 'FIELD_NOT_RENTED');
    if (state.field.soilAnalyzed) return reject(current, 'SOIL_ALREADY_ANALYZED');
    if (state.activeTask) return reject(current, 'ACTIVE_TASK_EXISTS');
    if (state.balance.UAH < assumptions.soilAnalysisCostUah) return reject(current, 'INSUFFICIENT_FUNDS');
    addLedger(state, command.commandKey, 'EXPENSE', assumptions.soilAnalysisCostUah, 'Аналіз ґрунту');
    state.field.stage = 'SOIL_ANALYSIS';
    state.activeTask = {
      taskId: `TASK-${state.gameMinute}-SOIL`,
      kind: 'SOIL_ANALYSIS',
      targetFieldId: 'FIELD-01',
      remainingMinutes: assumptions.soilSamplingDurationGameMinutes,
    };
    events = ['Аналіз ґрунту запущено.'];
  } else if (command.commandType === 'SOW_CROP') {
    if (!state.field.soilAnalyzed) return reject(current, 'SOIL_NOT_ANALYZED');
    if (state.field.stage !== 'FALLOW') return reject(current, 'FIELD_NOT_AVAILABLE');
    if (state.activeTask) return reject(current, 'ACTIVE_TASK_EXISTS');
    if (!isWithinSowingWindow(command.payload.cropId, state.calendarDate)) return reject(current, 'OUTSIDE_SOWING_WINDOW');
    if (state.weather === 'RAIN' || state.field.moisturePct > 85) return reject(current, 'WEATHER_BLOCKED');
    const costPerHa = command.payload.cropId === 'C-03'
      ? assumptions.barleySeedCostPerHaUah
      : assumptions.soybeanSeedCostPerHaUah;
    const cost = costPerHa * state.field.areaHa;
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    state.field.cropId = command.payload.cropId;
    state.field.stage = 'SOWN';
    addLedger(state, command.commandKey, 'EXPENSE', cost, `Посів ${command.payload.cropId}`);
    state.activeTask = {
      taskId: `TASK-${state.gameMinute}-SOW`,
      kind: 'SOWING',
      targetFieldId: 'FIELD-01',
      remainingMinutes: assumptions.sowingDurationGameMinutes,
    };
    events = ['Підрядник розпочав посівну операцію.'];
  } else if (command.commandType === 'HARVEST_FIELD') {
    if (!state.field.cropId) return reject(current, 'NO_CROP');
    if (state.field.stage !== 'READY') return reject(current, 'CROP_NOT_READY');
    if (!isWithinHarvestWindow(state.field.cropId, state.calendarDate)) return reject(current, 'OUTSIDE_HARVEST_WINDOW');
    if (state.activeTask) return reject(current, 'ACTIVE_TASK_EXISTS');
    if (state.weather === 'RAIN') return reject(current, 'WEATHER_BLOCKED');
    const cost = assumptions.contractorCostPerHaUah * state.field.areaHa;
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    addLedger(state, command.commandKey, 'EXPENSE', cost, 'Підрядник на жнива');
    state.field.stage = 'HARVESTING';
    state.activeTask = {
      taskId: `TASK-${state.gameMinute}-HARVEST`,
      kind: 'HARVEST',
      targetFieldId: 'FIELD-01',
      remainingMinutes: assumptions.harvestDurationGameMinutes,
    };
    events = ['Комбайнування розпочато.'];
  } else if (command.commandType === 'SELL_BATCH') {
    const batch = state.batches.find((b) => b.batchId === command.payload.batchId);
    if (!batch) return reject(current, 'BATCH_NOT_FOUND');
    if (batch.reservedTons > 0) return reject(current, 'BATCH_RESERVED');
    const available = batch.quantityTons;
    if (command.payload.quantityTons <= 0 || command.payload.quantityTons > available) {
      return reject(current, 'INVALID_QUANTITY');
    }
    const crop = batch.skuCode === 'SKU-21' ? getCrop('C-03') : getCrop('C-08');
    const price = crop.basePriceUahPerTon;
    const revenue = Number((command.payload.quantityTons * price).toFixed(2));
    batch.quantityTons = Number((batch.quantityTons - command.payload.quantityTons).toFixed(3));
    addLedger(state, command.commandKey, 'INCOME', revenue, `Продаж партії ${batch.batchId}`);
    events = [`Продано ${command.payload.quantityTons} т, виручка ${revenue} UAH.`];
  } else if (command.commandType === 'SAVE_STATE') {
    events = ['SaveState запитано UI-збереженням.'];
  }

  state.eventLog.push(...events);
  return accept(current, state, 'OK', events);
}

export function calculateOfflineMinutes(state: WorldState, now: number): number {
  if (state.isPaused || state.lastRealTimestamp <= 0 || now <= state.lastRealTimestamp) return 0;
  const elapsedSeconds = Math.min(
    (now - state.lastRealTimestamp) / 1000,
    assumptions.offlineSafeWindowRealSeconds,
  );
  const wholeTicks = Math.floor((elapsedSeconds * assumptions.gameMinutesPerRealSecond) / 15);
  return wholeTicks * 15;
}
