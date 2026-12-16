import { ukraineOblasts, type UkraineOblast } from '../../../../data/geo/schema';

type Coordinate = readonly [number, number];
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
const EARTH_RADIUS_METERS = 6_371_000;

function boundsOf(points: readonly Coordinate[]): Bounds {
  if (!points.length) throw new Error('REGION_GEOMETRY_EMPTY');
  return points.reduce((bounds, [x, y]) => ({
    minX: Math.min(bounds.minX, x), minY: Math.min(bounds.minY, y),
    maxX: Math.max(bounds.maxX, x), maxY: Math.max(bounds.maxY, y),
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
}

export function projectRegion(oblast: UkraineOblast, catalogPlots: readonly { anchor: Coordinate }[]) {
  const coordinates = oblast.polygons.flatMap((polygon) => polygon.flatMap((ring) => ring));
  const geographicBounds = boundsOf(coordinates);
  const latitude = (geographicBounds.minY + geographicBounds.maxY) / 2 * Math.PI / 180;
  // Mercator's scale factor at the region's central latitude makes world units metres.
  const scale = EARTH_RADIUS_METERS * Math.cos(latitude);
  const rawProject = ([lon, lat]: Coordinate): [number, number] => [
    lon * Math.PI / 180 * scale,
    -Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * scale,
  ];
  const rawBounds = boundsOf([...coordinates, ...catalogPlots.map((plot) => plot.anchor)].map(rawProject));
  const padding = Math.max(rawBounds.maxX - rawBounds.minX, rawBounds.maxY - rawBounds.minY) * 0.05;
  const originX = rawBounds.minX - padding;
  const originY = rawBounds.minY - padding;
  const bounds = {
    minX: 0, minY: 0,
    maxX: rawBounds.maxX - rawBounds.minX + padding * 2,
    maxY: rawBounds.maxY - rawBounds.minY + padding * 2,
  };
  const project = (point: Coordinate): [number, number] => {
    const [x, y] = rawProject(point);
    return [x - originX, y - originY];
  };
  const pathFor = (region: UkraineOblast): string => region.polygons.flatMap((polygon) => polygon.map((ring) =>
    ring.map((point, index) => {
      const [x, y] = project(point);
      return `${index ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join('') + 'Z')).join('');
  const neighbors = ukraineOblasts.features.filter((other) => {
    if (other.id === oblast.id) return false;
    const otherBounds = boundsOf(other.polygons.flatMap((polygon) => polygon.flatMap((ring) => ring)));
    return otherBounds.minX <= geographicBounds.maxX && otherBounds.maxX >= geographicBounds.minX
      && otherBounds.minY <= geographicBounds.maxY && otherBounds.maxY >= geographicBounds.minY;
  }).map((other) => ({ id: other.id, path: pathFor(other) }));
  return { path: pathFor(oblast), neighbors, bounds, metersPerUnit: 1, project };
}
