import { fieldOblasts } from '../data/fields/schema';
import type { FieldV40, WorldStateV40 } from './types';

export function fieldRentUah(field: Pick<FieldV40, 'oblastId' | 'areaHa'>): number {
  return fieldRentUahFor(field.areaHa, field.oblastId);
}

export function fieldRentUahFor(areaHa: number, oblastId: string): number {
  const rate = fieldOblasts.find((oblast) => oblast.id === oblastId)?.rent.value;
  if (!rate) throw new Error('RENT_REFERENCE_MISSING');
  return Math.round(rate * areaHa);
}

export function startFieldRentUah(state: Pick<WorldStateV40, 'fields'>): number {
  const field = state.fields[0];
  if (!field) throw new Error('FIELD_NOT_FOUND');
  return fieldRentUah(field);
}
