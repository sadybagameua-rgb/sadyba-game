import { describe, expect, it } from 'vitest';
import { countUnread, nextToasts, type ToastEntry } from './toasts';

describe('черга сповіщень', () => {
  it('прибирає прострочені тости та залишає не більше трьох', () => {
    const queue: ToastEntry[] = [
      { id: 'expired', kind: 'info', text: 'Old', createdAt: 0, autoDismissMs: 100 },
      { id: 'a', kind: 'success', text: 'A', createdAt: 100, autoDismissMs: 5000 },
      { id: 'b', kind: 'warning', text: 'B', createdAt: 100, autoDismissMs: 5000 },
      { id: 'c', kind: 'error', text: 'C', createdAt: 100, autoDismissMs: 0 },
      { id: 'd', kind: 'info', text: 'D', createdAt: 100, autoDismissMs: 8000 },
    ];
    expect(nextToasts(queue, 200).map(({ id }) => id)).toEqual(['b', 'c', 'd']);
    expect(nextToasts(queue, 6000).map(({ id }) => id)).toEqual(['c', 'd']);
  });

  it('рахує лише події новіші за хвилину останнього перегляду', () => {
    const events = [
      { date: '2026-03-01', time: '08:00', text: 'Перша' },
      { date: '2026-03-01', time: '09:00', text: 'Друга' },
      { date: '', time: '', text: 'Без часу' },
    ];
    const seenMinute = Date.parse('2026-03-01T08:30:00Z') / 60_000;
    expect(countUnread(events, seenMinute)).toBe(1);
    expect(countUnread(events, null)).toBe(3);
  });
});
