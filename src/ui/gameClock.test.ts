import { describe, expect, it } from 'vitest';
import { createInitialState } from '../core/initialState';
import { executeCommand } from '../core/engine';
import { advanceElapsedTime, gameMinutesForRealMilliseconds } from './gameClock';

describe('фіксований ігровий час', () => {
  it('перетворює 60 реальних секунд на 24 ігрові хвилини та зберігає залишок до наступного кроку', () => {
    expect(gameMinutesForRealMilliseconds(60_000)).toBe(24);
    const state = { ...createInitialState(), lastRealTimestamp: 1_000, timeScale: 24 as const };
    const first = advanceElapsedTime(state, 61_000);
    expect(first.minutes).toBe(15);
    expect(first.state.lastRealTimestamp).toBe(38_500);
    const second = advanceElapsedTime(first.state, 76_000);
    expect(second.minutes).toBe(15);
    expect(second.state.gameMinute - state.gameMinute).toBe(30);
  });

  it('не просуває час, поки гра на паузі', () => {
    const state = { ...createInitialState(), lastRealTimestamp: 1_000, isPaused: true };
    expect(advanceElapsedTime(state, 1_000_000)).toEqual({
      state, minutes: 0, error: null,
    });
  });

  it('за реальну годину просуває одну ігрову добу і виконує добову подію один раз', () => {
    const state = { ...createInitialState(), lastRealTimestamp: 1_000 };
    const now = 1_000 + 60 * 60 * 1000;
    const result = advanceElapsedTime(state, now);
    expect(result.minutes).toBe(24 * 60);
    expect(result.state.lastRealTimestamp).toBe(now);
    expect(advanceElapsedTime(result.state, now).minutes).toBe(0);
    expect(result.state.eventLog.filter((event) => event.includes('— Добове оновлення:'))).toHaveLength(1);
  });

  it('не пропускає завершення задачі після затримки таймера', () => {
    let state = { ...createInitialState(), lastRealTimestamp: 1_000 };
    const rented = executeCommand(state, {
      commandKey: 'rent-test', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute,
    });
    if (!rented.ok) throw new Error(rented.code);
    state = rented.state;
    const started = executeCommand(state, {
      commandKey: 'soil-test', commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute,
    });
    if (!started.ok) throw new Error(started.code);
    state = started.state;
    const now = state.lastRealTimestamp + 3_600_000;
    const result = advanceElapsedTime(state, now);
    expect(result.state.field.soilAnalyzed).toBe(true);
    expect(result.state.eventLog.filter((event) => event.includes('Завдання завершено: SOIL_ANALYSIS'))).toHaveLength(1);
  });
});
