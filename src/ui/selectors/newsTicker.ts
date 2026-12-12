import type { WorldState } from '../../core/types';
import { formatGameDate } from '../format';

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
  SOWING: 'Посів',
  HARVEST: 'Збирання',
  TILL: 'Культивація',
  FERTILIZE: 'Внесення добрив',
  SPRAY: 'Обприскування',
  DELIVERY: 'Доставка',
};

export function formatEventMessage(text: string): string {
  const completedTask = /^Завдання завершено: ([A-Z_]+)\.$/.exec(text);
  if (completedTask) {
    const label = TASK_LABELS[completedTask[1]!];
    if (label) return `${label} завершено.`;
  }
  return text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (value) => {
      const date = new Date(`${value}T00:00:00Z`);
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
        ? formatGameDate(value).replace(/ р\.$/, '') : value;
    })
    .replace(/Поле FIELD-01\b/g, 'Стартове поле')
    .replace(/\bFIELD-01\b/g, 'стартове поле')
    .replace(/\bFIELD-[A-Za-z0-9-]+\b/g, 'поле')
    .replace(/\bBATCH-[A-Za-z0-9-]+\b/g, 'урожаю')
    .replace(/\bC-03\b/g, 'ярий ячмінь')
    .replace(/\bC-08\b/g, 'сою')
    .replace(/\b(?:SKU|FERT)-[A-Z0-9-]+\b/g, 'матеріал');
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
