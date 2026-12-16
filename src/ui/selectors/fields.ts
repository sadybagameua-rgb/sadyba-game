import { assumptions } from '../../core/config';
import { marketPrice } from '../../core/market';
import { legacySeedPrice } from '../../core/legacyPrices';
import { fieldRentUah, fieldRentUahFor } from '../../core/lease';
import type { ActiveTask, ActiveTaskV40, Field, FieldTaskV40, FieldV40, WorldState, WorldStateV40 } from '../../core/types';
import { getCrop, type CropDefinition } from '../../data/catalog';
import { formatNumber, formatPercent } from '../format';

export interface FieldCrop {
  id: CropDefinition['id'];
  name: string;
  sowingWindow: CropDefinition['sowingWindow'];
  harvestWindow: CropDefinition['harvestWindow'];
  seedRateKgPerHa: number;
  npk: CropDefinition['npk'];
  targetMoisturePct: number;
  storageMonths: number;
  basePriceUahPerTon: number;
  marketPriceUahPerTon: number;
  seedSku: string;
  seedPriceUahPerTon: number;
  assumption: string | null;
}

export interface FieldViewModel {
  fieldId: string;
  areaHa: number;
  leased: boolean;
  leaseCostUahPerYear: number;
  soilAnalyzed: boolean;
  humusPct: number | null;
  moisturePct: number | null;
  moistureText: string | null;
  npk: Field['npk'] | null;
  stage: Field['stage'];
  progressPct: number;
  growthRemainingMinutes: number;
  cropId: Field['cropId'];
  previousCropId: string | null;
  crop: FieldCrop | null;
  activeTask: ActiveTask | FieldTaskV40 | null;
  temperatureC: null;
  moistureMm: null;
  growingDegreeDays: null;
  yieldForecastTons: null;
}

function selectField(field: Field | FieldV40, activeTask: ActiveTask | FieldTaskV40 | null, state: WorldState, leaseCostUahPerYear: number): FieldViewModel {
  const crop = field.cropId ? getCrop(field.cropId) : null;
  const task = activeTask && activeTask.kind !== 'DELIVERY' && activeTask.targetFieldId === field.fieldId
    ? activeTask
    : null;

  return {
    fieldId: field.fieldId,
    areaHa: field.areaHa,
    leased: 'tenure' in field ? field.tenure !== 'NONE' : field.leased,
    leaseCostUahPerYear,
    soilAnalyzed: field.soilAnalyzed,
    humusPct: field.soilAnalyzed ? field.humusPct : null,
    moisturePct: field.soilAnalyzed ? field.moisturePct : null,
    moistureText: field.soilAnalyzed ? `${formatNumber(field.waterMm)} мм із ${formatNumber(assumptions.soilWaterCapacityMm)} (${formatPercent(field.moisturePct)})` : null,
    npk: field.soilAnalyzed ? field.npk : null,
    stage: field.stage,
    progressPct: field.progressPct,
    growthRemainingMinutes: field.growthRemainingMinutes,
    cropId: field.cropId,
    previousCropId: field.previousCropId,
    crop: crop ? {
      id: crop.id,
      name: crop.name,
      sowingWindow: crop.sowingWindow,
      harvestWindow: crop.harvestWindow,
      seedRateKgPerHa: crop.seedRateKgPerHa,
      npk: crop.npk,
      targetMoisturePct: crop.targetMoisturePct,
      storageMonths: crop.storageMonths,
      basePriceUahPerTon: crop.basePriceUahPerTon,
      marketPriceUahPerTon: marketPrice(state, crop.id),
      seedSku: crop.seedSku,
      seedPriceUahPerTon: legacySeedPrice(state, crop.id, crop.seedPriceUahPerTon),
      assumption: 'assumption' in crop ? String(crop.assumption) : null,
    } : null,
    activeTask: task,
    temperatureC: null,
    moistureMm: null,
    growingDegreeDays: null,
    yieldForecastTons: null,
  };
}

export function selectFields(state: WorldState, stateV40?: WorldStateV40): FieldViewModel[] {
  if (!stateV40) return [selectField(state.field, state.activeTask, state,
    fieldRentUahFor(state.field.areaHa, state.catalog.startOblastId))];
  return stateV40.fields.map((field) => {
    const activeTask: ActiveTaskV40 | null = stateV40.activeTasks.find((task) =>
      task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId) ?? null;
    return selectField(field, activeTask, state, fieldRentUah(field));
  });
}

export function selectFieldOblastId(state: WorldState): WorldState['catalog']['startOblastId'] {
  return state.catalog.startOblastId;
}
