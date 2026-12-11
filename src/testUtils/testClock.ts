import { executeCommand } from '../core/engine';
import type { WorldState } from '../core/types';

export function advanceDays(initial: WorldState, days: number): WorldState {
  if (!Number.isInteger(days) || days < 0) throw new Error('INVALID_TEST_DAYS');
  let state = structuredClone(initial);
  for (let day = 0; day < days; day += 1) {
    const result = executeCommand(state, {
      commandKey: `test-clock-${state.gameMinute}-${day}`,
      commandType: 'ADVANCE_TIME',
      payload: { minutes: 1440 },
      issuedAtGameMinute: state.gameMinute,
    });
    if (!result.ok) throw new Error(`TEST_CLOCK_ADVANCE_FAILED:${result.code}`);
    state = result.state;
  }
  return state;
}
