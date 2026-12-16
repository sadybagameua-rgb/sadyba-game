import { assumptions } from '../../core/config';
import { legacySeedPrice } from '../../core/legacyPrices';
import { operatorBlockCode } from '../../core/staffing';
import { getField, taskForField } from '../../core/fields';
import { operationDurationMinutes, quoteOperation } from '../../core/operations';
import { fieldRentUahFor } from '../../core/lease';
import type { Command, CommandV40, CropId, Executor, OperationId, WorldState, WorldStateV40 } from '../../core/types';
import { getCrop, getMachine, getOperation, type CropDefinition } from '../../data/catalog';
import { COMBINE_OPERATOR_SPECIALTY_ID, CONTRACTOR_LABEL, HARVEST_COMBINE_MODEL_ID, findOwnHarvestCombine } from '../fieldConstants';

export type FieldWorkType = 'RENT_FIELD' | 'ANALYZE_SOIL' | 'SOW_CROP' | 'HARVEST_FIELD';
type FieldCommand = Extract<Command, { commandType: FieldWorkType }>;

export function selectSowingWindow(calendarDate: string, cropId: CropDefinition['id'] | null): boolean | null {
  if (!cropId) return null;
  const { sowingWindow } = getCrop(cropId);
  const monthDay = calendarDate.slice(5);
  return monthDay >= sowingWindow.start && monthDay <= sowingWindow.end;
}

export interface FieldWork {
  type: FieldWorkType;
  enabled: boolean;
  refusalCode: string | null;
  command: FieldCommand | null;
  costs: {
    moneyUah: number;
    seedKg: number | null;
    fuelLiters: number | null;
    hours: number | null;
    machine: string | null;
    operator: null;
  };
}

function selectLegacyFieldWorks(state: WorldState, fieldId: string, cropId: CropDefinition['id']): FieldWork[] {
  const field = state.field;
  if (field.fieldId !== fieldId) throw new Error(`FIELD_VIEW_MISSING:${fieldId}`);
  const crop = getCrop(cropId);
  const monthDay = state.calendarDate.slice(5);
  const harvestCrop = field.cropId ? getCrop(field.cropId) : null;
  const combine = findOwnHarvestCombine(state);
  const definition = combine ? getMachine(HARVEST_COMBINE_MODEL_ID) : null;
  let operationHours: number | null = null;
  let fuelLiters: number | null = null;
  if (definition) {
    if (definition.workRateHaPerHour === undefined || definition.fuelLitersPerHour === undefined) {
      throw new Error('M06_HARVEST_PARAMETERS_MISSING');
    }

    operationHours = field.areaHa / definition.workRateHaPerHour;
    fuelLiters = operationHours * definition.fuelLitersPerHour;
  }
  const requiredFuelLiters = fuelLiters === null ? null : Number(fuelLiters.toFixed(3));
  const rentCost = fieldRentUahFor(field.areaHa, state.catalog.startOblastId);
  const costPerHa = crop.seedRateKgPerHa * legacySeedPrice(state, crop.id, crop.seedPriceUahPerTon) / 1000;
  const seedCost = costPerHa * field.areaHa;
  const harvestCost = definition ? 0 : getOperation('HARVEST').contractorFeeUahPerHa * field.areaHa;
  const makeWork = (
    type: FieldWorkType, refusalCode: string | null, costs: FieldWork['costs'],
  ): FieldWork => {
    const code = refusalCode;
    if (code !== null) return { type, enabled: false, refusalCode: code, command: null, costs };
    const command: FieldCommand = type === 'SOW_CROP'
      ? {
        commandType: type, payload: { fieldId: field.fieldId, cropId },
        commandKey: `field-${type}-${state.gameMinute}-${state.processedCommandKeys.length}`,
        issuedAtGameMinute: state.gameMinute,
      }
      : {
        commandType: type, payload: { fieldId: field.fieldId },
        commandKey: `field-${type}-${state.gameMinute}-${state.processedCommandKeys.length}`,
        issuedAtGameMinute: state.gameMinute,
      };
    return { type, enabled: true, refusalCode: null, command, costs };
  };

  return [
    makeWork('RENT_FIELD',
      field.leased ? 'FIELD_ALREADY_RENTED'
        : state.balance.UAH < rentCost ? 'INSUFFICIENT_FUNDS' : null,
      { moneyUah: rentCost, seedKg: null, fuelLiters: null, hours: null, machine: null, operator: null }),
    makeWork('ANALYZE_SOIL',
      !field.leased ? 'FIELD_NOT_RENTED'
        : field.soilAnalyzed ? 'SOIL_ALREADY_ANALYZED'
          : state.activeTask ? 'ACTIVE_TASK_EXISTS'
            : state.balance.UAH < assumptions.soilAnalysisCostUah ? 'INSUFFICIENT_FUNDS' : null,
      {
        moneyUah: assumptions.soilAnalysisCostUah, seedKg: null, fuelLiters: null,
        hours: assumptions.soilSamplingDurationGameMinutes / 60, machine: null, operator: null,
      }),
    makeWork('SOW_CROP',
      !field.soilAnalyzed ? 'SOIL_NOT_ANALYZED'
        : field.stage !== 'FALLOW' ? 'FIELD_NOT_AVAILABLE'
          : state.activeTask ? 'ACTIVE_TASK_EXISTS'
            : !selectSowingWindow(state.calendarDate, cropId) ? 'OUTSIDE_SOWING_WINDOW'
              : state.weather === 'RAIN' || field.moisturePct > 85 ? 'WEATHER_BLOCKED'
                : state.balance.UAH < seedCost ? 'INSUFFICIENT_FUNDS' : null,
      {
        moneyUah: seedCost, seedKg: crop.seedRateKgPerHa * field.areaHa, fuelLiters: null,
        hours: operationDurationMinutes('SOW', field.areaHa, 'CONTRACTOR') / 60, machine: CONTRACTOR_LABEL, operator: null,
      }),
    makeWork('HARVEST_FIELD',
      !field.cropId ? 'NO_CROP'
        : field.stage !== 'READY' ? 'CROP_NOT_READY'
          : harvestCrop && (monthDay < harvestCrop.harvestWindow.start || monthDay > harvestCrop.harvestWindow.end) ? 'OUTSIDE_HARVEST_WINDOW'
            : state.activeTask ? 'ACTIVE_TASK_EXISTS'
              : state.weather === 'RAIN' ? 'WEATHER_BLOCKED'
                : definition && operatorBlockCode(state, COMBINE_OPERATOR_SPECIALTY_ID) ? operatorBlockCode(state, COMBINE_OPERATOR_SPECIALTY_ID)
                : requiredFuelLiters !== null && state.fuelStockLiters + 1e-9 < requiredFuelLiters ? 'INSUFFICIENT_FUEL_STOCK'
                  : state.balance.UAH < harvestCost ? 'INSUFFICIENT_FUNDS' : null,
      {
        moneyUah: harvestCost, seedKg: null, fuelLiters: requiredFuelLiters,
        hours: operationDurationMinutes('HARVEST', field.areaHa, definition ? 'OWN' : 'CONTRACTOR') / 60,
        machine: definition?.name ?? CONTRACTOR_LABEL, operator: null,
      }),
  ];
}

