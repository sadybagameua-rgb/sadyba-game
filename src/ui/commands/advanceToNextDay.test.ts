import { describe, expect, it } from 'vitest';
import { executeCommand } from '../../core/engine';
import { createInitialState } from '../../core/initialState';
import type { Command, WorldState } from '../../core/types';
import { advanceToNextDay } from './advanceToNextDay';

describe('перехід до наступного дня', () => {
  it('завершує добу, виконує добову подію один раз і лишає гру на паузі', () => {
    let state: WorldState = createInitialState();
    state.isPaused = true;
    state.poultryHouseOwned = true;
    state.animals.push({
      batchId: 'NEXT-DAY-HENS',
      animalId: 'A-07',
      heads: 50,
      healthPct: 100,
      ageDays: 140,
    });
    state.feedStockKg = 1000;
    state.waterStockCubicMeters = 10;

    const dispatched: Command[] = [];
    const succeeded = advanceToNextDay(
      () => state,
      (command) => {
        dispatched.push(command);
        const result = executeCommand(state, command);
        if (result.ok) state = result.state;
        return result.ok;
      },
    );

    expect(succeeded).toBe(true);
    expect(state.gameMinute).toBe(1440);
    expect(state.calendarDate).toBe('2026-03-02');
    expect(state.isPaused).toBe(true);
    expect(state.feedStockKg).toBe(994);
    expect(state.waterStockCubicMeters).toBe(9.9875);
    expect(state.eggBatches).toHaveLength(1);
    expect(state.eventLog.filter((event) => event.includes('— Добове оновлення:'))).toHaveLength(1);
    expect(dispatched.map((command) => command.commandType)).toEqual([
      'TOGGLE_PAUSE',
      'ADVANCE_TIME',
      'TOGGLE_PAUSE',
    ]);
  });

  it('просуває непоставлену на паузу гру без перемикання паузи', () => {
    let state: WorldState = createInitialState();
    const commands: Command[] = [];
    expect(advanceToNextDay(() => state, (command) => {
      commands.push(command);
      const result = executeCommand(state, command);
      if (result.ok) state = result.state;
      return result.ok;
    })).toBe(true);
    expect(state.calendarDate).toBe('2026-03-02');
    expect(state.gameMinute).toBe(1440);
    expect(state.isPaused).toBe(false);
    expect(commands.map((command) => command.commandType)).toEqual(['ADVANCE_TIME']);
  });

  it('о 00:00 переходить на наступну добу, а не залишається на місці', () => {
    let state: WorldState = createInitialState();
    const first = executeCommand(state, {
      commandKey: 'to-midnight',
      commandType: 'ADVANCE_TIME',
      payload: { minutes: 1440 - state.gameMinute },
      issuedAtGameMinute: state.gameMinute,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.code);
    state = first.state;
    const start = state.gameMinute;
    expect(advanceToNextDay(() => state, (command) => {
      const result = executeCommand(state, command);
      if (result.ok) state = result.state;
      return result.ok;
    })).toBe(true);
    expect(state.gameMinute - start).toBe(1440);
    expect(state.calendarDate).toBe('2026-03-03');
    expect(state.eventLog.filter((event) => event.includes('— Добове оновлення:'))).toHaveLength(2);
  });
});
