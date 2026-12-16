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
    .slice(-2);
}

export function enqueueUniqueToast(queue: ToastEntry[], recent: Map<string, number>, toast: ToastEntry): ToastEntry[] {
  for (const [text, createdAt] of recent) {
    if (toast.createdAt - createdAt >= 3000) recent.delete(text);
  }
  if (recent.has(toast.text)) return nextToasts(queue, toast.createdAt);
  recent.set(toast.text, toast.createdAt);
  return nextToasts([...queue, toast], toast.createdAt);
}

export function countUnread(events: NewsTickerItem[], seenMinute: number | null): number {
  return events.filter((event) => {
    const minute = eventMinute(event);
    return seenMinute === null || (minute !== null && minute > seenMinute);
  }).length;
}

export function countImportantUnread(events: NewsTickerItem[], seenMinute: number | null): number {
  return countUnread(events.filter(({ text }) =>
    /спливає|завершилась|Заморозок|Бур['’]яни взяли гору|посух|осипається|Відкрито вікно|Зібрано|борг|звільн|підвищення зарплат/i.test(text)), seenMinute);
}
