import { describe, expect, it } from 'vitest';
import { formatFieldCount, formatGameDateTime, formatLiters, formatMoney, formatTons } from './format';

describe('форматери інтерфейсу', () => {
  it('форматує гроші, тонни й літри українською', () => {
    expect(formatMoney(12580)).toContain('12 580');
    expect(formatTons(1.25)).toBe('1,3 т');
    expect(formatLiters(12.25)).toBe('12,3 л');
  });

  it('форматує дату й час гри та переносить переповнені хвилини на наступний день', () => {
    expect(formatGameDateTime('2026-03-02', 1440)).toBe('3 березня 2026 р. · 00:00');
  });

  it('відмінює кількість полів', () => {
    expect([0, 1, 2, 4, 5, 11, 12, 14, 21, 22, 111].map(formatFieldCount))
      .toEqual(['0 полів', '1 поле', '2 поля', '4 поля', '5 полів', '11 полів', '12 полів',
        '14 полів', '21 поле', '22 поля', '111 полів']);
  });
});
