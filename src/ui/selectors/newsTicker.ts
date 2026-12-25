import type { WorldState } from '../../core/types';
import { humanizeLogLine } from './labels';

export interface NewsTickerItem {
  date: string;
  time: string;
  text: string;
}

const EVENT_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) — (.+)$/;
const DATE_PREFIX_PATTERN = /^\d{4}-\d{2}-\d{2}\s/;
const UI_CONFIRMATION = /^(?:Пораду агронома закрито\.|Обрано культуру: .+\.)$/;
const TASK_LABELS: Record<string, string> = {
  SOIL_ANALYSIS: 'Аналіз ґрунту',
  PEST_SCOUT: 'Огляд шкідників',
  SOWING: 'Посів',
  HARVEST: 'Збирання',
  TILL: 'Культивація',
  DISC: 'Дискування',
  FERTILIZE: 'Внесення добрив',
  SPRAY: 'Обприскування',
  DELIVERY: 'Доставка',
};

export function taskLabel(kind: string): string {
  return TASK_LABELS[kind] ?? 'Робота';
}

export function formatEventMessage(text: string): string {
  const completedTask = /^Завдання завершено: ([A-Z_]+)\.$/.exec(text);
  if (completedTask) {
    const label = TASK_LABELS[completedTask[1]!];
    if (label) return `${label} завершено.`;
  }
  return humanizeLogLine(text);
}

export function selectNewsTicker(state: WorldState, limit: number): NewsTickerItem[] {
  if (!Number.isInteger(limit) || limit <= 0) return [];
  return state.eventLog
    .map((entry) => {
      const match = EVENT_PATTERN.exec(entry);
      if (!match) return entry.trim() && !DATE_PREFIX_PATTERN.test(entry)
        && !UI_CONFIRMATION.test(entry.trim())
        ? { date: '', time: '', text: formatEventMessage(entry) }
        : null;
      const timestamp = new Date(`${match[1]}T${match[2]}:00Z`);
      if (!Number.isFinite(timestamp.getTime())
        || timestamp.toISOString().slice(0, 10) !== match[1]
        || timestamp.toISOString().slice(11, 16) !== match[2]) return null;
      return UI_CONFIRMATION.test(match[3]!) ? null
        : { date: match[1]!, time: match[2]!, text: formatEventMessage(match[3]!) };
    })
    .filter((entry): entry is NewsTickerItem => entry !== null)
    .slice(-limit)
    .reverse();
}
