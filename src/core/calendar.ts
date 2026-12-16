import { assumptions } from './config';

export function dateForGameMinute(gameMinute: number): string {
  return new Date(Date.parse(`${assumptions.newGameStartDate}T00:00:00Z`) + gameMinute * 60_000).toISOString().slice(0, 10);
}

export function shortDateForGameMinute(gameMinute: number): string {
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${dateForGameMinute(gameMinute)}T00:00:00Z`));
}