export interface FieldExecutorOption {
  executor: Executor;
  enabled: boolean;
  refusalCode: string | null;
  command: CommandV40 | null;
  feeUah: number;
  fuelLiters: number;
  hours: number;
  durationMinutes: number;
  machineUnitIds: string[];
  operatorWorkerId: string | null;
}

export interface FieldWorkV40 {
  operation: OperationId | 'ANALYZE_SOIL';
  label: string;
  status: 'done' | 'available' | 'blocked';
  statusText: string;
  reason: string | null;
  executors: FieldExecutorOption[];
}

function operationCommand(
  state: WorldStateV40,
  operation: OperationId,
  fieldId: string,
  cropId: CropId,
  executor: Executor,
): CommandV40 {
  const commandKey = `field-${operation}-${executor}-${state.gameMinute}-${state.processedCommandKeys.length}`;
  const issuedAtGameMinute = state.gameMinute;
  if (operation === 'SOW') {
    return { commandKey, commandType: 'SOW_CROP', payload: { fieldId, cropId, executor }, issuedAtGameMinute };
  }
  if (operation === 'HARVEST') {
    return { commandKey, commandType: 'HARVEST_FIELD', payload: { fieldId, executor }, issuedAtGameMinute };
  }
  if (operation === 'FERTILIZE') {
    return { commandKey, commandType: 'FERTILIZE_FIELD', payload: { fieldId, executor, cropId }, issuedAtGameMinute };
  }
  if (operation === 'TILL') {
    return { commandKey, commandType: 'TILL_FIELD', payload: { fieldId, executor }, issuedAtGameMinute };
  }
  if (operation === 'DISC') {
    return { commandKey, commandType: 'DISC_FIELD', payload: { fieldId, executor }, issuedAtGameMinute };
  }
  return { commandKey, commandType: 'SPRAY_FIELD', payload: { fieldId, executor }, issuedAtGameMinute };
}

