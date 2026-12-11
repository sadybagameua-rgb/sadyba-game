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
});
