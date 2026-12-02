import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { selectFarmStatistics } from './farmStatistics';

describe('селектор статистики господарства', () => {
  it('читає площу, тварин і касу зі стану, а невідомі дані залишає порожніми', () => {
    const state = createInitialState();
    state.field.leased = true;
    state.field.areaHa = 12.5;
    state.animals = [
      { batchId: 'HERD-1', animalId: 'A-07', heads: 10, healthPct: 100, ageDays: 140 },
      { batchId: 'HERD-2', animalId: 'A-07', heads: 7, healthPct: 90, ageDays: 140 },
    ];

    expect(selectFarmStatistics(state)).toEqual({
      landBankHa: 12.5,
      animalHeads: 17,
      cashUah: state.balance.UAH,
      profitLast30DaysUah: 0,
      population: null,
      satisfactionPct: null,
      experience: null,
    });
  });

  it('рахує чистий UAH-прибуток лише в межах останніх 30 ігрових діб', () => {
    const state = createInitialState();
    const cutoff = state.gameMinute - 30 * 24 * 60;
    state.ledger = [
      { key: 'old', minute: cutoff - 1, kind: 'INCOME', currency: 'UAH', amount: 900, description: 'Позa періодом' },
      { key: 'boundary', minute: cutoff, kind: 'INCOME', currency: 'UAH', amount: 250, description: 'На межі періоду' },
      { key: 'expense', minute: state.gameMinute - 1, kind: 'EXPENSE', currency: 'UAH', amount: 75, description: 'Витрата' },
      { key: 'foreign', minute: state.gameMinute, kind: 'INCOME', currency: 'EUR', amount: 500, description: 'Не UAH' },
      { key: 'future', minute: state.gameMinute + 1, kind: 'INCOME', currency: 'UAH', amount: 1000, description: 'Майбутній запис' },
    ];

    expect(selectFarmStatistics(state).profitLast30DaysUah).toBe(175);
  });
});
