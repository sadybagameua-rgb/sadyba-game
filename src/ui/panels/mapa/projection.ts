import type { UkraineOblast } from '../../../data/geo/schema';

type Point = readonly [number, number];
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export function mercator([longitude, latitude]: Point): Point {
  const radians = latitude * Math.PI / 180;
  return [longitude * Math.PI / 180, -Math.log(Math.tan(Math.PI / 4 + radians / 2))];
}

export function projectMap(regions: readonly UkraineOblast[], riverLines: readonly (readonly Point[])[]) {
  const projected = regions.map((region) => ({
    ...region,
    polygons: region.polygons.map((polygon) => polygon.map((ring) => ring.map(mercator))),
  }));
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const region of projected) for (const polygon of region.polygons) for (const ring of polygon) {
    for (const [x, y] of ring) {
      bounds.minX = Math.min(bounds.minX, x);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxY = Math.max(bounds.maxY, y);
    }
  }
  if (!Number.isFinite(bounds.minX) || bounds.maxX === bounds.minX || bounds.maxY === bounds.minY) {
    throw new Error('MAP_GEOMETRY_EMPTY');
  }
  const scale = Math.min(960 / (bounds.maxX - bounds.minX), 600 / (bounds.maxY - bounds.minY));
  const point = ([x, y]: Point): Point => [
    500 + (x - (bounds.minX + bounds.maxX) / 2) * scale,
    320 + (y - (bounds.minY + bounds.maxY) / 2) * scale,
  ];
  const path = (points: readonly Point[], closed: boolean): string => points.map((p, index) => {
    const [x, y] = point(p);
    return `${index ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join('') + (closed ? 'Z' : '');

  return {
    project: (lonLat: [number, number]): [number, number] => {
      const projectedPoint = point(mercator(lonLat));
      return [projectedPoint[0], projectedPoint[1]];
    },
    regions: projected.map((region) => {
      const rings = region.polygons.flatMap((polygon) => polygon);
      const largest = region.polygons.map((polygon) => polygon[0]).filter((ring): ring is Point[] => !!ring)
        .sort((a, b) => b.length - a.length)[0];
      if (!largest) throw new Error(`MAP_GEOMETRY_EMPTY:${region.id}`);
      const xs = largest.map(([x]) => x);
      const ys = largest.map(([, y]) => y);
      const polygons = region.polygons.map((polygon) => polygon.map((ring) => ring.map(point)));
      const worldRings = polygons.flatMap((polygon) => polygon);
      const allPoints = worldRings.flat();
      const areaWorld = Math.max(...worldRings.map((ring) => Math.abs(ring.reduce((area, [x, y], index) => {
        const next = ring[(index + 1) % ring.length]!;
        return area + x * next[1] - next[0] * y;
      }, 0)) / 2));
      return {
        id: region.id,
        name: region.name,
        path: rings.map((ring) => path(ring, true)).join(''),
        label: point([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]),
        polygons,
        areaWorld,
        bounds: {
          minX: Math.min(...allPoints.map(([x]) => x)),
          minY: Math.min(...allPoints.map(([, y]) => y)),
          maxX: Math.max(...allPoints.map(([x]) => x)),
          maxY: Math.max(...allPoints.map(([, y]) => y)),
        },
      };
    }),
    riverPath: riverLines.map((line) => path(line.map(mercator), false)).join(''),
  };
}
