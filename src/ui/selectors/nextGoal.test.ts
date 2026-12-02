import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { assumptions } from '../../core/config';
import { selectNextGoal } from './nextGoal';

describe('селектор наступної цілі', () => {
  it('зберігає послідовність навчального сезону та типи команд', () => {
    const state = createInitialState();
    expect(selectNextGoal(state).command?.commandType).toBe('RENT_FIELD');

    state.field.leased = true;
    expect(selectNextGoal(state).command?.commandType).toBe('ANALYZE_SOIL');

    state.field.soilAnalyzed = true;
    expect(selectNextGoal(state).command?.commandType).toBe('SOW_CROP');

    state.field.cropId = 'C-03';
    state.field.stage = 'GROWING';
    expect(selectNextGoal(state).title).toContain('Вирощуйте');

    state.field.stage = 'READY';
    expect(selectNextGoal(state).command?.commandType).toBe('HARVEST_FIELD');

    state.activeTask = {
      taskId: 'harvest', kind: 'HARVEST', targetFieldId: 'FIELD-01',
      durationMinutes: 60, remainingMinutes: 30,
    };
    state.field.stage = 'HARVESTING';
    expect(selectNextGoal(state).action).toBe('Збирання триває');
  });

  it('вимикає ціль оренди, коли каси не вистачає', () => {
    const state = createInitialState();
    state.balance.UAH = assumptions.initialFieldAreaHa * assumptions.leaseCostPerHaPerSeasonUah - 1;
    expect(selectNextGoal(state).disabled).toBe(true);
  });

  it('використовує обрану культуру у цілі посіву', () => {
    const state = createInitialState();
    state.field.leased = true;
    state.field.soilAnalyzed = true;
    expect(selectNextGoal(state, 'C-08').command).toMatchObject({
      commandType: 'SOW_CROP',
      payload: { cropId: 'C-08' },
    });
  });
});
