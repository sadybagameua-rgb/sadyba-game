import type { WorldState } from '../core/types';

/** Значення дзеркалять правила HARVEST_FIELD / SOW_CROP у src/core/engine.ts. */
export const HARVEST_COMBINE_MODEL_ID = 'M-06' as const;
export const COMBINE_OPERATOR_SPECIALTY_ID = 'S-02' as const;
export const COMBINE_MIN_CONDITION_PCT = 10;
export const CONTRACTOR_LABEL = 'Підрядник';
export const FIELD_CROP_IDS = ['C-03', 'C-08'] as const;
export type FieldCropId = typeof FIELD_CROP_IDS[number];

export function isFieldCropId(value: unknown): value is FieldCropId {
  return FIELD_CROP_IDS.some((id) => id === value);
}

export function findOwnHarvestCombine(state: WorldState): WorldState['machines'][number] | undefined {
  return state.machines.find((machine) =>
    machine.modelId === HARVEST_COMBINE_MODEL_ID && machine.conditionPct > COMBINE_MIN_CONDITION_PCT
    && state.workers.some((worker) => worker.specialtyId === COMBINE_OPERATOR_SPECIALTY_ID));
}
