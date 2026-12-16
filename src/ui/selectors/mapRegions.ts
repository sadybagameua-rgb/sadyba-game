import counts from '../../data/fields/counts.json';
import type { projectMap } from '../panels/mapa/projection';
import { viewBoxOf, type MapView } from './mapView';

type Region = ReturnType<typeof projectMap>['regions'][number];

export function pointInRegion({ bounds, polygons }: Region, x: number, y: number): boolean {
  if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) return false;
  let inside = false;
  for (const polygon of polygons) for (const ring of polygon) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export function hitTestRegion(regions: readonly Region[], x: number, y: number): string | null {
  const hits = regions.filter((region) => pointInRegion(region, x, y));
  hits.sort((a, b) => a.areaWorld - b.areaWorld);
  return hits[0]?.id ?? null;
}

export function pickRegion(regions: readonly Region[], x: number, y: number, tolerancePx: number, pxPerUnit: number): string | null {
  const hit = hitTestRegion(regions, x, y);
  const isSmall = (region: Region): boolean =>
    (region.bounds.maxX - region.bounds.minX) * pxPerUnit < 44 &&
    (region.bounds.maxY - region.bounds.minY) * pxPerUnit < 44;
  const exact = regions.find((region) => region.id === hit);
  const nearby = regions.filter((region) => {
    if (!isSmall(region)) return false;
    if (region.id === hit) return false;
    if (exact && !(region.bounds.minX >= exact.bounds.minX && region.bounds.maxX <= exact.bounds.maxX &&
      region.bounds.minY >= exact.bounds.minY && region.bounds.maxY <= exact.bounds.maxY)) return false;
    return region.polygons.some((polygon) => polygon.some((ring) => ring.some(([ax, ay], index) => {
      const [bx, by] = ring[(index + 1) % ring.length]!;
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
      return Math.hypot(x - ax - t * dx, y - ay - t * dy) * pxPerUnit <= tolerancePx;
    })));
  });
  nearby.sort((a, b) => a.areaWorld - b.areaWorld);
  return nearby[0]?.id ?? hit;
}

export function selectRegionDetails(id: string, startOblastId: string): { id: string; name: string; fieldCount: number; isStart: boolean } {
  const entry = Object.entries(counts).find(([key]) => key === id)?.[1];
  if (!entry) throw new Error(`MAP_REGION_UNKNOWN:${id}`);
  return { id, name: entry.name, fieldCount: entry.totalFields, isStart: id === startOblastId };
}

export function layoutLabels(
  regions: readonly Region[], view: MapView, pxPerUnit: number,
  options: { fontPx: number; gapPx: number; startOblastId?: string; selectedId?: string | null },
): Map<string, { x: number; y: number }> {
  const box = viewBoxOf(view);
  const occupied: { left: number; right: number; top: number; bottom: number }[] = [];
  const result = new Map<string, { x: number; y: number }>();
  const priority = (region: Region): number =>
    region.id === options.startOblastId ? 2 : region.id === options.selectedId ? 1 : 0;
  const ordered = [...regions].sort((a, b) => priority(b) - priority(a) || b.areaWorld - a.areaWorld);
  for (const region of ordered) {
    const left = Math.max(box.x, region.bounds.minX);
    const right = Math.min(box.x + box.width, region.bounds.maxX);
    const top = Math.max(box.y, region.bounds.minY);
    const bottom = Math.min(box.y + box.height, region.bounds.maxY);
    if (left >= right || top >= bottom) continue;
    const center = { x: (left + right) / 2, y: (top + bottom) / 2 };
    let anchor: { x: number; y: number } | null = pointInRegion(region, center.x, center.y) ? center : null;
    if (!anchor) {
      let nearest = Infinity;
      for (let row = 0; row < 7; row++) for (let col = 0; col < 7; col++) {
        const x = left + (col + 0.5) * (right - left) / 7;
        const y = top + (row + 0.5) * (bottom - top) / 7;
        const distance = (x - center.x) ** 2 + (y - center.y) ** 2;
        if (distance < nearest && pointInRegion(region, x, y)) {
          nearest = distance;
          anchor = { x, y };
        }
      }
    }
    if (!anchor) continue;
    const x = (anchor.x - box.x) * pxPerUnit;
    const y = (anchor.y - box.y) * pxPerUnit;
    const width = [...region.name].length * 0.6 * options.fontPx;
    const regionWidthPx = (region.bounds.maxX - region.bounds.minX) * pxPerUnit;
    const regionHeightPx = (region.bounds.maxY - region.bounds.minY) * pxPerUnit;
    if (priority(region) === 0 && (width + options.gapPx * 2 > regionWidthPx || 1.4 * options.fontPx > regionHeightPx)) continue;
    const candidate = { left: x - width / 2, right: x + width / 2, top: y - 1.1 * options.fontPx, bottom: y + 0.3 * options.fontPx };
    if (candidate.left < 0 || candidate.top < 0 || candidate.right > box.width * pxPerUnit || candidate.bottom > box.height * pxPerUnit) continue;
    if (occupied.some((other) => candidate.left < other.right + options.gapPx && candidate.right + options.gapPx > other.left &&
      candidate.top < other.bottom + options.gapPx && candidate.bottom + options.gapPx > other.top)) continue;
    occupied.push(candidate);
    result.set(region.id, anchor);
  }
  return result;
}
