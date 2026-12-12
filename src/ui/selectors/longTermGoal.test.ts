import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { EQUIPMENT_GOAL_MODELS, goalFacts, isGoalSnoozed } from '../../core/goals';
import { selectLongTermGoal } from './longTermGoal';

describe('довгі цілі без нагород', () => {
  it('переходить за фактичним станом у визначеному порядку', () => {
    const state = createInitialStateV40();
    expect(selectLongTermGoal(state)?.id).toBe('goal:equipment');
    const sample = { unitId: 'goal-unit', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0,
      purchasedAtMinute: 0, modelId: 'M-03' as const };
    state.machines = EQUIPMENT_GOAL_MODELS.map((modelId, index) => ({ ...sample, modelId, unitId: `goal-${index}` }));
    expect(selectLongTermGoal(state)?.id).toBe('goal:region');
    const field = state.fields[0]!;
    state.fields = [{ ...field, tenure: 'OWNED' }, { ...field, fieldId: 'other', tenure: 'OWNED',
      oblastId: field.oblastId === 'UA-05' ? 'UA-07' : 'UA-05' }];
    expect(selectLongTermGoal(state)?.id).toBe('goal:animals');
    state.poultryHouseOwned = true;
    expect(selectLongTermGoal(state)?.id).toBe('goal:processing');
    state.processingPlantOwned = true;
    expect(selectLongTermGoal(state)).toBeNull();
    expect(goalFacts(state).every((goal) => goal.complete)).toBe(true);
  });

  it('відкладає рівно на сім діб, навіть посеред тижня', () => {
    const state = createInitialStateV40();
    state.gameMinute = 3 * 1440 + 53;
    state.adviser.seenTipIds.push(`goal-snooze:goal:equipment:${state.gameMinute / (7 * 1440)}`);
    expect(selectLongTermGoal(state)).toBeNull();
    state.gameMinute += 7 * 1440 - 1;
    expect(isGoalSnoozed(state, 'goal:equipment')).toBe(true);
    state.gameMinute++;
    expect(selectLongTermGoal(state)?.id).toBe('goal:equipment');
  });
});
