import { assumptions } from './config';
import type { WorldState, WorldStateV40 } from './types';
import { INITIAL_SEASON_YEAR } from './initialState';
import type { FieldInstance, TierId } from '../data/fields/schema';

export const PARCEL_TIER_RULES: Record<TierId, {
  buy: boolean;
  unlock: 'start' | 'progress-1' | 'progress-2' | 'progress-3' | 'progress-4';
}> = {
  T1: { buy: true, unlock: 'start' },
  T2: { buy: true, unlock: 'start' },
  T3: { buy: true, unlock: 'start' },
  T4: { buy: true, unlock: 'progress-1' },
  T5: { buy: true, unlock: 'progress-2' },
  T6: { buy: false, unlock: 'progress-3' },
  T7: { buy: false, unlock: 'progress-4' },
};

export function isTierUnlocked(state: WorldState | WorldStateV40, tier: TierId): boolean {
  switch (PARCEL_TIER_RULES[tier].unlock) {
    case 'start': return true;
    case 'progress-1':
      return ('cycleHistory' in state && state.cycleHistory.length > 0)
        || ('fields' in state
          ? state.fields.some((field) => field.previousCropId !== null)
          : state.field.previousCropId !== null)
        || state.seasonYear > INITIAL_SEASON_YEAR;
    case 'progress-2': return state.developmentStage >= 2;
    case 'progress-3': return state.developmentStage >= 3;
    case 'progress-4': return false;
  }
}

const startParcelCache = new WeakMap<readonly FieldInstance[], Map<string, string | null>>();

export function selectStartParcelId(catalog: readonly FieldInstance[], startOblastId: string): string | null {
  const cached = Object.isFrozen(catalog) ? startParcelCache.get(catalog) : undefined;
  if (cached?.has(startOblastId)) return cached.get(startOblastId)!;
  const oblastFields = catalog.filter((field) => field.oblastId === startOblastId);
  const startFields = oblastFields.filter((field) => field.tier === 'T3');
  const candidates = startFields.length ? startFields : oblastFields;
  const result = [...candidates].sort((a, b) =>
    Math.abs(a.areaHa - assumptions.initialFieldAreaHa) - Math.abs(b.areaHa - assumptions.initialFieldAreaHa)
    || a.id.localeCompare(b.id, 'en'))[0]?.id ?? null;
  if (cached || (Object.isFrozen(catalog) && catalog.every(Object.isFrozen))) {
    const entries = cached ?? new Map<string, string | null>();
    entries.set(startOblastId, result);
    if (!cached) startParcelCache.set(catalog, entries);
  }
  return result;
}

export type ParcelMode = 'free' | 'rented' | 'owned' | 'busy';

export function parcelMode(state: WorldState | WorldStateV40, catalog: readonly FieldInstance[], field: FieldInstance): ParcelMode {
  if (field.id === selectStartParcelId(catalog, state.catalog.startOblastId)) return 'busy';
  return state.catalog.parcels[field.id]?.mode ?? field.mode;
}

export function quoteParcel(field: FieldInstance, kind: 'rent' | 'buy'): number | null {
  const value = kind === 'rent' ? field.rentRef?.totalUahYear : field.priceRef?.totalUah;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export type ParcelBlock =
  | 'FIELD_CATALOG_NOT_READY'
  | 'PARCEL_NOT_FOUND'
  | 'PARCEL_BUSY'
  | 'PARCEL_ALREADY_RENTED'
  | 'PARCEL_ALREADY_OWNED'
  | 'TIER_LOCKED'
  | 'TIER_BUY_LATER'
  | 'PARCEL_PRICE_MISSING'
  | 'INSUFFICIENT_FUNDS';

export function checkParcelAction(
  state: WorldState | WorldStateV40,
  catalog: readonly FieldInstance[] | undefined,
  parcelId: string,
  kind: 'rent' | 'buy',
): { ok: true; field: FieldInstance; costUah: number } | { ok: false; code: ParcelBlock } {
  if (!catalog) return { ok: false, code: 'FIELD_CATALOG_NOT_READY' };
  const field = catalog.find((item) => item.id === parcelId);
  if (!field) return { ok: false, code: 'PARCEL_NOT_FOUND' };
  const mode = parcelMode(state, catalog, field);
  if (mode === 'busy') return { ok: false, code: 'PARCEL_BUSY' };
  if (kind === 'rent' && mode === 'rented') return { ok: false, code: 'PARCEL_ALREADY_RENTED' };
  if (kind === 'rent' && mode === 'owned') return { ok: false, code: 'PARCEL_ALREADY_OWNED' };
  if (kind === 'buy' && mode === 'owned') return { ok: false, code: 'PARCEL_ALREADY_OWNED' };
  if (!isTierUnlocked(state, field.tier)) return { ok: false, code: 'TIER_LOCKED' };
  if (kind === 'buy' && !PARCEL_TIER_RULES[field.tier].buy) return { ok: false, code: 'TIER_BUY_LATER' };
  const costUah = quoteParcel(field, kind);
  if (costUah === null) return { ok: false, code: 'PARCEL_PRICE_MISSING' };
  if (state.balance.UAH < costUah) return { ok: false, code: 'INSUFFICIENT_FUNDS' };
  return { ok: true, field, costUah };
}
