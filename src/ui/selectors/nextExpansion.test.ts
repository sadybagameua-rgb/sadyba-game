import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectNextExpansion } from './nextExpansion';
import { getCrop } from '../../data/catalog';
import { formatGameDate, formatMoney } from '../format';

describe('наступна ціль після циклу', () => {
  it.each(['C-03', 'C-08'] as const)('для першої культури %s пропонує інше вікно', (cropId) => {
    const state = createInitialStateV40();
    state.fields[0]!.cropId = cropId;
    const second = selectNextExpansion(state).find((item) => item.id === 'SECOND_FIELD');
    const expectedId = cropId === 'C-03' ? 'C-08' : 'C-03';
    expect(second?.cropId).toBe(expectedId);
    expect(second?.sowingDate).toBe(`2026-${getCrop(expectedId).sowingWindow.start}`);
    expect(second?.detail).toContain(formatGameDate(second!.sowingDate!));
  });

  it('закрите вікно другої культури переносить на наступний рік, не вигадуючи культуру', () => {
    const state = createInitialStateV40();
    state.fields[0]!.cropId = 'C-03';
    state.calendarDate = '2026-06-01';
    const second = selectNextExpansion(state).find((item) => item.id === 'SECOND_FIELD');
    expect(second?.cropId).toBe('C-08');
    expect(second?.sowingDate).toBe(`2027-${getCrop('C-08').sowingWindow.start}`);
    expect(second?.detail).toContain('вікно цього року минуло');
  });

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
    expect(noFunds.detail).toContain(formatMoney(noFunds.costUah));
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
