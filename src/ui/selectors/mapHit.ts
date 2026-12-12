import { pickRegion } from './mapRegions';
import type { MapStateModel } from './mapState';

export type MapHitResult =
  | { kind: 'yard' }
  | { kind: 'field'; fieldId: string }
  | { kind: 'parcel'; parcelId: string }
  | { kind: 'oblast'; oblastId: string };

type MapRegion = Parameters<typeof pickRegion>[0][number];

export interface MapHitModel extends Pick<MapStateModel, 'fields'> {
  yard: { x: number; y: number; radiusUnits: number };
  fieldTargets: Array<{ fieldId: string; x: number; y: number; radiusUnits: number }>;
  parcelTargets: Array<{ parcelId: string; x: number; y: number; radiusUnits: number }>;
  regions: readonly MapRegion[];
}

function nearestWithin(
  world: { x: number; y: number },
  pxPerUnit: number,
  tolerancePx: number,
  items: Array<{ x: number; y: number; radiusUnits: number }>,
): { distance: number; index: number } | null {
  let nearest: { distance: number; index: number } | null = null;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]!;
    const gap = Math.hypot(world.x - item.x, world.y - item.y) * pxPerUnit;
    if (gap <= Math.max(item.radiusUnits * pxPerUnit, tolerancePx) && (!nearest || gap < nearest.distance)) {
      nearest = { distance: gap, index };
    }
  }
  return nearest;
}

export function pickMapObject(
  model: MapHitModel,
  world: { x: number; y: number },
  pxPerUnit: number,
  tolerancePx: number,
): MapHitResult | null {
  const yard = nearestWithin(world, pxPerUnit, tolerancePx, [model.yard]);
  const field = nearestWithin(world, pxPerUnit, tolerancePx, model.fieldTargets);
  const parcel = nearestWithin(world, pxPerUnit, tolerancePx, model.parcelTargets);
  const candidates: Array<{ distance: number; hit: MapHitResult }> = [];
  if (yard) candidates.push({ distance: yard.distance, hit: { kind: 'yard' } });
  if (field) candidates.push({ distance: field.distance, hit: { kind: 'field', fieldId: model.fieldTargets[field.index]!.fieldId } });
  if (parcel) candidates.push({ distance: parcel.distance, hit: { kind: 'parcel', parcelId: model.parcelTargets[parcel.index]!.parcelId } });
  candidates.sort((a, b) => a.distance - b.distance);
  if (candidates[0]) return candidates[0].hit;
  const oblastId = pickRegion(model.regions, world.x, world.y, tolerancePx, pxPerUnit);
  return oblastId ? { kind: 'oblast', oblastId } : null;
}

export function offsetYardPin(anchor: { x: number; y: number }, fields: readonly { x: number; y: number; radiusUnits: number }[], zoom: number, pxPerUnit: number) {
  const clearance = 48 / pxPerUnit;
  if (zoom < 1) {
    const overlapping = fields.filter((field) => Math.hypot(anchor.x - field.x, anchor.y - field.y) <= field.radiusUnits + clearance)
      .sort((a, b) => Math.hypot(anchor.x - a.x, anchor.y - a.y) - Math.hypot(anchor.x - b.x, anchor.y - b.y))[0];
    if (overlapping) return { x: overlapping.x + overlapping.radiusUnits + clearance, y: anchor.y };
  }
  return { x: anchor.x + clearance, y: anchor.y };
}
