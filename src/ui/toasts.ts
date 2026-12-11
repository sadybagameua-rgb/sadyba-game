import type { NewsTickerItem } from './selectors/newsTicker';

export type ToastKind = 'info' | 'success' | 'warning' | 'error';

export interface ToastEntry {
  id: string;
  kind: ToastKind;
  text: string;
  createdAt: number;
  autoDismissMs: number;
  action?: { label: string; attr: string };
}

function eventMinute(event: NewsTickerItem): number | null {
  if (!event.date || !event.time) return null;
  const timestamp = Date.parse(`${event.date}T${event.time}:00Z`);
  return Number.isFinite(timestamp) ? Math.floor(timestamp / 60_000) : null;
}

export function nextToasts(queue: ToastEntry[], nowMs: number): ToastEntry[] {
  return queue
    .filter((toast) => toast.autoDismissMs === 0 || toast.createdAt + toast.autoDismissMs > nowMs)
    .slice(-3);
}

export function countUnread(events: NewsTickerItem[], seenMinute: number | null): number {
  return events.filter((event) => {
    const minute = eventMinute(event);
    return seenMinute === null || (minute !== null && minute > seenMinute);
  }).length;
}
