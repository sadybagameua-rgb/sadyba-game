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
  if (nearestWithin(world, pxPerUnit, tolerancePx, [model.yard])) return { kind: 'yard' };
  const field = nearestWithin(world, pxPerUnit, tolerancePx, model.fieldTargets);
  if (field) return { kind: 'field', fieldId: model.fieldTargets[field.index]!.fieldId };
  const parcel = nearestWithin(world, pxPerUnit, tolerancePx, model.parcelTargets);
  if (parcel) return { kind: 'parcel', parcelId: model.parcelTargets[parcel.index]!.parcelId };
  const oblastId = pickRegion(model.regions, world.x, world.y, tolerancePx, pxPerUnit);
  return oblastId ? { kind: 'oblast', oblastId } : null;
}
