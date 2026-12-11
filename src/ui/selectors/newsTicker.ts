import type { WorldState } from '../../core/types';

export interface NewsTickerItem {
  date: string;
  time: string;
  text: string;
}

const EVENT_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) — (.+)$/;
const DATE_PREFIX_PATTERN = /^\d{4}-\d{2}-\d{2}\s/;

export function selectNewsTicker(state: WorldState, limit: number): NewsTickerItem[] {
  if (!Number.isInteger(limit) || limit <= 0) return [];
  return state.eventLog
    .map((entry) => {
      const match = EVENT_PATTERN.exec(entry);
      if (!match) return entry.trim() && !DATE_PREFIX_PATTERN.test(entry)
        ? { date: '', time: '', text: entry }
        : null;
      const timestamp = new Date(`${match[1]}T${match[2]}:00Z`);
      if (!Number.isFinite(timestamp.getTime())
        || timestamp.toISOString().slice(0, 10) !== match[1]
        || timestamp.toISOString().slice(11, 16) !== match[2]) return null;
      return { date: match[1]!, time: match[2]!, text: match[3]! };
    })
    .filter((entry): entry is NewsTickerItem => entry !== null)
    .slice(-limit)
    .reverse();
}
