import { executeCommand } from '../core/engine';
import { advanceV40Time } from '../core/engineV40';
import { executeV41TimeCommand } from '../core/engineV41';
import type { WorldState, WorldStateV40, WorldStateV41 } from '../core/types';

export const GAME_MINUTES_PER_REAL_SECOND = 0.4;
const TICK_MINUTES = 15;
const MAX_OFFLINE_MINUTES = 14 * 24 * 60;

type ClockState = Pick<WorldState, 'isPaused' | 'lastRealTimestamp' | 'gameMinute' | 'processedCommandKeys' | 'eventLog'>;
type ClockResult<T> = { state: T; minutes: number; error: string | null };

export function gameMinutesForRealMilliseconds(milliseconds: number): number {
  return Math.max(0, milliseconds) / 1000 * GAME_MINUTES_PER_REAL_SECOND;
}

function advanceElapsedState<T extends ClockState>(
  state: T, now: number, advance: (state: T, minutes: number) => { ok: boolean; code: string; state: T },
): ClockResult<T> {
  if (state.isPaused) return { state, minutes: 0, error: null };
  if (state.lastRealTimestamp <= 0 || state.lastRealTimestamp > now) {
    return { state: { ...state, lastRealTimestamp: now }, minutes: 0, error: null };
  }
  const elapsedMinutes = gameMinutesForRealMilliseconds(now - state.lastRealTimestamp);
  const minutes = Math.floor(elapsedMinutes / TICK_MINUTES) * TICK_MINUTES;
  if (minutes === 0) return { state, minutes, error: null };
  const result = advance(state, minutes);
  if (!result.ok) return { state, minutes: 0, error: result.code };
  const consumedMilliseconds = minutes / GAME_MINUTES_PER_REAL_SECOND * 1000;
  return {
    state: { ...result.state, lastRealTimestamp: state.lastRealTimestamp + consumedMilliseconds },
    minutes, error: null,
  };
}

export function advanceElapsedTime(state: WorldState, now: number): ClockResult<WorldState> {
  return advanceElapsedState(state, now, (current, minutes) => executeCommand(current, {
    commandKey: `clock-${current.gameMinute}-${current.processedCommandKeys.length}`,
    commandType: 'ADVANCE_TIME', payload: { minutes }, issuedAtGameMinute: current.gameMinute,
  }));
}

export function advanceElapsedTimeV40(state: WorldStateV40, now: number): ClockResult<WorldStateV40> {
  return advanceElapsedState(state, now, advanceV40Time);
}

export function advanceElapsedTimeV41(state: WorldStateV41, now: number): ClockResult<WorldStateV41> {
  return advanceElapsedState(state, now, (current, minutes) => executeV41TimeCommand(current, {
    commandKey: `clock-v41-${current.gameMinute}-${current.processedCommandKeys.length}`,
    commandType: 'ADVANCE_TIME', payload: { minutes }, issuedAtGameMinute: current.gameMinute,
  }));
}

function advanceOfflineState<T extends ClockState>(
  state: T, now: number, advance: (state: T, now: number) => ClockResult<T>,
): ClockResult<T> & { summary: string | null } {
  if (state.isPaused || state.lastRealTimestamp <= 0 || now <= state.lastRealTimestamp) {
    return { state: { ...state, lastRealTimestamp: now }, minutes: 0, error: null, summary: null };
  }
  const maxElapsedMilliseconds = MAX_OFFLINE_MINUTES / GAME_MINUTES_PER_REAL_SECOND * 1000;
  const result = advance({
    ...state, lastRealTimestamp: Math.max(state.lastRealTimestamp, now - maxElapsedMilliseconds),
  }, now);
  if (result.error) return { ...result, state, summary: null };
  if (result.minutes === 0) return { ...result, summary: null };
  const days = Math.floor(result.minutes / 1440);
  const hours = Math.floor(result.minutes % 1440 / 60);
  const minutes = result.minutes % 60;
  const duration = [
    days ? `${days} ${days === 1 ? 'доба' : days < 5 ? 'доби' : 'діб'}` : '',
    hours ? `${hours} год` : '', minutes ? `${minutes} хв` : '',
  ].filter(Boolean).join(' ');
  const events = result.state.eventLog.slice(state.eventLog.length);
  return { ...result, summary: `Поки вас не було: ${duration}.${events.length ? ` ${events.join(' ')}` : ''}` };
}

export function advanceOfflineTime(state: WorldState, now: number): ClockResult<WorldState> & { summary: string | null } {
  return advanceOfflineState(state, now, advanceElapsedTime);
}

export function advanceOfflineTimeV40(state: WorldStateV40, now: number): ClockResult<WorldStateV40> & { summary: string | null } {
  return advanceOfflineState(state, now, advanceElapsedTimeV40);
}

export function advanceOfflineTimeV41(state: WorldStateV41, now: number): ClockResult<WorldStateV41> & { summary: string | null } {
  return advanceOfflineState(state, now, advanceElapsedTimeV41);
}
