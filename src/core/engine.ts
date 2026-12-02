import { assumptions } from './config';
import { getCrop, getMachine, getResource, getSpecialty } from '../data/catalog';
import type { Batch, Command, CommandResult, LedgerEntry, WorldState } from './types';

function cloneState(state: WorldState): WorldState {
  return structuredClone(state);
}

function addLedger(state: WorldState, commandKey: string, kind: 'INCOME' | 'EXPENSE', amount: number, description: string): void {
  const entry: LedgerEntry = { key: commandKey, minute: state.gameMinute, kind, currency: 'UAH', amount, description };
  state.ledger.push(entry);
  state.balance.UAH += kind === 'INCOME' ? amount : -amount;
}

function processPayroll(state: WorldState, previousDate: string): string | null {
  const date = state.calendarDate;
  if (date.slice(8, 10) !== assumptions.payrollDayOfMonth || date.slice(0, 7) === previousDate.slice(0, 7)) return null;
  const payrollKey = `PAYROLL-${date.slice(0, 7)}`;
  if (state.ledger.some((entry) => entry.key === payrollKey)) return null;
  const due = Number((state.payrollArrearsUah + state.workers.reduce((sum, worker) => sum + worker.monthlySalaryUah, 0)).toFixed(2));
  if (due <= 0) return null;
  const paid = Number(Math.min(state.balance.UAH, due).toFixed(2));
  state.processedCommandKeys.push(payrollKey);
  addLedger(state, payrollKey, 'EXPENSE', paid, 'Місячний фонд оплати праці');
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
    if (task.machineUnitId && task.operationHours !== undefined) {
      const machine = state.machines.find((item) => item.unitId === task.machineUnitId);
      if (machine) {
        machine.engineHours = Number((machine.engineHours + task.operationHours).toFixed(2));
        machine.hoursSinceTo250 = Number((machine.hoursSinceTo250 + task.operationHours).toFixed(2));
        machine.conditionPct = Math.max(10, Number((machine.conditionPct - task.operationHours * assumptions.machineWearPercentPerEngineHour).toFixed(2)));
      }
    }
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
      const payrollEvent = processPayroll(state, previousDate);
      if (payrollEvent) events.push(payrollEvent);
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
    const crop = getCrop(command.payload.cropId);
    const costPerHa = crop.seedRateKgPerHa * crop.seedPriceUahPerTon / 1000;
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
    const combine = state.machines.find((machine) =>
      machine.modelId === 'M-06' && machine.conditionPct > 10
      && state.workers.some((worker) => worker.specialtyId === 'S-02'));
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
    const fuelCost = Math.ceil(fuelLiters * getResource('SKU-55').priceUahPerLiter);
    const contractorCost = assumptions.contractorCostPerHaUah * state.field.areaHa;
    const cost = combineDefinition ? fuelCost : contractorCost;
    if (state.balance.UAH < cost) return reject(current, 'INSUFFICIENT_FUNDS');
    addLedger(
      state,
      command.commandKey,
      'EXPENSE',
      cost,
      combineDefinition ? 'Власне комбайнування: дизельне паливо' : 'Підрядник на жнива',
    );
    state.field.stage = 'HARVESTING';
    state.activeTask = {
      taskId: `TASK-${state.gameMinute}-HARVEST`,
      kind: 'HARVEST',
      targetFieldId: 'FIELD-01',
      remainingMinutes: combineDefinition ? Math.ceil(operationHours * 60) : assumptions.harvestDurationGameMinutes,
      ...(combine ? { machineUnitId: combine.unitId, operationHours } : {}),
    };
    events = [combine
      ? `Комбайнування власним М-06 розпочато. Пальне: ${fuelLiters.toFixed(1)} л.`
      : 'Комбайнування підрядником розпочато.'];
  } else if (command.commandType === 'START_NEXT_SEASON') {
    if (!state.seasonComplete) return reject(current, 'SEASON_NOT_COMPLETE');
    const currentYear = Number(state.calendarDate.slice(0, 4));
    if (command.payload.year !== currentYear || currentYear <= state.seasonYear) return reject(current, 'INVALID_SEASON_YEAR');
    if (state.calendarDate.slice(5) < '03-01' || state.calendarDate.slice(5) > '04-20') return reject(current, 'OUTSIDE_SEASON_START_WINDOW');
    const rent = state.field.areaHa * assumptions.leaseCostPerHaPerSeasonUah;
    if (state.balance.UAH < rent) return reject(current, 'INSUFFICIENT_FUNDS');
    addLedger(state, command.commandKey, 'EXPENSE', rent, `Оренда поля на сезон ${currentYear}`);
    state.seasonYear = currentYear;
    state.seasonComplete = false;
    state.field.leased = true;
    state.field.soilAnalyzed = false;
    state.field.cropId = null;
    state.field.stage = 'FALLOW';
    state.field.progressPct = 0;
    state.field.growthRemainingMinutes = 0;
    state.field.moisturePct = assumptions.initialMoisturePct;
    state.activeTask = null;
    events = [`Почато сезон ${currentYear}: договір оренди продовжено.`];
  } else if (command.commandType === 'SERVICE_MACHINE') {
    const machine = state.machines.find((item) => item.unitId === command.payload.unitId);
    if (!machine) return reject(current, 'MACHINE_NOT_FOUND');
    if (command.payload.serviceType === 'TO250') {
      if (machine.hoursSinceTo250 < 250) return reject(current, 'TO250_NOT_DUE');
      if (state.balance.UAH < assumptions.to250ServiceCostUah) return reject(current, 'INSUFFICIENT_FUNDS');
      addLedger(state, command.commandKey, 'EXPENSE', assumptions.to250ServiceCostUah, 'Регламентне ТО-250 · комплект SKU-53');
      machine.hoursSinceTo250 = 0;
      machine.conditionPct = Math.min(100, machine.conditionPct + 10);
      events = [`Виконано ТО-250 для ${machine.unitId}.`];
    } else {
      if (machine.conditionPct >= 100) return reject(current, 'MACHINE_REPAIR_NOT_NEEDED');
      if (state.balance.UAH < assumptions.machineRepairCostUah) return reject(current, 'INSUFFICIENT_FUNDS');
      addLedger(state, command.commandKey, 'EXPENSE', assumptions.machineRepairCostUah, 'Ремонт техніки · ремкомплект SKU-54');
      machine.conditionPct = Math.min(100, Number((machine.conditionPct + assumptions.machineRepairConditionGainPct).toFixed(2)));
      events = [`Відремонтовано ${machine.unitId}; стан ${machine.conditionPct}%.`];
    }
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
    if (state.payrollArrearsUah > 0) {
      const arrearsPaid = Number(Math.min(state.balance.UAH, state.payrollArrearsUah).toFixed(2));
      if (arrearsPaid > 0) {
        const arrearsKey = `PAYROLL-ARREARS-${command.commandKey}`;
        state.processedCommandKeys.push(arrearsKey);
        addLedger(state, arrearsKey, 'EXPENSE', arrearsPaid, 'Погашення заборгованості із зарплати');
        state.payrollArrearsUah = Number((state.payrollArrearsUah - arrearsPaid).toFixed(2));
        events.push(`Погашено зарплатну заборгованість: ${arrearsPaid} UAH.`);
      }
    }
    if (state.field.previousCropId && state.batches.every((item) => item.quantityTons === 0)) {
      state.seasonComplete = true;
      state.unlockedUiTabs = [...new Set([...state.unlockedUiTabs, 'UI-04', 'UI-10'])];
      events.push('Перший сезон завершено. Відкрито техніку та персонал.');
    }
  } else if (command.commandType === 'BUY_MACHINE') {
    if (!state.seasonComplete) return reject(current, 'FEATURE_LOCKED');
    const machine = getMachine(command.payload.machineId);
    if (state.balance.UAH < machine.priceUah) return reject(current, 'INSUFFICIENT_FUNDS');
    const unitNumber = state.machines.filter((item) => item.modelId === machine.id).length + 1;
    state.machines.push({
      unitId: `${machine.id}-${String(unitNumber).padStart(2, '0')}`,
      modelId: machine.id,
      conditionPct: 100,
      engineHours: 0,
      hoursSinceTo250: 0,
    });
    addLedger(state, command.commandKey, 'EXPENSE', machine.priceUah, `Придбання ${machine.name}`);
    events = [`Придбано ${machine.name}.`];
  } else if (command.commandType === 'HIRE_WORKER') {
    if (!state.seasonComplete) return reject(current, 'FEATURE_LOCKED');
    const specialty = getSpecialty(command.payload.specialtyId);
    if (state.workers.some((worker) => worker.specialtyId === specialty.id)) return reject(current, 'SPECIALTY_ALREADY_STAFFED');
    const multiplier = assumptions.salaryGradeMultipliers[command.payload.grade - 1];
    if (multiplier === undefined) return reject(current, 'INVALID_GRADE');
    const workerId = `WORKER-${specialty.id}-${state.workers.length + 1}`;
    state.workers.push({
      workerId,
      specialtyId: specialty.id,
      grade: command.payload.grade,
      monthlySalaryUah: Math.round(specialty.baseMonthlySalaryUah * multiplier),
    });
    events = [`Найнято: ${specialty.name}, ${state.workers.at(-1)?.monthlySalaryUah} UAH/місяць.`];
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
