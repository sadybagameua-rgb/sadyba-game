import { assumptions } from '../../core/config';
import { legacySeedPrice } from '../../core/legacyPrices';
import { operatorBlockCode } from '../../core/staffing';
import type { Command, WorldState } from '../../core/types';
import {
  getCrop,
  getMachine,
  getOperation,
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
  if (state.field.previousCropId && !state.field.cropId && state.batches.some((batch) => batch.quantityTons > 0)) {
    return { title: 'Урожай зібрано', description: 'Відкрийте склад і продайте доступну партію врожаю.', action: 'Урожай на складі', disabled: true };
  }
  if (state.field.previousCropId && !state.field.cropId && state.batches.every((batch) => batch.quantityTons === 0)) {
    if (!state.machines.some((machine) => machine.modelId === 'M-01')) {
      const machine = getMachine('M-01');
      return {
        title: 'Переходьте до власної техніки',
        description: `Придбайте ${machine.name} за ${formatMoney(machine.priceUah)}. Трактор залишиться вашим активом.`,
        action: 'Придбати міні-трактор',
        disabled: state.balance.UAH < machine.priceUah,
        command: { commandKey: `buy-M-01-${state.gameMinute}`, commandType: 'BUY_MACHINE', payload: { machineId: machine.id }, issuedAtGameMinute },
      };
    }
    if (!state.workers.some((worker) => worker.specialtyId === 'S-01')) {
      const specialty = getSpecialty('S-01');
      return {
        title: 'Найміть тракториста',
        description: `Розряд 3 · ${formatMoney(specialty.baseMonthlySalaryUah)} на місяць. Зарплата списується на початку кожного місяця.`,
        action: 'Найняти тракториста',
        disabled: false,
        command: { commandKey: `hire-S-01-${state.gameMinute}`, commandType: 'HIRE_WORKER', payload: { specialtyId: specialty.id, grade: 3 }, issuedAtGameMinute },
      };
    }
  }
  if (!state.field.leased) {
    const cost = assumptions.initialFieldAreaHa * assumptions.leaseCostPerHaPerYearUah;
    return {
      title: 'Орендуйте перше поле',
      description: `${state.field.areaHa} га. Оренда на рік — ${formatMoney(cost)}.`,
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
    const costPerHa = selectedCrop.seedRateKgPerHa * legacySeedPrice(state, selectedCrop.id, selectedCrop.seedPriceUahPerTon) / 1000;
    const cost = costPerHa * state.field.areaHa;
    return {
      title: 'Оберіть культуру й засійте поле',
      description: `${cropName}. Насіння ${selectedCrop.seedRateKgPerHa} кг/га · ${formatMoney(cost)} за поле. ${CONTRACTOR_LABEL} виконає посів.`,
      action: state.activeTask?.kind === 'SOWING' ? 'Посів триває' : cropInWindow ? `Посіяти ${selectedCrop.name.toLowerCase()}` : 'Очікування календарного вікна',
      disabled: Boolean(state.activeTask) || !cropInWindow || state.weather === 'RAIN' || state.balance.UAH < cost,
      command: { commandKey: `sow-${state.gameMinute}-${state.processedCommandKeys.length}-${selectedCropId}`, commandType: 'SOW_CROP', payload: { fieldId: 'FIELD-01', cropId: selectedCropId }, issuedAtGameMinute },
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
        disabled: state.weather === 'RAIN' || operatorBlockCode(state, 'S-02') !== null || state.fuelStockLiters < requiredFuel,
        command: { commandKey: `harvest-${state.gameMinute}-${state.processedCommandKeys.length}`, commandType: 'HARVEST_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
      };
    }
    const cost = getOperation('HARVEST').contractorFeeUahPerHa * state.field.areaHa;
    return {
      title: 'Замовте комбайнування',
      description: `${CONTRACTOR_LABEL} збере врожай за ${formatMoney(cost)}.`,
      action: 'Замовити збирання',
      disabled: state.weather === 'RAIN' || state.balance.UAH < cost,
      command: { commandKey: `harvest-${state.gameMinute}-${state.processedCommandKeys.length}`, commandType: 'HARVEST_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
    };
  }
  if (state.activeTask?.kind === 'HARVEST') {
    return { title: 'Збираємо врожай', description: `${CONTRACTOR_LABEL} працює в полі. Після завершення зерно з’явиться на складі.`, action: 'Збирання триває', disabled: true };
  }
  return { title: 'Урожай зібрано', description: 'Відкрийте склад і продайте доступну партію врожаю.', action: 'Урожай на складі', disabled: true };
}
