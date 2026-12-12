import { describe, expect, it } from 'vitest';
import {
  formatCompactLiters, formatCompactMoney, formatCompactTons, formatFieldCount, formatGameDate,
  formatGameDateTime, formatHudDate, formatLiters, formatMoney, formatTons,
  formatDuration, formatHa, formatPercent, formatPricePerTon,
} from './format';

describe('форматери інтерфейсу', () => {
  it('однаково показує відсотки, площу, тривалість і ціну за тонну', () => {
    expect(formatPercent(12)).toBe('12 %');
    expect(formatHa(12.5)).toBe('12,5 га');
    expect(formatDuration(200)).toBe('3 год 20 хв');
    expect(formatDuration(59.1)).toBe('1 год');
    expect(formatDuration(0)).toBe('0 хв');
    expect(formatPricePerTon(7050)).toBe('7 050 ₴/т');
    expect(() => formatDuration(-1)).toThrow('INVALID_DURATION');
  });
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

  it('компактно форматує гроші, пальне й зерно', () => {
    expect(formatCompactMoney(0)).toBe('0 ₴');
    expect(formatCompactMoney(9870)).toBe('9 870 ₴');
    expect(formatCompactMoney(875400)).toBe('875,4 тис. ₴');
    expect(formatCompactMoney(1037700)).toBe('1,04 млн ₴');
    expect(formatCompactMoney(12500000)).toBe('12,5 млн ₴');
    expect(formatCompactMoney(-12500)).toBe('−12,5 тис. ₴');
    expect(formatCompactLiters(0)).toBe('0 л');
    expect(formatCompactLiters(1950.4)).toBe('1 950 л');
    expect(formatCompactLiters(12300)).toBe('12,3 тис. л');
    expect(formatCompactTons(0)).toBe('0 т');
    expect(formatCompactTons(3.456)).toBe('3,5 т');
    expect(formatCompactTons(1234)).toBe('1 234 т');
  });

  it('форматує короткі дати всіма місяцями й нормалізує час доби', () => {
    const months = ['січ.', 'лют.', 'берез.', 'квіт.', 'трав.', 'черв.', 'лип.', 'серп.', 'верес.', 'жовт.', 'листоп.', 'груд.'];
    expect(months.map((_, index) => formatHudDate(`2026-${String(index + 1).padStart(2, '0')}-18`, 0).split(' · ')[0]))
      .toEqual(months.map((month) => `18 ${month}`));
    expect(formatHudDate('2026-04-18', 0)).toBe('18 квіт. · 00:00');
    expect(formatHudDate('2026-04-18', 1439)).toBe('18 квіт. · 23:59');
    expect(formatGameDate('2026-04-01')).toBe('1 квітня 2026 р.');
  });
});
