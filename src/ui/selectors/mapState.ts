import { visualAssumptions } from '../../core/config';
import { solarPosition } from '../../core/solar';
import { weatherForDate, weatherKind } from '../../core/weather';
import type { ActiveTaskV40, FieldV40, WorldStateV40 } from '../../core/types';
import { ukraineOblasts } from '../../data/geo/schema';
import { selectFieldVisualState, type FieldVisualIndex, type FieldVisualState } from './fieldVisual';
import type { LoopStepFieldIndex } from './loopStep';
import { selectYardPin } from './yardPin';

export interface MapOblastState {
  oblastId: string; name: string; fieldCount: number; areaHa: number; actions: number;
  problems: number; working: number;
  weather: { kind: 'CLEAR' | 'RAIN' | 'SNOW'; tMaxC: number; tMinC: number; rainMm: number };
  isHome: boolean;
}
export interface MapTint { phase: 'NIGHT' | 'DAWN' | 'DAY' | 'DUSK'; opacity: number }
export interface MapStateModel {
  oblasts: MapOblastState[];
  fields: (FieldVisualState & { renderKey: string })[];
  tint: MapTint;
  yard: ReturnType<typeof selectYardPin>;
}
export type MapLod = 'COUNTRY' | 'OBLAST' | 'FARM';
export interface MapLayerSelection {
  lod: MapLod;
  oblastChips: MapOblastState[];
  fields: MapStateModel['fields'];
  contourFields: MapStateModel['fields'];
  showCatalogParcels: boolean;
  maxContours: number;
}

interface CachedFieldVisual {
  signature: string;
  rendered: FieldVisualState & { renderKey: string };
}
const fieldVisualCache = new WeakMap<WorldStateV40, Map<string, CachedFieldVisual>>();

export function selectMapLod(zoom: number, focusedOblastId: string | null): MapLod {
  if (zoom >= visualAssumptions.mapLodFarmZoom) return 'FARM';
  return zoom >= visualAssumptions.mapLodOblastZoom || focusedOblastId ? 'OBLAST' : 'COUNTRY';
}

export function selectMapLayers(model: MapStateModel, lod: MapLod, focusedOblastId: string | null): MapLayerSelection {
  const fields = lod === 'COUNTRY' ? [] : model.fields.filter((field) => !focusedOblastId || field.oblastId === focusedOblastId);
  const maxContours = lod === 'FARM' ? 200 : 0;
  return {
    lod,
    oblastChips: lod === 'COUNTRY' ? model.oblasts : [],
    fields,
    contourFields: fields.slice(0, maxContours),
    showCatalogParcels: lod !== 'COUNTRY',
    maxContours,
  };
}

export function selectMapTint(date: string, minuteOfDay: number): MapTint {
  const day = Date.parse(`${date}T00:00:00Z`);
  const year = new Date(day).getUTCFullYear();
  const dayOfYear = Math.floor((day - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
  const elevation = solarPosition(50.45, dayOfYear, minuteOfDay).elevationDeg;
  const phase: MapTint['phase'] = elevation < -6 ? 'NIGHT' : elevation > 6 ? 'DAY'
    : minuteOfDay < 720 ? 'DAWN' : 'DUSK';
  const opacity = visualAssumptions.mapNightTintMax * Math.max(0, Math.min(1, (6 - elevation) / 12));
  return { phase, opacity };
}

export function selectMapState(state: WorldStateV40): MapStateModel {
  let cache = fieldVisualCache.get(state);
  if (!cache) {
    cache = new Map();
    fieldVisualCache.set(state, cache);
  }
  const globalVersion = JSON.stringify([
    state.gameMinute, state.calendarDate, state.balance.UAH, state.balance.EUR, state.balance.USD,
    Number(state.isPaused), state.processedCommandKeys.length, state.activeTasks.length,
    state.batches.length, state.cycleHistory.length, state.fields.length, state.inputs,
    state.adviser.seenTipIds, state.workers, state.machines,
  ]);
  const fields: (FieldVisualState & { renderKey: string })[] = [];
  const tasks = new Map<string, ActiveTaskV40>();
  for (const task of state.activeTasks) {
    if (task.kind !== 'DELIVERY') tasks.set(task.targetFieldId, task);
  }
  const batches = new Map<string, WorldStateV40['batches'][number]>();
  for (const batch of state.batches) {
    if (batch.cycleRef && batch.quantityTons > batch.reservedTons) {
      const fieldId = batch.cycleRef.slice(0, batch.cycleRef.lastIndexOf('#'));
      if (!batches.has(fieldId)) batches.set(fieldId, batch);
    }
  }
  const cycles = new Map<string, { unreviewed: boolean; reviewed: boolean }>();
  for (const report of state.cycleHistory) {
    const tip = `cycle-summary:${report.fieldId}#${report.cycleNo}`;
    const reviewed = state.adviser.seenTipIds.includes(tip);
    const status = cycles.get(report.fieldId) ?? { unreviewed: false, reviewed: false };
    status.reviewed ||= reviewed;
    status.unreviewed ||= (report.soldTons >= report.harvestedTons
      || state.gameMinute - report.harvestedAtMinute >= 3 * 1440) && !reviewed;
    cycles.set(report.fieldId, status);
  }
  for (let index = 0; index < state.fields.length; index += 1) {
    const field = state.fields[index]!;
    if (index !== 0 && field.tenure === 'NONE') continue;
    const task = tasks.get(field.fieldId) ?? null;
    const cycle = cycles.get(field.fieldId);
    const lookup: FieldVisualIndex & LoopStepFieldIndex = {
      field, fieldNumber: index, task, unsoldBatch: batches.get(field.fieldId) ?? null,
      unreviewedCycle: cycle?.unreviewed ?? false, reviewedCycle: cycle?.reviewed ?? false,
    };
    const signature = `${globalVersion}:${JSON.stringify(field)}:${JSON.stringify(task)}:${JSON.stringify(lookup.unsoldBatch)}:${Number(lookup.unreviewedCycle)}:${Number(lookup.reviewedCycle)}`;
    let cached = cache.get(field.fieldId);
    if (!cached || cached.signature !== signature) {
      const visual = selectFieldVisualState(state, field.fieldId, lookup);
      cached = { signature, rendered: { ...visual, renderKey: JSON.stringify(visual) } };
      cache.set(field.fieldId, cached);
    }
    fields.push(cached.rendered);
  }
  const ids = new Set([state.catalog.startOblastId, ...fields.map((field) => field.oblastId)]);
  const oblasts = [...ids].map((oblastId): MapOblastState => {
    const region = ukraineOblasts.features.find((feature) => feature.id === oblastId);
    if (!region) throw new Error(`MAP_OBLAST_NOT_FOUND:${oblastId}`);
    const ownFields = fields.filter((field) => field.oblastId === oblastId);
    const day = weatherForDate(state.seed, oblastId, state.calendarDate);
    return {
      oblastId, name: region.name, fieldCount: ownFields.length,
      areaHa: ownFields.reduce((total, field) => total + field.areaHa, 0),
      actions: ownFields.filter((field) => field.badge === 'ACTION' || field.badge === 'READY').length,
      problems: ownFields.filter((field) => field.badge === 'PROBLEM').length,
      working: ownFields.filter((field) => field.workKind !== null).length,
      weather: { kind: weatherKind(day), tMaxC: day.tMaxC, tMinC: day.tMinC, rainMm: day.rainMm },
      isHome: oblastId === state.catalog.startOblastId,
    };
  });
  return { fields, oblasts, tint: selectMapTint(state.calendarDate, state.gameMinute % 1440), yard: selectYardPin(state) };
}
