import { describe, expect, it } from 'vitest';
import { createInitialState } from '../core/initialState';
import { createInitialStateV40 } from '../core/initialStateV40';
import { advanceDays } from './testClock';

describe('ігровий годинник тестів', () => {
  it('просуває симуляцію командами ADVANCE_TIME без кнопок у грі', () => {
    const state = advanceDays(createInitialState(), 1);
    expect(state.gameMinute).toBe(1440);
    expect(state.calendarDate).toBe('2026-03-02');
  });

  it('просуває канонічну симуляцію v40 через її ADVANCE_TIME межу', () => {
    const state = advanceDays(createInitialStateV40(), 1);
    expect(state.schemaVersion).toBe(40);
    expect(state.gameMinute).toBe(1440);
    expect(state.calendarDate).toBe('2026-03-02');
  });
});
