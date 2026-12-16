import { describe, expect, it } from 'vitest';
import { selectSeasonPhase } from './seasonPhase';

describe('фаза сезону', () => {
  it.each([
    ['2026-02-28', 'Зима'],
    ['2026-03-01', 'Посів'],
    ['2026-05-31', 'Посів'],
    ['2026-06-01', 'Догляд'],
    ['2026-07-14', 'Догляд'],
    ['2026-07-15', 'Жнива'],
    ['2026-10-31', 'Жнива'],
    ['2026-11-01', 'Зима'],
    ['2028-02-29', 'Зима'],
  ] as const)('визначає %s як %s', (date, phase) => {
    expect(selectSeasonPhase(date)).toBe(phase);
  });

  it('відхиляє некоректну дату', () => {
    expect(() => selectSeasonPhase('2026-02-29')).toThrow('INVALID_GAME_DATE');
  });
});
