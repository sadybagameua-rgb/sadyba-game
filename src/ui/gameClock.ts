import { executeCommand } from '../core/engine';
import type { WorldState } from '../core/types';

export const GAME_MINUTES_PER_REAL_SECOND = 0.4;
const TICK_MINUTES = 15;

export function gameMinutesForRealMilliseconds(milliseconds: number): number {
  return Math.max(0, milliseconds) / 1000 * GAME_MINUTES_PER_REAL_SECOND;
}

export function advanceElapsedTime(
  state: WorldState,
  now: number,
): { state: WorldState; minutes: number; error: string | null } {
  if (state.isPaused) return { state, minutes: 0, error: null };
  if (state.lastRealTimestamp <= 0 || state.lastRealTimestamp > now) {
    return { state: { ...state, lastRealTimestamp: now }, minutes: 0, error: null };
  }
  const elapsedMinutes = gameMinutesForRealMilliseconds(now - state.lastRealTimestamp);
  const minutes = Math.floor(elapsedMinutes / TICK_MINUTES) * TICK_MINUTES;
  if (minutes === 0) return { state, minutes, error: null };

  const result = executeCommand(state, {
    commandKey: `clock-${state.gameMinute}-${state.processedCommandKeys.length}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes },
    issuedAtGameMinute: state.gameMinute,
  });
  if (!result.ok) return { state, minutes: 0, error: result.code };

  const consumedMilliseconds = minutes / GAME_MINUTES_PER_REAL_SECOND * 1000;
  return {
    state: { ...result.state, lastRealTimestamp: state.lastRealTimestamp + consumedMilliseconds },
    minutes,
    error: null,
  };
}
