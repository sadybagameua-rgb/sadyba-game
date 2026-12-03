import { describe, expect, it } from 'vitest';
import { createInitialState } from '../core/initialState';
import { executeCommand } from '../core/engine';
import { deserializeSave, serializeSave } from '../core/save';
import { advanceElapsedTime, advanceOfflineTime, gameMinutesForRealMilliseconds } from './gameClock';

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

  describe('офлайн-прогрес', () => {
    it('за 2 реальні години просуває 2 доби з реальними добовими подіями', () => {
      const state = { ...createInitialState(), lastRealTimestamp: 1_000 };
      const now = 1_000 + 2 * 3_600_000;
      const result = advanceOfflineTime(state, now);
      expect(result.error).toBeNull();
      expect(result.minutes).toBe(2 * 1440);
      expect(result.state.lastRealTimestamp).toBe(now);
      expect(result.state).toEqual(advanceElapsedTime(state, now).state);
      const events = result.state.eventLog.slice(state.eventLog.length);
      expect(events.filter((event) => event.includes('— Добове оновлення:'))).toHaveLength(2);
      expect(result.summary).toBe(`Поки вас не було: 2 доби. ${events.join(' ')}`);
      expect(advanceOfflineTime(result.state, now).summary).toBeNull();
    });

    it.each([
      { isPaused: true, lastRealTimestamp: 1_000, now: 7_201_000 },
      { isPaused: false, lastRealTimestamp: 0, now: 7_201_000 },
      { isPaused: false, lastRealTimestamp: 2_000, now: 1_000 },
      { isPaused: false, lastRealTimestamp: 1_000, now: 1_000 },
    ])('не просуває час і не показує підсумок для %j', ({ now, ...clock }) => {
      const state = { ...createInitialState(), ...clock };
      const result = advanceOfflineTime(state, now);
      expect(result.minutes).toBe(0);
      expect(result.summary).toBeNull();
      expect(result.state.gameMinute).toBe(state.gameMinute);
      expect(result.state.eventLog).toEqual(state.eventLog);
      expect(result.state.isPaused).toBe(state.isPaused);
      expect(result.state.lastRealTimestamp).toBe(now);
    });

    it('обмежує 15 реальних годин 14 ігровими добами й відкидає зайвий час', () => {
      const state = { ...createInitialState(), lastRealTimestamp: 1_000 };
      const now = 1_000 + 15 * 3_600_000;
      const result = advanceOfflineTime(state, now);
      expect(result.minutes).toBe(20_160);
      expect(result.state.lastRealTimestamp).toBe(now);
      expect(result.state.eventLog.filter((event) => event.includes('— Добове оновлення:'))).toHaveLength(14);
      expect(result.summary).toContain('Поки вас не було: 14 діб.');
      expect(advanceOfflineTime(result.state, now).minutes).toBe(0);
      expect(advanceElapsedTime(result.state, now + 37_500).minutes).toBe(15);
    });

    it('після збереження й reload ігнорує timeScale = 24 та зберігає залишок', async () => {
      const saved = { ...createInitialState(), lastRealTimestamp: 1_000, timeScale: 24 as const };
      const loaded = await deserializeSave(await serializeSave(saved));
      const first = advanceOfflineTime(loaded, 61_000);
      expect(first.minutes).toBe(15);
      expect(first.state.timeScale).toBe(24);
      expect(first.state.lastRealTimestamp).toBe(38_500);
      expect(first.summary).toBe('Поки вас не було: 15 хв.');

      const reloaded = await deserializeSave(await serializeSave(first.state));
      const second = advanceOfflineTime(reloaded, 76_000);
      expect(second.minutes).toBe(15);
      expect(second.state.gameMinute - saved.gameMinute).toBe(30);
      expect(second.state.lastRealTimestamp).toBe(76_000);
    });

    it('не губить залишок при reload, навіть якщо ще не минуло 15 ігрових хвилин', () => {
      const state = { ...createInitialState(), lastRealTimestamp: 1_000 };
      const first = advanceOfflineTime(state, 21_000);
      expect(first.minutes).toBe(0);
      expect(first.summary).toBeNull();
      expect(first.state.lastRealTimestamp).toBe(1_000);
      expect(advanceOfflineTime(first.state, 38_500).minutes).toBe(15);
    });

    it('показує години й лише фактичні події без стартового запису журналу', () => {
      const state = { ...createInitialState(), lastRealTimestamp: 1_000 };
      const result = advanceOfflineTime(state, 1_000 + 127 * 60_000 + 30_000);
      expect(result.minutes).toBe(2 * 1440 + 3 * 60);
      expect(result.summary).toMatch(/^Поки вас не було: 2 доби 3 год\./);
      expect(result.summary).not.toContain(state.eventLog[0]);
    });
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