function completedOperation(state: WorldStateV40, fieldId: string, operation: OperationId): boolean {
  const field = getField(state, fieldId);
  if (operation === 'TILL' || operation === 'DISC') return field.tilled;
  if (operation === 'FERTILIZE') return field.appliedNpk.n > 0 || field.appliedNpk.p > 0 || field.appliedNpk.k > 0;
  if (operation === 'SOW') return field.cropId !== null;
  if (operation === 'SPRAY') return field.growth?.weedsControlled === true;
  return field.previousCropId !== null && field.stage === 'FALLOW';
}

export function selectFieldWorksV40(
  state: WorldStateV40,
  fieldId: string,
  cropId: CropId,
): FieldWorkV40[] {
  const field = getField(state, fieldId);
  const activeTask = taskForField(state, fieldId);
  const soilCode = field.tenure === 'NONE' ? 'FIELD_NOT_RENTED'
    : field.soilAnalyzed ? 'SOIL_ALREADY_ANALYZED'
      : activeTask ? 'FIELD_BUSY'
        : state.balance.UAH < assumptions.soilAnalysisCostUah ? 'INSUFFICIENT_FUNDS'
          : null;
  const soilEnabled = soilCode === null;
  const soilRefusal = soilCode;
  const soilCommand: CommandV40 | null = soilEnabled ? {
    commandKey: `field-soil-${fieldId}-${state.gameMinute}-${state.processedCommandKeys.length}`,
    commandType: 'ANALYZE_SOIL',
    payload: { fieldId },
    issuedAtGameMinute: state.gameMinute,
  } : null;
  const work: FieldWorkV40[] = [{
    operation: 'ANALYZE_SOIL',
    label: 'Аналіз ґрунту',
    status: soilCode === 'SOIL_ALREADY_ANALYZED' ? 'done' : soilEnabled ? 'available' : 'blocked',
    statusText: soilCode === 'SOIL_ALREADY_ANALYZED' ? 'Виконано' : soilEnabled ? 'Доступно' : 'Заблоковано',
    reason: soilRefusal,
    executors: [{
      executor: 'CONTRACTOR', enabled: soilEnabled, refusalCode: soilRefusal,
      command: soilCommand, feeUah: assumptions.soilAnalysisCostUah, fuelLiters: 0,
      hours: assumptions.soilSamplingDurationGameMinutes / 60,
      durationMinutes: assumptions.soilSamplingDurationGameMinutes,
      machineUnitIds: [], operatorWorkerId: null,
    }],
  }];
  const operations: Array<{ id: OperationId; label: string }> = [
    { id: 'TILL', label: 'Культивація' },
    { id: 'DISC', label: 'Дискування' },
    { id: 'FERTILIZE', label: 'Внесення добрив' },
    { id: 'SOW', label: 'Сівба' },
    { id: 'SPRAY', label: 'Обприскування' },
    { id: 'HARVEST', label: 'Збирання' },
  ];
  for (const { id, label } of operations) {
    const quotes = (['CONTRACTOR', 'OWN'] as const).map((executor): FieldExecutorOption => {
      const quote = quoteOperation(state, fieldId, id, executor, cropId);
      const refusalCode = quote.code;
      const enabled = quote.ok;
      return {
        executor,
        enabled,
        refusalCode: enabled ? null : refusalCode,
        command: enabled ? operationCommand(state, id, fieldId, cropId, executor) : null,
        feeUah: quote.feeUah,
        fuelLiters: quote.fuelLiters,
        hours: quote.hours,
        durationMinutes: quote.durationMinutes,
        machineUnitIds: quote.machineUnitIds,
        operatorWorkerId: quote.operatorWorkerId,
      };
    });
    const done = completedOperation(state, fieldId, id);
    const available = quotes.some((quote) => quote.enabled);
    work.push({
      operation: id,
      label,
      status: done ? 'done' : available ? 'available' : 'blocked',
      statusText: done ? 'Виконано' : available ? 'Доступно' : 'Заблоковано',
      reason: done ? null : quotes.find((quote) => quote.refusalCode)?.refusalCode ?? null,
      executors: quotes,
    });
  }
  return work;
}

export function selectFieldWorks(state: WorldState, fieldId: string, cropId: CropDefinition['id']): FieldWork[];
export function selectFieldWorks(state: WorldStateV40, fieldId: string, cropId: CropId): FieldWorkV40[];
export function selectFieldWorks(
  state: WorldState | WorldStateV40,
  fieldId: string,
  cropId: CropDefinition['id'],
): FieldWork[] | FieldWorkV40[] {
  return state.schemaVersion === 40
    ? selectFieldWorksV40(state, fieldId, cropId as CropId)
    : selectLegacyFieldWorks(state, fieldId, cropId);
}
