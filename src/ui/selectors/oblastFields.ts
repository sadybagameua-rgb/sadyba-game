import { fieldOblasts, fieldTiers } from '../../data/fields/schema';
import type { FieldInstance, RefValue, TierId } from '../../data/fields/schema';
import type { WorldState } from '../../core/types';
import { checkParcelAction, parcelMode, quoteParcel, selectStartParcelId, type ParcelMode } from '../../core/parcels';
import { messageForCode } from '../messageForCode';

export type FieldSort = 'tier' | 'area' | 'price';

export interface OblastFieldRow {
  id: string;
  tier: TierId;
  tierName: string;
  areaHa: number;
  mode: ParcelMode;
  priceTotalUah: number | null;
  rentTotalUahYear: number | null;
  refLabel: string;
  isStartParcel: boolean;
}

export interface OblastFieldSummary {
  total: number;
  free: number;
  rented: number;
  owned: number;
  byTier: Record<TierId, number>;
}

export interface PriceLandReference {
  uahPerHa: number;
  source: string;
  asOf: string;
  label: string;
}

export interface RentLandReference {
  uahPerHaYear: number;
  source: string;
  asOf: string;
  label: string;
}

function referenceLabel(reference: RefValue | null): string {
  if (!reference) return 'довідкове';
  return reference.neighborName
    ? `довідкове, за сусідньою областю: ${reference.neighborName}`
    : 'довідкове';
}

export function selectOblastFields(
  state: WorldState, catalog: readonly FieldInstance[], oblastId: string, sort: FieldSort,
): OblastFieldRow[] {
  const tiers = new Map(fieldTiers.map((tier) => [tier.id, tier.name]));
  const startId = selectStartParcelId(catalog, state.catalog.startOblastId);
  const rows = catalog.filter((field) => field.oblastId === oblastId).map((field) => ({
    id: field.id,
    tier: field.tier,
    tierName: tiers.get(field.tier) ?? field.tier,
    areaHa: field.areaHa,
    mode: parcelMode(state, catalog, field),
    priceTotalUah: field.priceRef?.totalUah ?? null,
    rentTotalUahYear: field.rentRef?.totalUahYear ?? null,
    refLabel: referenceLabel(field.priceRef ?? field.rentRef),
    isStartParcel: field.id === startId,
  }));
  const tierIndex = new Map(fieldTiers.map((tier, index) => [tier.id, index]));
  return rows.sort((a, b) => {
    if (sort === 'area') return b.areaHa - a.areaHa || a.id.localeCompare(b.id, 'en');
    if (sort === 'price') {
      if (a.priceTotalUah === null || b.priceTotalUah === null) {
        return a.priceTotalUah === b.priceTotalUah ? a.id.localeCompare(b.id, 'en')
          : a.priceTotalUah === null ? 1 : -1;
      }
      return a.priceTotalUah - b.priceTotalUah || a.id.localeCompare(b.id, 'en');
    }
    return (tierIndex.get(a.tier) ?? 0) - (tierIndex.get(b.tier) ?? 0)
      || a.areaHa - b.areaHa || a.id.localeCompare(b.id, 'en');
  });
}

export function selectOblastFieldSummary(
  state: WorldState, catalog: readonly FieldInstance[], oblastId: string,
): OblastFieldSummary {
  const summary: OblastFieldSummary = {
    total: 0, free: 0, rented: 0, owned: 0,
    byTier: { T1: 0, T2: 0, T3: 0, T4: 0, T5: 0, T6: 0, T7: 0 },
  };
  for (const field of catalog) {
    if (field.oblastId !== oblastId) continue;
    summary.total++;
    summary.byTier[field.tier]++;
    const mode = parcelMode(state, catalog, field);
    if (mode === 'free') summary.free++;
    else if (mode === 'rented') summary.rented++;
    else if (mode === 'owned') summary.owned++;
  }
  return summary;
}

export function selectFieldMarkers(
  catalog: readonly FieldInstance[],
  project: (lonLat: [number, number]) => [number, number],
  oblastIds: readonly string[],
): Record<TierId, [number, number][]> {
  const selected = new Set(oblastIds);
  const markers: Record<TierId, [number, number][]> = {
    T1: [], T2: [], T3: [], T4: [], T5: [], T6: [], T7: [],
  };
  for (const field of catalog) {
    if (selected.has(field.oblastId)) markers[field.tier].push(project(field.anchor));
  }
  return markers;
}

export function selectOblastLandRefs(oblastId: string): { price: PriceLandReference; rent: RentLandReference } {
  const oblast = fieldOblasts.find((item) => item.id === oblastId);
  if (!oblast) throw new Error(`FIELD_OBLAST_UNKNOWN:${oblastId}`);
  const refLabel = (value: typeof oblast.price): string => value.neighborName
    ? `довідкове, за сусідньою областю: ${value.neighborName}`
    : 'довідкове';
  return {
    price: {
      uahPerHa: oblast.price.value,
      source: oblast.price.source,
      asOf: oblast.price.asOf,
      label: refLabel(oblast.price),
    },
    rent: {
      uahPerHaYear: oblast.rent.value,
      source: oblast.rent.source,
      asOf: oblast.rent.asOf,
      label: refLabel(oblast.rent),
    },
  };
}

export function selectParcelActions(
  state: WorldState, catalog: readonly FieldInstance[], parcelId: string,
): {
  rent: { costUah: number | null; enabled: boolean; reason: string };
  buy: { costUah: number | null; enabled: boolean; reason: string };
  balanceAfterRent: number | null;
  balanceAfterBuy: number | null;
} {
  const rentCheck = checkParcelAction(state, catalog, parcelId, 'rent');
  const buyCheck = checkParcelAction(state, catalog, parcelId, 'buy');
  const field = catalog.find((item) => item.id === parcelId);
  const rentCost = field ? quoteParcel(field, 'rent') : null;
  const buyCost = field ? quoteParcel(field, 'buy') : null;
  return {
    rent: {
      costUah: rentCost,
      enabled: rentCheck.ok,
      reason: rentCheck.ok ? '' : messageForCode(rentCheck.code),
    },
    buy: {
      costUah: buyCost,
      enabled: buyCheck.ok,
      reason: buyCheck.ok ? '' : messageForCode(buyCheck.code),
    },
    balanceAfterRent: rentCheck.ok ? state.balance.UAH - rentCheck.costUah : null,
    balanceAfterBuy: buyCheck.ok ? state.balance.UAH - buyCheck.costUah : null,
  };
}
