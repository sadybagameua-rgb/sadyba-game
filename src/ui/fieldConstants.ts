import type { FieldTask, WorldState } from '../core/types';

/** Значення дзеркалять правила HARVEST_FIELD / SOW_CROP у src/core/engine.ts. */
export const HARVEST_COMBINE_MODEL_ID = 'M-06' as const;
export const COMBINE_OPERATOR_SPECIALTY_ID = 'S-02' as const;
export const COMBINE_MIN_CONDITION_PCT = 10;
export const CONTRACTOR_LABEL = 'Підрядник';
export const FIELD_CROP_IDS = ['C-03', 'C-08'] as const;
export type FieldCropId = typeof FIELD_CROP_IDS[number];

export function activeFieldMachineTask(state: WorldState, fieldId: string): FieldTask | null {
  const task = state.activeTask;
  return task && task.kind !== 'DELIVERY' && task.targetFieldId === fieldId
    && state.field.fieldId === fieldId && task.machineUnitId ? task : null;
}

export function isFieldCropId(value: unknown): value is FieldCropId {
  return FIELD_CROP_IDS.some((id) => id === value);
}

export function findOwnHarvestCombine(state: WorldState): WorldState['machines'][number] | undefined {
  return state.machines.find((machine) =>
    machine.modelId === HARVEST_COMBINE_MODEL_ID && machine.conditionPct > COMBINE_MIN_CONDITION_PCT
    && state.workers.some((worker) => worker.specialtyId === COMBINE_OPERATOR_SPECIALTY_ID));
}
