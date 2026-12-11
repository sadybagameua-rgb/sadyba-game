import type { FieldTaskV40, WorldStateV40 } from '../core/types';

export function selectSceneModel(state: WorldStateV40) {
  const field = state.fields[0];
  if (!field) throw new Error('V40_HOME_FIELD_MISSING');
  const task = state.activeTasks.find((candidate): candidate is FieldTaskV40 =>
    'targetFieldId' in candidate && candidate.targetFieldId === field.fieldId);
  const harvestProgressPct = task?.kind === 'HARVEST' && task.durationMinutes > 0
    ? Math.max(0, Math.min(100, ((task.durationMinutes - task.remainingMinutes) / task.durationMinutes) * 100))
    : null;
  return {
    field, weather: state.weather,
    task: task ? { taskId: task.taskId, kind: task.kind } : null,
    harvestProgressPct,
  };
}

export function selectSceneActivity(state: WorldStateV40) {
  const model = selectSceneModel(state);
  const task = state.activeTasks.find((candidate) =>
    'targetFieldId' in candidate && candidate.targetFieldId === model.field.fieldId);
  return {
    stage: model.field.stage,
    taskId: task?.taskId ?? null,
    taskRemaining: task?.remainingMinutes ?? null,
    harvestProgressPct: model.harvestProgressPct,
  };
}
