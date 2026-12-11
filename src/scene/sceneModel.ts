import type { WorldState } from '../core/types';

export function selectSceneModel(state: WorldState) {
  return { field: state.field, weather: state.weather };
}

export function selectSceneActivity(state: WorldState) {
  return {
    stage: state.field.stage,
    taskId: state.activeTask?.taskId ?? null,
    taskRemaining: state.activeTask?.remainingMinutes ?? null,
  };
}
