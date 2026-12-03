import { describe, expect, it } from 'vitest';
import { formatGameDateTime, formatLiters, formatMoney, formatTons } from './format';

describe('форматери інтерфейсу', () => {
  it('форматує гроші, тонни й літри українською', () => {
    expect(formatMoney(12580)).toContain('12 580');
    expect(formatTons(1.25)).toBe('1,3 т');
    expect(formatLiters(12.25)).toBe('12,3 л');
  });

  it('форматує дату й час гри та переносить переповнені хвилини на наступний день', () => {
    expect(formatGameDateTime('2026-03-02', 1440)).toBe('3 березня 2026 р. · 00:00');
  });
});
