import { describe, expect, it } from 'vitest';
import type { LedgerEntry } from '../../core/types';
import { selectTodayProfit } from './todayProfit';

describe('прибуток за сьогодні', () => {
  it('враховує доходи й витрати в гривнях лише за поточну ігрову добу до поточного часу', () => {
    const entry = (minute: number, kind: LedgerEntry['kind'], amount: number, currency: LedgerEntry['currency'] = 'UAH'): LedgerEntry =>
      ({ key: `${minute}-${kind}-${currency}`, minute, kind, amount, currency, description: '' });
    expect(selectTodayProfit({
      gameMinute: 1440 + 60,
      ledger: [
        entry(1439, 'INCOME', 1000),
        entry(1440, 'INCOME', 200),
        entry(1500, 'EXPENSE', 50),
        entry(1501, 'INCOME', 999),
        entry(1450, 'INCOME', 300, 'EUR'),
      ],
    })).toBe(150);
  });
});
