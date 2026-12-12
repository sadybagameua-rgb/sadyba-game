import type { WorldState } from '../../core/types';

export interface FieldHistoryEntry {
  source: 'eventLog' | 'ledger';
  text: string;
  gameMinute: number | null;
  amountUah: number | null;
  kind: 'INCOME' | 'EXPENSE' | null;
}

const FIELD_EVENTS = /^(Аналіз ґрунту запущено\.|Підрядник розпочав посівну операцію\.|Комбайнування (?:підрядником розпочато\.|власним М-06 розпочато\. Пальне: [\d.]+ л\.)|Завдання завершено: (?:SOIL_ANALYSIS|SOWING|HARVEST)\.|Почато сезон \d+: договір оренди продовжено\.)$/;

export function selectFieldHistory(state: WorldState, fieldId: string): FieldHistoryEntry[] {
  if (state.field.fieldId !== fieldId) return [];
  const midnight = Date.parse(`${state.calendarDate}T00:00:00Z`);
  const epoch = midnight - Math.floor(state.gameMinute / 1440) * 1440 * 60_000;
  const events: FieldHistoryEntry[] = state.eventLog.flatMap((entry) => {
    const dated = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}) — (.+)$/.exec(entry);
    const text = dated?.[2] ?? entry;
    const ids = text.match(/FIELD-[A-Za-z0-9-]+/g);
    if (ids ? !ids.includes(fieldId) : !FIELD_EVENTS.test(text)) return [];
    return [{
      source: 'eventLog' as const, text,
      gameMinute: dated ? (Date.parse(`${dated[1]!.replace(' ', 'T')}:00Z`) - epoch) / 60_000 : null,
      amountUah: null, kind: null,
    }];
  });
  const batchIds = new Set(state.batches.map((batch) => batch.batchId));
  const ledger: FieldHistoryEntry[] = state.ledger.filter((entry) => {
    if (entry.currency !== 'UAH') return false;
    if (entry.targetFieldId !== undefined) return entry.targetFieldId === fieldId;
    const sale = /^Продаж партії (.+)$/.exec(entry.description);
    return /^Оренда поля на (?:сезон|рік)(?: \d+)?$/.test(entry.description)
      || entry.description === 'Аналіз ґрунту'
      || /^Посів (C-03|C-08)$/.test(entry.description)
      || entry.description === 'Підрядник на жнива'
      || Boolean(sale && batchIds.has(sale[1]!));
  }).map((entry) => ({
    source: 'ledger', text: entry.description, gameMinute: entry.minute, amountUah: entry.amount, kind: entry.kind,
  }));
  return [...ledger, ...events].sort((a, b) => (a.gameMinute ?? -Infinity) - (b.gameMinute ?? -Infinity));
}
