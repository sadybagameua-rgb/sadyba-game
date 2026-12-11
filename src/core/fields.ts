import type { FieldInstance } from '../data/fields/schema';
import { assumptions } from './config';
import type { CostCategory, FieldV40 } from './types';

export function zeroCosts(): Record<CostCategory, number> {
  return { RENT: 0, SOIL: 0, SEED: 0, FERTILIZER: 0, HERBICIDE: 0, SERVICES: 0, FUEL: 0 };
}

export function createStartField(oblastId: string): FieldV40 {
  return {
    fieldId: 'FIELD-01',
    oblastId,
    areaHa: assumptions.initialFieldAreaHa,
    tenure: 'NONE',
    leaseUntilMinute: null,
    soilAnalyzed: false,
    humusPct: assumptions.initialHumusPct,
    moisturePct: assumptions.initialMoisturePct,
    waterMm: Number((assumptions.initialMoisturePct / 100 * assumptions.soilWaterCapacityMm).toFixed(2)),
    npk: { n: 0, p: 0, k: 0 },
    tilled: false,
    appliedNpk: { n: 0, p: 0, k: 0 },
    cropId: null,
    stage: 'FALLOW',
    progressPct: 0,
    growthRemainingMinutes: 0,
    growth: null,
    previousCropId: null,
    cycle: { no: 1, openedAtMinute: 0, costs: zeroCosts() },
  };
}

export function createParcelField(
  catalogField: FieldInstance, mode: 'rented' | 'owned', sinceMinute: number,
): FieldV40 {
  return {
    ...createStartField(catalogField.oblastId),
    fieldId: catalogField.id,
    areaHa: catalogField.areaHa,
    tenure: mode === 'rented' ? 'LEASED' : 'OWNED',
    leaseUntilMinute: mode === 'rented' ? sinceMinute + assumptions.parcelRentTermGameMinutes : null,
    cycle: { no: 1, openedAtMinute: sinceMinute, costs: zeroCosts() },
  };
}
