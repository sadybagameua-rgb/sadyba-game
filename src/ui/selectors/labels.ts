import { dateForGameMinute } from '../../core/calendar';
import type { Batch, Field, FieldV40, WorldStateV40 } from '../../core/types';
import { cropCatalog, inputCatalog, machineryCatalog, processedProductCatalog, resourceCatalog, staffCatalog, getCrop } from '../../data/catalog';
import { formatGameDate, formatMoney, formatTons } from '../format';

const products = new Map<string, string>([
  ...cropCatalog.map((item): [string, string] => [item.id, item.name]),
  ['SKU-21', getCrop('C-03').name],
  ['SKU-26', getCrop('C-08').name],
  ...inputCatalog.map((item): [string, string] => [item.id, item.name]),
  ...processedProductCatalog.map((item): [string, string] => [item.skuCode, item.name]),
  ...resourceCatalog.map((item): [string, string] => [item.id, item.name]),
]);
const machines = new Map(machineryCatalog.map((item) => [String(item.id), item.name]));
const specialties = new Map(staffCatalog.map((item) => [String(item.id), item.name]));

export function productLabel(sku: string): string { return products.get(sku) ?? 'Невідома продукція'; }

export function fieldLabel(field: Pick<Field | FieldV40, 'fieldId'>, state?: Pick<WorldStateV40, 'fields'>): string {
  const index = state?.fields.findIndex((item) => item.fieldId === field.fieldId);
  if (index !== undefined && index >= 0) return index === 0 ? 'Поле старту' : `Поле ${index + 1}`;
  const number = /^FIELD-(\d+)$/.exec(field.fieldId)?.[1];
  return number ? `Поле ${Number(number)}` : 'Поле';
}

export function batchLabel(batch: Pick<Batch, 'skuCode' | 'harvestedAtMinute' | 'quantityTons'>, batches: readonly Pick<Batch, 'skuCode' | 'harvestedAtMinute'>[] = []): string {
  const date = dateForGameMinute(batch.harvestedAtMinute);
  const sameDay = batches.filter((other) => other.skuCode === batch.skuCode && dateForGameMinute(other.harvestedAtMinute) === date).length > 1;
  return `${productLabel(batch.skuCode)} · урожай ${formatGameDate(date)}${sameDay ? ` · ${formatTons(batch.quantityTons)}` : ''}`;
}

export function humanizeLogLine(line: string): string {
  return line
    .replace(/Поле FIELD-(\d+)\b/g, (_, number: string) => `Поле ${Number(number)}`)
    .replace(/Посіяно C-03\b/g, 'Посіяно ярий ячмінь')
    .replace(/Посіяно C-08\b/g, 'Посіяно сою')
    .replace(/(партія|партії|партію) BATCH-[A-Za-z0-9-]+\b/g, '$1')
    .replace(/\bFIELD-(\d+)\b/g, (_, number: string) => `Поле ${Number(number)}`)
    .replace(/\bFIELD-[A-Z0-9-]+\b/g, 'поле')
    .replace(/\bBATCH-[A-Za-z0-9-]+\b/g, 'партія')
    .replace(/\bWORKER-[A-Za-z0-9-]+\b/g, 'працівник')
    .replace(/\b(?:SKU|FERT|SEED|HERB|INSECT|C)-[A-Z0-9-]+\b/g, (sku) => productLabel(sku))
    .replace(/\bM-\d+\b/g, (id) => machines.get(id) ?? 'машина')
    .replace(/\bS-\d+\b/g, (id) => specialties.get(id) ?? 'працівник')
    .replace(/\b(?:PARCEL|UNIT|WRK|OBL|MKT|INS|ST)-[A-Z0-9-]+\b/g, (id) => ({
      PARCEL: 'ділянка', UNIT: 'машина', WRK: 'працівник', OBL: 'область',
      MKT: 'товар', INS: 'установа', ST: 'склад',
    })[id.split('-')[0]!] ?? 'об’єкт')
    .replace(/\b\d{4}-\d{2}-\d{2}\b\.?/g, (date) => formatGameDate(date.replace(/\.$/, '')))
    .replace(/(-?\d+(?:[.,]\d+)?) UAH\b/g, (_, amount: string) => formatMoney(Number(amount.replace(',', '.'))));
}
