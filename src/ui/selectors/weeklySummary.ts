import type { WorldStateV41 } from '../../core/types';
import { dateForGameMinute } from '../../core/calendar';
import { selectPeriodSummary } from './periodSummary';
import { selectFarmCalendar } from './farmCalendar';
import { formatGameDate } from '../format';

export function selectWeeklySummary(state: WorldStateV41, weekIndex: number) {
  if (!Number.isInteger(weekIndex) || weekIndex < 0 || weekIndex > Math.floor(state.gameMinute / (7 * 1440))) throw new Error('INVALID_WEEK_INDEX');
  const from = weekIndex * 7 * 1440;
  const to = Math.min((weekIndex + 1) * 7 * 1440, state.gameMinute + 1);
  const nextFrom = dateForGameMinute((Math.floor(state.gameMinute / (7 * 1440)) + 1) * 7 * 1440);
  const nextTo = dateForGameMinute((Math.floor(state.gameMinute / (7 * 1440)) + 2) * 7 * 1440);
  return { ...selectPeriodSummary(state, from, to, true), weekIndex,
    nextWeek: selectFarmCalendar(state, 14).filter((day) => day.date >= nextFrom && day.date < nextTo)
      .flatMap((day) => day.entries.map((entry) => `${formatGameDate(day.date, state.calendarDate)}: ${entry.title}`)) };
}

export function selectAutoReport(state: WorldStateV41, onMap: boolean, hasOpenSheet: boolean): 'weekly' | 'return' | null {
  if (!onMap || hasOpenSheet) return null;
  if (state.pendingReturnReport) return 'return';
  return state.adviser.enabled && state.weeklySummary.lastWeekIndex < Math.floor(state.gameMinute / (7 * 1440)) ? 'weekly' : null;
}
