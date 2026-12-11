import { describe, expect, it } from 'vitest';
import { assumptions } from './config';
import { dateForGameMinute } from './calendar';
import { createInitialState } from './initialState';
import { weatherForDate } from './weather';

describe('весняний початок нової гри', () => {
  it('починає відлік і погодну модель однаково в усіх стартових областях', () => {
    expect(dateForGameMinute(0)).toBe('2026-03-01');
    for (const seed of [0, 1, 42, 12345, 20260301]) for (const oblast of ['UA-32', 'UA-51', 'UA-21'] as const) {
      const state = createInitialState(seed, oblast);
      expect(state.calendarDate).toBe(assumptions.newGameStartDate);
      expect(['03', '04', '05']).toContain(state.calendarDate.slice(5, 7));
      expect(state.gameMinute).toBe(0);
      expect(state.scheduledEvents[0]).toMatchObject({ kind: 'DAILY_WORLD_UPDATE', dueGameMinute: 1440 });
      expect(state.weatherDay).toEqual(weatherForDate(seed, oblast, state.calendarDate));
      expect(state.market.dayIndex).toBe(0);
    }
  });
});
