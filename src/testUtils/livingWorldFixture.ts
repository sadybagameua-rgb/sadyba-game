import { executeCommand } from '../core/engine';
import { createMarketAt } from '../core/market';
import { raiseTargetUah } from '../core/mood';
import { createStaffedState } from './staffingFixture';

export function createMarketHistoryState(days: number) {
  const state = createStaffedState();
  state.market = createMarketAt(Math.floor(state.gameMinute / 1440), state.calendarDate);
  const result = executeCommand(state, { commandKey: 'fixture-market-history', commandType: 'ADVANCE_TIME',
    payload: { minutes: days * 1440 }, issuedAtGameMinute: state.gameMinute });
  if (!result.ok) throw new Error(`MARKET_FIXTURE_FAILED:${result.code}`);
  return result.state;
}

export function createMoodState() {
  const state = createStaffedState();
  const requester = state.workers.find((worker) => worker.specialtyId === 'S-02');
  const resigning = state.workers.find((worker) => worker.specialtyId === 'S-01');
  if (!requester || !resigning) throw new Error('MOOD_FIXTURE_WORKERS_MISSING');
  requester.moodPct = 52;
  requester.raise = { requestedSalaryUah: raiseTargetUah(requester), sinceMinute: state.gameMinute };
  resigning.moodPct = 35;
  resigning.notice = { reason: 'PAY', untilMinute: state.gameMinute + 14 * 1440 };
  state.isPaused = false;
  return state;
}
