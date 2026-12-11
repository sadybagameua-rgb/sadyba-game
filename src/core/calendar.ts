import { assumptions } from './config';

export function dateForGameMinute(gameMinute: number): string {
  return new Date(Date.parse(`${assumptions.newGameStartDate}T00:00:00Z`) + gameMinute * 60_000).toISOString().slice(0, 10);
}
