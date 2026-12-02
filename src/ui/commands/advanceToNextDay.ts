import type { Command, WorldState } from '../../core/types';

type StateReader = () => WorldState;
type CommandDispatcher = (command: Command) => boolean;

export function advanceToNextDay(getState: StateReader, dispatch: CommandDispatcher): boolean {
  const wasPaused = getState().isPaused;

  const dispatchPause = (isPaused: boolean): boolean => {
    const state = getState();
    return dispatch({
      commandKey: `next-day-${isPaused ? 'pause' : 'resume'}-${state.gameMinute}-${state.processedCommandKeys.length}`,
      commandType: 'TOGGLE_PAUSE',
      payload: { isPaused },
      issuedAtGameMinute: state.gameMinute,
    });
  };

  if (wasPaused && !dispatchPause(false)) return false;

  const state = getState();
  const minutesUntilMidnight = 24 * 60 - (state.gameMinute % (24 * 60));
  const advanced = dispatch({
    commandKey: `next-day-advance-${state.gameMinute}-${state.processedCommandKeys.length}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes: minutesUntilMidnight },
    issuedAtGameMinute: state.gameMinute,
  });

  if (wasPaused && !getState().isPaused) dispatchPause(true);
  return advanced;
}
