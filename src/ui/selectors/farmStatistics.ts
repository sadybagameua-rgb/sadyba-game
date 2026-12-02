import type { WorldState } from '../../core/types';

export interface FarmStatistics {
  landBankHa: number;
  animalHeads: number;
  cashUah: number;
  profitLast30DaysUah: number;
  population: null;
  satisfactionPct: null;
  experience: null;
}

const GAME_DAY_MINUTES = 24 * 60;
const PROFIT_WINDOW_DAYS = 30;

export function selectFarmStatistics(state: WorldState): FarmStatistics {
  const periodStart = state.gameMinute - PROFIT_WINDOW_DAYS * GAME_DAY_MINUTES;
  const profitLast30DaysUah = state.ledger
    .filter((entry) => entry.currency === 'UAH'
      && entry.minute >= periodStart
      && entry.minute <= state.gameMinute)
    .reduce((profit, entry) => profit + (entry.kind === 'INCOME' ? entry.amount : -entry.amount), 0);

  return {
    landBankHa: state.field.leased ? state.field.areaHa : 0,
    animalHeads: state.animals.reduce((heads, animal) => heads + animal.heads, 0),
    cashUah: state.balance.UAH,
    profitLast30DaysUah,
    population: null,
    satisfactionPct: null,
    experience: null,
  };
}
