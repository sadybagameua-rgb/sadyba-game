import { describe, expect, it } from 'vitest';
import { createInitialState } from '../core/initialState';
import { executeCommand } from '../core/engine';
import { deserializeSave, serializeSave } from '../core/save';
import { createInitialStateV40 } from '../core/initialStateV40';
import { migrateToV41 } from '../core/saveV41Migration';
import { advanceElapsedTime, advanceOfflineTime, advanceOfflineTimeV41, advanceOfflineTimeV41Batched, gameMinutesForRealMilliseconds } from './gameClock';

describe('фіксований ігровий час', () => {
  it('перетворює 60 реальних секунд на 24 ігрові хвилини та зберігає залишок до наступного кроку', () => {
    expect(gameMinutesForRealMilliseconds(60_000)).toBe(24);
    const state = { ...createInitialState(), lastRealTimestamp: 1_000 };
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
      { lastRealTimestamp: 0, now: 7_201_000 },
      { lastRealTimestamp: 2_000, now: 1_000 },
      { lastRealTimestamp: 1_000, now: 1_000 },
    ])('не просуває час і не показує підсумок для %j', ({ now, ...clock }) => {
      const state = { ...createInitialState(), ...clock };
      const result = advanceOfflineTime(state, now);
      expect(result.minutes).toBe(0);
      expect(result.summary).toBeNull();
      expect(result.state.gameMinute).toBe(state.gameMinute);
      expect(result.state.eventLog).toEqual(state.eventLog);
      expect(result.state.lastRealTimestamp).toBe(now);
    });

    it('враховує всі 15 ігрових діб', () => {
      const state = { ...createInitialState(), lastRealTimestamp: 1_000 };
      const now = 1_000 + 15 * 3_600_000;
      const result = advanceOfflineTime(state, now);
      expect(result.minutes).toBe(15 * 1440);
      expect(result.state.lastRealTimestamp).toBe(now);
      expect(result.state.eventLog.filter((event) => event.includes('— Добове оновлення:'))).toHaveLength(15);
      expect(result.summary).toContain('Поки вас не було: 15 діб.');
      expect(advanceOfflineTime(result.state, now).minutes).toBe(0);
      expect(advanceElapsedTime(result.state, now + 37_500).minutes).toBe(15);
    });

    it('після збереження й reload зберігає залишок', async () => {
      const saved = { ...createInitialState(), lastRealTimestamp: 1_000 };
      const loaded = await deserializeSave(await serializeSave(saved));
      const first = advanceOfflineTime(loaded, 61_000);
      expect(first.minutes).toBe(15);
      expect(first.state).not.toHaveProperty('timeScale');
      expect(first.state.lastRealTimestamp).toBe(38_500);
      expect(first.summary).toBe('Поки вас не було: 15 хв.');

      const reloaded = await deserializeSave(await serializeSave(first.state));
      const second = advanceOfflineTime(reloaded, 76_000);
      expect(second.minutes).toBe(15);
      expect(second.state.gameMinute - saved.gameMinute).toBe(30);
      expect(second.state.lastRealTimestamp).toBe(76_000);
    });

    it('асинхронно рахує весь період, звітує про прогрес і не змінює початковий стан', async () => {
      const state = { ...migrateToV41(createInitialStateV40()), lastRealTimestamp: 1_000 };
      const now = 1_000 + 21 * 3_600_000 + 20_000;
      const progress: Array<[number, number]> = [];
      const result = await advanceOfflineTimeV41Batched(state, now, (completed, total) => progress.push([completed, total]));
      expect(result.error).toBeNull();
      expect(result.minutes).toBe(21 * 1440);
      expect(result.state.gameMinute).toBe(state.gameMinute + 21 * 1440);
      expect(state.gameMinute).toBe(0);
      expect(progress[0]).toEqual([0, 21 * 1440]);
      expect(progress.at(-1)).toEqual([21 * 1440, 21 * 1440]);
      expect(result.state.lastRealTimestamp).toBe(now - 20_000);
      const single = advanceOfflineTimeV41(state, now);
      expect(result.state.fields).toEqual(single.state.fields);
      expect(result.state.riskEvents).toEqual(single.state.riskEvents);
      expect(result.state.ledger).toEqual(single.state.ledger);
      expect((await advanceOfflineTimeV41Batched(result.state, now, () => undefined)).minutes).toBe(0);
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

  it('просуває час без паузи', () => {
    const state = { ...createInitialState(), lastRealTimestamp: 1_000 };
    const result = advanceElapsedTime(state, 1_000_000);
    expect(result.minutes).toBeGreaterThan(0);
    expect(result.state.gameMinute).toBe(state.gameMinute + result.minutes);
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
