import { executeCommand } from '../core/engine';
import { advanceV40Time } from '../core/engineV40';
import type { WorldState, WorldStateV40 } from '../core/types';

export function advanceDays(initial: WorldState, days: number): WorldState;
export function advanceDays(initial: WorldStateV40, days: number): WorldStateV40;
export function advanceDays(initial: WorldState | WorldStateV40, days: number): WorldState | WorldStateV40 {
  if (!Number.isInteger(days) || days < 0) throw new Error('INVALID_TEST_DAYS');
  let state = structuredClone(initial);
  for (let day = 0; day < days; day += 1) {
    if (state.schemaVersion === 40) {
      const result = advanceV40Time(state, 1440);
      if (!result.ok) throw new Error(`TEST_CLOCK_ADVANCE_FAILED:${result.code}`);
      state = result.state;
      continue;
    }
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
