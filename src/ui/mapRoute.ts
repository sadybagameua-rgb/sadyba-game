import counts from '../data/fields/counts.json';

export type PlotTab = 'oglyad' | 'roboty' | 'finansy' | 'istoriia';
export type MapRoute =
  | { level: 'COUNTRY' }
  | { level: 'REGION'; oblastId: string }
  | { level: 'PLOT'; oblastId: string; parcelId: string; tab: PlotTab };

const COUNTRY: MapRoute = { level: 'COUNTRY' };
const tabs: readonly string[] = ['oglyad', 'roboty', 'finansy', 'istoriia'];

export function parseMapRoute(hash: string): MapRoute {
  const path = hash.split('?')[0]!;
  if (path === '#/mapa') return COUNTRY;
  const match = /^#\/mapa\/oblast\/(UA-\d{2})(?:\/dilyanka\/(UA-\d{2}-F\d{4})(?:\/([^/]+))?)?$/.exec(path);
  if (!match) return COUNTRY;
  const [, oblastId, parcelId, tab] = match;
  if (!oblastId || !Object.hasOwn(counts, oblastId)) return COUNTRY;
  if (!parcelId) return { level: 'REGION', oblastId };
  const count = counts[oblastId as keyof typeof counts].totalFields;
  const number = Number(parcelId.slice(-4));
  if (!parcelId.startsWith(`${oblastId}-F`) || number < 1 || number > count || (tab && !tabs.includes(tab))) {
    return COUNTRY;
  }
  return { level: 'PLOT', oblastId, parcelId, tab: (tab ?? 'oglyad') as PlotTab };
}

export function mapRouteHash(route: MapRoute): string {
  if (route.level === 'COUNTRY') return '#/mapa';
  const region = `#/mapa/oblast/${route.oblastId}`;
  if (route.level === 'REGION') return region;
  return `${region}/dilyanka/${route.parcelId}/${route.tab}`;
}
