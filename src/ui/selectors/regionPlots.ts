import { checkParcelAction, parcelMode, quoteParcel, selectStartParcelId } from '../../core/parcels';
import type { WorldState, WorldStateV40 } from '../../core/types';
import { fieldTemplates, type FieldInstance } from '../../data/fields/schema';
import { ukraineOblasts } from '../../data/geo/schema';
import { selectFieldVisualState } from './fieldVisual';
import { fieldLabel } from './labels';

export type RegionPlotStatus = 'MINE_OWNED' | 'MINE_RENTED' | 'AVAILABLE' | 'AVAILABLE_NO_FUNDS';
export interface RegionPlot {
  parcelId: string;
  number: number;
  name: string;
  status: RegionPlotStatus;
  areaHa: number;
  cropName: string | null;
  stageText: string | null;
  visualBadge: 'ACTION' | 'WORKING' | 'PROBLEM' | 'READY' | null;
  workedRatio?: number;
  workExecutor?: string | null;
  rentUahYear: number | null;
  fieldId: string | null;
  shape: [number, number][];
  anchor: [number, number];
}
export interface RegionPlotsView {
  plots: RegionPlot[];
  hiddenLockedCount: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
}
export interface CountryOblastView {
  oblastId: string;
  name: string;
  mineCount: number;
  mineHa: number;
  availableCount: number;
  status: 'MINE' | 'AVAILABLE' | 'NONE';
}

export function orderRegionPlots(plots: readonly RegionPlot[]): RegionPlot[] {
  const isMine = (plot: RegionPlot): boolean => plot.status === 'MINE_OWNED' || plot.status === 'MINE_RENTED';
  return [...plots].sort((a, b) => Number(isMine(b)) - Number(isMine(a))
    || b.areaHa - a.areaHa || a.number - b.number);
}

export function parcelIdForField(fieldId: string, catalog: readonly FieldInstance[], startOblastId: string): string {
  if (fieldId !== 'FIELD-01') return catalog.find((parcel) => parcel.fieldId === fieldId)?.id ?? fieldId;
  const startParcelId = selectStartParcelId(catalog, startOblastId);
  if (!startParcelId) throw new Error('MAP_START_PARCEL_MISSING');
  return startParcelId;
}

export function fieldIdForParcel(parcelId: string, catalog: readonly FieldInstance[], startOblastId: string): string | null {
  if (parcelId === selectStartParcelId(catalog, startOblastId)) return 'FIELD-01';
  const parcel = catalog.find((item) => item.id === parcelId);
  return parcel?.fieldId ?? (parcel && (parcel.mode === 'rented' || parcel.mode === 'owned') ? parcel.id : null);
}

function plotShape(parcel: FieldInstance, areaHa: number): [number, number][] {
  const template = fieldTemplates.find((item) => item.id === parcel.shapeTemplateId);
  if (!template) throw new Error(`MAP_TEMPLATE_MISSING:${parcel.shapeTemplateId}`);
  const scale = Math.sqrt(areaHa * 10_000);
  const angle = parcel.rotationDeg * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return template.points.map(([x, y]) => {
    const mirroredX = parcel.mirror ? -x : x;
    return [scale * (mirroredX * cos - y * sin), scale * (mirroredX * sin + y * cos)];
  });
}

export function selectRegionPlots(
  state: WorldState, stateV40: WorldStateV40, catalog: readonly FieldInstance[], oblastId: string,
): RegionPlotsView {
  const plots: RegionPlot[] = [];
  let hiddenLockedCount = 0;
  const startId = selectStartParcelId(catalog, state.catalog.startOblastId);
  for (const parcel of catalog) {
    if (parcel.oblastId !== oblastId) continue;
    const mode = parcelMode(state, catalog, parcel);
    const fieldId = parcel.id === startId ? 'FIELD-01'
      : parcel.fieldId ?? state.catalog.parcels[parcel.id]?.fieldId
        ?? (stateV40.fields.some((item) => item.fieldId === parcel.id) ? parcel.id : null);
    const field = fieldId ? stateV40.fields.find((item) => item.fieldId === fieldId) : undefined;
    let status: RegionPlotStatus;
    if (field && mode === 'owned') status = 'MINE_OWNED';
    else if (field && (mode === 'rented' || parcel.id === startId)) status = 'MINE_RENTED';
    else if (mode === 'free') {
      const rent = checkParcelAction(state, catalog, parcel.id, 'rent');
      const buy = checkParcelAction(state, catalog, parcel.id, 'buy');
      if (rent.ok || buy.ok) status = 'AVAILABLE';
      else if (rent.code === 'INSUFFICIENT_FUNDS' || buy.code === 'INSUFFICIENT_FUNDS') status = 'AVAILABLE_NO_FUNDS';
      else { hiddenLockedCount++; continue; }
    } else { hiddenLockedCount++; continue; }
    const number = Number(parcel.id.slice(-4));
    const areaHa = field?.areaHa ?? parcel.areaHa;
    const visual = field ? selectFieldVisualState(stateV40, field.fieldId) : null;
    const task = field ? stateV40.activeTasks.find((item) => item.kind !== 'DELIVERY'
      && item.targetFieldId === field.fieldId) : undefined;
    plots.push({
      parcelId: parcel.id, number, name: field ? fieldLabel(field, stateV40) : `Ділянка ${number}`,
      status, areaHa, cropName: visual?.cropName ?? null,
      stageText: visual?.phase === 'UNRENTED' && parcel.id === startId
        ? 'Ваша ділянка · оренда потрібна' : visual?.status ?? null,
      visualBadge: visual?.badge ?? null, rentUahYear: quoteParcel(parcel, 'rent'),
      workedRatio: visual?.workedRatio ?? 0,
      workExecutor: task && task.kind !== 'DELIVERY' && task.executor === 'OWN' ? 'Працює власна техніка'
        : task && task.kind !== 'DELIVERY' && task.executor === 'CONTRACTOR' ? 'Працює підрядник' : null,
      fieldId: field?.fieldId ?? null, shape: plotShape(parcel, areaHa), anchor: [...parcel.anchor],
    });
  }
  const bounds = plots.length ? {
    minX: Math.min(...plots.map((plot) => plot.anchor[0])),
    minY: Math.min(...plots.map((plot) => plot.anchor[1])),
    maxX: Math.max(...plots.map((plot) => plot.anchor[0])),
    maxY: Math.max(...plots.map((plot) => plot.anchor[1])),
  } : null;
  return { plots, hiddenLockedCount, bounds };
}

export function selectCountryOblasts(
  state: WorldState, stateV40: WorldStateV40, catalog: readonly FieldInstance[],
): CountryOblastView[] {
  return ukraineOblasts.features.map(({ id: oblastId, name }) => {
    const { plots } = selectRegionPlots(state, stateV40, catalog, oblastId);
    const mine = plots.filter((plot) => plot.status === 'MINE_OWNED' || plot.status === 'MINE_RENTED');
    const availableCount = plots.length - mine.length;
    return {
      oblastId, name, mineCount: mine.length, mineHa: mine.reduce((total, plot) => total + plot.areaHa, 0),
      availableCount, status: mine.length ? 'MINE' : availableCount ? 'AVAILABLE' : 'NONE',
    };
  });
}
