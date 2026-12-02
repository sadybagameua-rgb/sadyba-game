import type { WorldState } from '../../core/types';

export interface NewsTickerItem {
  date: string;
  time: string;
  text: string;
}

const EVENT_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) — (.+)$/;

export function selectNewsTicker(state: WorldState, limit: number): NewsTickerItem[] {
  if (!Number.isInteger(limit) || limit <= 0) return [];
  return state.eventLog
    .map((entry) => {
      const match = EVENT_PATTERN.exec(entry);
      if (!match) return null;
      return { date: match[1]!, time: match[2]!, text: match[3]! };
    })
    .filter((entry): entry is NewsTickerItem => entry !== null)
    .slice(-limit)
    .reverse();
}
