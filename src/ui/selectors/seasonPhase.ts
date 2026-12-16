export type SeasonPhase = 'Посів' | 'Догляд' | 'Жнива' | 'Зима';

export function selectSeasonPhase(calendarDate: string): SeasonPhase {
  const date = new Date(`${calendarDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(calendarDate) || !Number.isFinite(date.getTime())
    || date.toISOString().slice(0, 10) !== calendarDate) throw new RangeError('INVALID_GAME_DATE');

  const monthDay = calendarDate.slice(5);
  if (monthDay >= '03-01' && monthDay <= '05-31') return 'Посів';
  if (monthDay >= '06-01' && monthDay <= '07-14') return 'Догляд';
  if (monthDay >= '07-15' && monthDay <= '10-31') return 'Жнива';
  return 'Зима';
}
