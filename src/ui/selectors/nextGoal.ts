import { assumptions } from '../../core/config';
import type { Command, WorldState } from '../../core/types';
import {
  getCrop,
  getMachine,
  getSpecialty,
} from '../../data/catalog';
import {
  CONTRACTOR_LABEL,
  HARVEST_COMBINE_MODEL_ID,
  findOwnHarvestCombine,
  type FieldCropId,
} from '../fieldConstants';
import { formatMoney } from '../format';

export interface NextGoal {
  title: string;
  description: string;
  action: string;
  disabled: boolean;
  command?: Command;
}

export function selectNextGoal(state: WorldState, selectedCropId: FieldCropId = 'C-03'): NextGoal {
  const issuedAtGameMinute = state.gameMinute;
  if (state.seasonComplete) {
    if (!state.machines.some((machine) => machine.modelId === 'M-01')) {
      const machine = getMachine('M-01');
      return {
        title: 'Переходьте до власної техніки',
        description: `Придбайте ${machine.name} за ${formatMoney(machine.priceUah)}. Трактор залишиться вашим активом.`,
        action: 'Придбати міні-трактор',
        disabled: state.balance.UAH < machine.priceUah,
        command: { commandKey: 'buy-M-01', commandType: 'BUY_MACHINE', payload: { machineId: machine.id }, issuedAtGameMinute },
      };
    }
    if (!state.workers.some((worker) => worker.specialtyId === 'S-01')) {
      const specialty = getSpecialty('S-01');
      return {
        title: 'Найміть тракториста',
        description: `Розряд 3 · ${formatMoney(specialty.baseMonthlySalaryUah)} на місяць. Зарплата списується на початку кожного місяця.`,
        action: 'Найняти тракториста',
        disabled: false,
        command: { commandKey: 'hire-S-01', commandType: 'HIRE_WORKER', payload: { specialtyId: specialty.id, grade: 3 }, issuedAtGameMinute },
      };
    }
    const currentYear = Number(state.calendarDate.slice(0, 4));
    const monthDay = state.calendarDate.slice(5);
    if (currentYear > state.seasonYear && monthDay >= '03-01' && monthDay <= '04-20') {
      return {
        title: `Розпочніть сезон ${currentYear}`,
        description: `Продовжіть оренду поля за ${formatMoney(state.field.areaHa * assumptions.leaseCostPerHaPerSeasonUah)} та підготуйте його до нового врожаю.`,
        action: 'Почати новий сезон',
        disabled: state.balance.UAH < state.field.areaHa * assumptions.leaseCostPerHaPerSeasonUah,
        command: { commandKey: `start-season-${currentYear}`, commandType: 'START_NEXT_SEASON', payload: { year: currentYear }, issuedAtGameMinute },
      };
    }
    return {
      title: 'Перший сезон завершено',
      description: `Власна техніка й штат доступні. Наступне весняне вікно посіву — сезон ${state.seasonYear + 1}.`,
      action: 'Господарство розвивається',
      disabled: true,
    };
  }
  if (!state.field.leased) {
    const cost = assumptions.initialFieldAreaHa * assumptions.leaseCostPerHaPerSeasonUah;
    return {
      title: 'Орендуйте перше поле',
      description: `${state.field.areaHa} га для навчального сезону. Оренда на сезон — ${formatMoney(cost)}.`,
      action: 'Орендувати поле',
      disabled: state.balance.UAH < cost,
      command: { commandKey: `rent-${state.seasonYear}`, commandType: 'RENT_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
    };
  }
  if (!state.field.soilAnalyzed) {
    return {
      title: 'Перевірте ґрунт перед сівбою',
      description: `Аналіз покаже стан поля й відкриє наступний крок. Вартість — ${formatMoney(assumptions.soilAnalysisCostUah)}.`,
      action: state.activeTask?.kind === 'SOIL_ANALYSIS' ? 'Аналіз триває' : 'Замовити аналіз ґрунту',
      disabled: Boolean(state.activeTask),
      command: { commandKey: `soil-${state.seasonYear}`, commandType: 'ANALYZE_SOIL', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
    };
  }
  if (!state.field.cropId) {
    const sowDate = state.calendarDate.slice(5);
    const selectedCrop = getCrop(selectedCropId);
    const cropInWindow = sowDate >= selectedCrop.sowingWindow.start && sowDate <= selectedCrop.sowingWindow.end;
    const cropName = cropInWindow ? selectedCrop.name : `Вікно ${selectedCrop.name.toLowerCase()} ще не настало`;
    const costPerHa = selectedCrop.seedRateKgPerHa * selectedCrop.seedPriceUahPerTon / 1000;
    const cost = costPerHa * state.field.areaHa;
    return {
      title: 'Оберіть культуру й засійте поле',
      description: `${cropName}. Насіння ${selectedCrop.seedRateKgPerHa} кг/га · ${formatMoney(cost)} за поле. ${CONTRACTOR_LABEL} виконає посів.`,
      action: state.activeTask?.kind === 'SOWING' ? 'Посів триває' : cropInWindow ? `Посіяти ${selectedCrop.name.toLowerCase()}` : 'Очікування календарного вікна',
      disabled: Boolean(state.activeTask) || !cropInWindow || state.weather === 'RAIN' || state.balance.UAH < cost,
      command: { commandKey: `sow-${state.seasonYear}-${selectedCropId}`, commandType: 'SOW_CROP', payload: { fieldId: 'FIELD-01', cropId: selectedCropId }, issuedAtGameMinute },
    };
  }
  if (state.field.stage !== 'READY' && state.field.stage !== 'HARVESTING') {
    return {
      title: `Вирощуйте ${getCrop(state.field.cropId).name.toLowerCase()}`,
      description: `Ріст: ${state.field.progressPct.toFixed(1)}%. Погодні умови змінюються за детермінованим seed.`,
      action: 'Культура росте',
      disabled: true,
    };
  }
  if (state.field.stage === 'READY' && !state.activeTask) {
    const combine = findOwnHarvestCombine(state);
    if (combine) {
      const definition = getMachine(HARVEST_COMBINE_MODEL_ID);
      if (definition.workRateHaPerHour === undefined || definition.fuelLitersPerHour === undefined) {
        throw new Error('M06_HARVEST_PARAMETERS_MISSING');
      }
      const requiredFuel = Number((state.field.areaHa / definition.workRateHaPerHour * definition.fuelLitersPerHour).toFixed(3));
      return {
        title: 'Зберіть урожай власною технікою',
        description: `Комбайн ${HARVEST_COMBINE_MODEL_ID} потребує ${requiredFuel.toFixed(1)} л дизеля; на складі ${state.fuelStockLiters.toFixed(1)} л.`,
        action: 'Почати комбайнування',
        disabled: state.weather === 'RAIN' || state.fuelStockLiters < requiredFuel,
        command: { commandKey: `harvest-${state.seasonYear}-${state.field.previousCropId ?? state.field.cropId}`, commandType: 'HARVEST_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
      };
    }
    const cost = assumptions.contractorCostPerHaUah * state.field.areaHa;
    return {
      title: 'Замовте комбайнування',
      description: `${CONTRACTOR_LABEL} збере врожай за ${formatMoney(cost)}.`,
      action: 'Замовити збирання',
      disabled: state.weather === 'RAIN' || state.balance.UAH < cost,
      command: { commandKey: `harvest-${state.seasonYear}-${state.field.previousCropId ?? state.field.cropId}`, commandType: 'HARVEST_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
    };
  }
  if (state.activeTask?.kind === 'HARVEST') {
    return { title: 'Збираємо врожай', description: `${CONTRACTOR_LABEL} працює в полі. Після завершення зерно з’явиться на складі.`, action: 'Збирання триває', disabled: true };
  }
  return { title: 'Урожай зібрано', description: 'Відкрийте склад і продайте доступну партію врожаю.', action: 'Урожай на складі', disabled: true };
}
