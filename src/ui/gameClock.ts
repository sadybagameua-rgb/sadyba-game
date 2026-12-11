import { executeCommand } from '../core/engine';
import { advanceV40Time } from '../core/engineV40';
import type { WorldState, WorldStateV40 } from '../core/types';

export const GAME_MINUTES_PER_REAL_SECOND = 0.4;
const TICK_MINUTES = 15;
const MAX_OFFLINE_MINUTES = 14 * 24 * 60;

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

export function advanceElapsedTimeV40(
  state: WorldStateV40,
  now: number,
): { state: WorldStateV40; minutes: number; error: string | null } {
  if (state.isPaused) return { state, minutes: 0, error: null };
  if (state.lastRealTimestamp <= 0 || state.lastRealTimestamp > now) {
    return { state: { ...state, lastRealTimestamp: now }, minutes: 0, error: null };
  }
  const elapsedMinutes = gameMinutesForRealMilliseconds(now - state.lastRealTimestamp);
  const minutes = Math.floor(elapsedMinutes / TICK_MINUTES) * TICK_MINUTES;
  if (minutes === 0) return { state, minutes, error: null };

  const result = advanceV40Time(state, minutes);
  if (!result.ok) return { state, minutes: 0, error: result.code };

  const consumedMilliseconds = minutes / GAME_MINUTES_PER_REAL_SECOND * 1000;
  return {
    state: { ...result.state, lastRealTimestamp: state.lastRealTimestamp + consumedMilliseconds },
    minutes,
    error: null,
  };
}

export function advanceOfflineTime(
  state: WorldState,
  now: number,
): ReturnType<typeof advanceElapsedTime> & { summary: string | null } {
  if (state.isPaused || state.lastRealTimestamp <= 0 || now <= state.lastRealTimestamp) {
    return {
      state: { ...state, lastRealTimestamp: now },
      minutes: 0,
      error: null,
      summary: null,
    };
  }

  const maxElapsedMilliseconds = MAX_OFFLINE_MINUTES / GAME_MINUTES_PER_REAL_SECOND * 1000;
  const result = advanceElapsedTime({
    ...state,
    lastRealTimestamp: Math.max(state.lastRealTimestamp, now - maxElapsedMilliseconds),
  }, now);
  if (result.error) return { ...result, state, summary: null };
  if (result.minutes === 0) return { ...result, summary: null };

  const days = Math.floor(result.minutes / 1440);
  const hours = Math.floor(result.minutes % 1440 / 60);
  const minutes = result.minutes % 60;
  const duration = [
    days ? `${days} ${days === 1 ? 'доба' : days < 5 ? 'доби' : 'діб'}` : '',
    hours ? `${hours} год` : '',
    minutes ? `${minutes} хв` : '',
  ].filter(Boolean).join(' ');
  const events = result.state.eventLog.slice(state.eventLog.length);
  return {
    ...result,
    summary: `Поки вас не було: ${duration}.${events.length ? ` ${events.join(' ')}` : ''}`,
  };
}

export function advanceOfflineTimeV40(
  state: WorldStateV40,
  now: number,
): ReturnType<typeof advanceElapsedTimeV40> & { summary: string | null } {
  if (state.isPaused || state.lastRealTimestamp <= 0 || now <= state.lastRealTimestamp) {
    return {
      state: { ...state, lastRealTimestamp: now },
      minutes: 0,
      error: null,
      summary: null,
    };
  }

  const maxElapsedMilliseconds = MAX_OFFLINE_MINUTES / GAME_MINUTES_PER_REAL_SECOND * 1000;
  const result = advanceElapsedTimeV40({
    ...state,
    lastRealTimestamp: Math.max(state.lastRealTimestamp, now - maxElapsedMilliseconds),
  }, now);
  if (result.error) return { ...result, state, summary: null };
  if (result.minutes === 0) return { ...result, summary: null };

  const days = Math.floor(result.minutes / 1440);
  const hours = Math.floor(result.minutes % 1440 / 60);
  const minutes = result.minutes % 60;
  const duration = [
    days ? `${days} ${days === 1 ? 'доба' : days < 5 ? 'доби' : 'діб'}` : '',
    hours ? `${hours} год` : '',
    minutes ? `${minutes} хв` : '',
  ].filter(Boolean).join(' ');
  const events = result.state.eventLog.slice(state.eventLog.length);
  return {
    ...result,
    summary: `Поки вас не було: ${duration}.${events.length ? ` ${events.join(' ')}` : ''}`,
  };
}
