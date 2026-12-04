import type { UkraineOblast } from '../../../data/geo/schema';

type Point = [number, number];
type Bounds = { minX: number; maxX: number; minY: number; maxY: number };
type Edge = { x: number; y: number; otherX: number; otherY: number };
type Ring = { bounds: Bounds; bins: Edge[][] };
type Polygon = { outer: Ring; holes: Ring[] };
const BIN_COUNT = 64;

function prepareRing(points: Point[]): Ring {
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x);
    bounds.minY = Math.min(bounds.minY, y); bounds.maxY = Math.max(bounds.maxY, y);
  }
  const bins: Edge[][] = Array.from({ length: BIN_COUNT }, () => []);
  const bin = (y: number): number => Math.min(BIN_COUNT - 1, Math.max(0,
    Math.floor((y - bounds.minY) / (bounds.maxY - bounds.minY) * BIN_COUNT)));
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [x, y] = points[i]!;
    const [otherX, otherY] = points[j]!;
    if (y === otherY) continue;
    const edge = { x, y, otherX, otherY };
    for (let n = bin(Math.min(y, otherY)); n <= bin(Math.max(y, otherY)); n++) bins[n]!.push(edge);
  }
  return { bounds, bins };
}

function inRing(x: number, y: number, ring: Ring): boolean {
  const { bounds, bins } = ring;
  if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) return false;
  const index = Math.min(BIN_COUNT - 1, Math.floor((y - bounds.minY) / (bounds.maxY - bounds.minY) * BIN_COUNT));
  let inside = false;
  for (const edge of bins[index] ?? []) {
    if ((edge.y > y) !== (edge.otherY > y)
      && x < (edge.otherX - edge.x) * (y - edge.y) / (edge.otherY - edge.y) + edge.x) inside = !inside;
  }
  return inside;
}

export function prepareGeometry(region: UkraineOblast): { bounds: Bounds; contains: (x: number, y: number) => boolean } {
  const polygons: Polygon[] = region.polygons.map((polygon) => {
    const outer = polygon[0];
    if (!outer) throw new Error(`FIELD_CATALOG_EMPTY_POLYGON:${region.id}`);
    return { outer: prepareRing(outer), holes: polygon.slice(1).map(prepareRing) };
  });
  if (!polygons.length) throw new Error(`FIELD_CATALOG_EMPTY_GEOMETRY:${region.id}`);
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const { outer } of polygons) {
    bounds.minX = Math.min(bounds.minX, outer.bounds.minX); bounds.maxX = Math.max(bounds.maxX, outer.bounds.maxX);
    bounds.minY = Math.min(bounds.minY, outer.bounds.minY); bounds.maxY = Math.max(bounds.maxY, outer.bounds.maxY);
  }
  if (!(bounds.maxX > bounds.minX && bounds.maxY > bounds.minY)) throw new Error(`FIELD_CATALOG_INVALID_GEOMETRY:${region.id}`);
  return {
    bounds,
    contains: (x, y) => polygons.some(({ outer, holes }) =>
      inRing(x, y, outer) && !holes.some((hole) => inRing(x, y, hole))),
  };
}
