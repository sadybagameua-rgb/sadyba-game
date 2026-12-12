import type { WorldStateV40 } from './types';

export const EQUIPMENT_GOAL_MODELS = ['M-03', 'M-14', 'M-15', 'M-17', 'M-18'] as const;
type GoalState = Pick<WorldStateV40, 'machines' | 'fields' | 'poultryHouseOwned' | 'processingPlantOwned' | 'adviser' | 'gameMinute'>;

export function goalFacts(state: GoalState) {
  return [
    { id: 'equipment', title: 'власна техніка', complete: EQUIPMENT_GOAL_MODELS.every((id) => state.machines.some((unit) => unit.modelId === id)) },
    { id: 'region', title: 'друга область', complete: new Set(state.fields.filter((field) => field.tenure !== 'NONE').map((field) => field.oblastId)).size >= 2 },
    { id: 'animals', title: 'тварини', complete: state.poultryHouseOwned },
    { id: 'processing', title: 'переробка', complete: state.processingPlantOwned },
  ];
}

export function isGoalSnoozed(state: Pick<GoalState, 'adviser' | 'gameMinute'>, id: string): boolean {
  const prefix = `goal-snooze:${id}:`;
  return state.adviser.seenTipIds.some((key) => {
    if (!key.startsWith(prefix)) return false;
    const weekIndex = Number(key.slice(prefix.length));
    return Number.isFinite(weekIndex) && state.gameMinute < Math.round(weekIndex * 7 * 1440) + 7 * 1440;
  });
}
