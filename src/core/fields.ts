import type { FieldInstance } from '../data/fields/schema';
import { soilSupply } from './agronomy';
import { assumptions } from './config';
import type { ActiveTaskV40, CostCategory, FieldV40, WorldStateV40 } from './types';

export function getField(state: Pick<WorldStateV40, 'fields'>, fieldId: string): FieldV40 {
  const field = state.fields.find((candidate) => candidate.fieldId === fieldId);
  if (!field) throw new Error('FIELD_NOT_FOUND');
  return field;
}

export function homeField(state: Pick<WorldStateV40, 'fields'>): FieldV40 {
  const field = state.fields[0];
  if (!field) throw new Error('FIELD_NOT_FOUND');
  return field;
}

export function fieldLabel(state: Pick<WorldStateV40, 'fields'>, field: FieldV40): string {
  const index = state.fields.findIndex((candidate) => candidate.fieldId === field.fieldId);
  if (index < 0) throw new Error('FIELD_NOT_FOUND');
  return index === 0 ? 'Поле старту' : `Поле ${index + 1}`;
}

export function taskForField(
  state: Pick<WorldStateV40, 'activeTasks'>,
  fieldId: string,
): ActiveTaskV40 | null {
  return state.activeTasks.find(
    (task) => task.kind !== 'DELIVERY' && task.targetFieldId === fieldId,
  ) ?? null;
}

export function zeroCosts(): Record<CostCategory, number> {
  return { RENT: 0, SOIL: 0, SEED: 0, FERTILIZER: 0, HERBICIDE: 0, SERVICES: 0, FUEL: 0 };
}

export function createStartField(oblastId: string, seed = 20260301): FieldV40 {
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
    npk: soilSupply(seed, 'FIELD-01'),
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
  catalogField: FieldInstance, mode: 'rented' | 'owned', sinceMinute: number, seed = 20260301,
): FieldV40 {
  return {
    ...createStartField(catalogField.oblastId, seed),
    fieldId: catalogField.id,
    areaHa: catalogField.areaHa,
    npk: soilSupply(seed, catalogField.id),
    tenure: mode === 'rented' ? 'LEASED' : 'OWNED',
    leaseUntilMinute: mode === 'rented' ? sinceMinute + assumptions.parcelRentTermGameMinutes : null,
    cycle: { no: 1, openedAtMinute: sinceMinute, costs: zeroCosts() },
  };
}
