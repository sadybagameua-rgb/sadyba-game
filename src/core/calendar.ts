export function dateForGameMinute(gameMinute: number): string {
  return new Date(Date.UTC(2026, 2, 1) + gameMinute * 60_000).toISOString().slice(0, 10);
}
