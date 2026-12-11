import { assumptions } from '../../core/config';
import { legacySeedPrice } from '../../core/legacyPrices';
import { operatorBlockCode } from '../../core/staffing';
import type { Command, WorldState } from '../../core/types';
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

export function selectFieldWorks(state: WorldState, fieldId: string, cropId: CropDefinition['id']): FieldWork[] {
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
  const rentCost = assumptions.initialFieldAreaHa * assumptions.leaseCostPerHaPerYearUah;
  const costPerHa = crop.seedRateKgPerHa * legacySeedPrice(state, crop.id, crop.seedPriceUahPerTon) / 1000;
  const seedCost = costPerHa * field.areaHa;
  const harvestCost = definition ? 0 : getOperation('HARVEST').contractorFeeUahPerHa * field.areaHa;
  const makeWork = (
    type: FieldWorkType, refusalCode: string | null, costs: FieldWork['costs'],
  ): FieldWork => {
    const code = state.isPaused ? 'GAME_PAUSED' : refusalCode;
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
        hours: assumptions.sowingDurationGameMinutes / 60, machine: CONTRACTOR_LABEL, operator: null,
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
        hours: operationHours ?? assumptions.harvestDurationGameMinutes / 60,
        machine: definition?.name ?? CONTRACTOR_LABEL, operator: null,
      }),
  ];
}
