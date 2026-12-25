import type { WorldState } from '../../core/types';

export function selectTodayProfit(state: Pick<WorldState, 'gameMinute' | 'ledger'>): number {
  const dayStart = Math.floor(state.gameMinute / 1440) * 1440;
  return state.ledger
    .filter((entry) => entry.currency === 'UAH' && entry.minute >= dayStart && entry.minute <= state.gameMinute)
    .reduce((profit, entry) => profit + (entry.kind === 'INCOME' ? entry.amount : -entry.amount), 0);
}
