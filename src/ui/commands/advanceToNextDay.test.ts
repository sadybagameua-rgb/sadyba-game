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
});
