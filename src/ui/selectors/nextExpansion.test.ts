import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectNextExpansion } from './nextExpansion';

describe('наступна ціль після циклу', () => {
  it('пропонує повторний цикл і власну техніку', () => {
    const state = createInitialStateV40();
    const options = selectNextExpansion(state);
    expect(options.some((item) => item.id === 'REPEAT_CYCLE')).toBe(true);
    expect(options.some((item) => item.id === 'OWN_EQUIPMENT')).toBe(true);
  });

  it('обирає найдешевшу прибуткову ділянку й вимикає оренду без коштів', () => {
    const state = createInitialStateV40();
    const options = selectNextExpansion(state);
    const secondField = options.find((item) => item.id === 'SECOND_FIELD');

    expect(secondField).toBeDefined();
    expect(secondField?.enabled).toBe(true);
    state.balance.UAH = 0;
    const noFunds = selectNextExpansion(state).find((item) => item.id === 'SECOND_FIELD');
    expect(noFunds?.enabled).toBe(false);
    if (!noFunds) throw new Error('SECOND_FIELD_OPTION_MISSING');
    expect(noFunds.detail).toContain(noFunds.costUah.toLocaleString('uk-UA'));
  });

  it('показує наступне вікно сівби й завершення оренди українською', () => {
    const state = createInitialStateV40();
    state.calendarDate = '2026-06-01';
    const field = state.fields[0]!;
    field.tenure = 'OWNED';
    let repeat = selectNextExpansion(state).find((item) => item.id === 'REPEAT_CYCLE')!;
    expect(repeat.detail).toContain('15 квітня 2027');
    expect(repeat.detail).not.toContain('2027-04-15');

    field.tenure = 'LEASED';
    field.leaseUntilMinute = state.gameMinute + 1440;
    repeat = selectNextExpansion(state).find((item) => item.id === 'REPEAT_CYCLE')!;
    expect(repeat.detail).toContain('15 квітня 2027');
    expect(repeat.detail).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});
