import { mapRouteHash, parseMapRoute, type MapRoute } from './mapRoute';

const session = `${Date.now()}-${Math.random()}`;
const key = 'sadybaMapHistory';

function changeHash(hash: string, replace: boolean, parent: string | null): void {
  const oldURL = window.location.href;
  const state = { ...window.history.state, [key]: { session, parent } };
  if (replace) window.history.replaceState(state, '', hash);
  else window.history.pushState(state, '', hash);
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href }));
}

export function navigateMapRoute(route: MapRoute): void {
  const target = mapRouteHash(route);
  if (window.location.hash === target) return;
  const previous = parseMapRoute(window.location.hash);
  if (previous.level === 'PLOT' && route.level === 'PLOT'
    && previous.oblastId === route.oblastId && previous.parcelId === route.parcelId) {
    const marker = window.history.state?.[key] as { session?: string; parent?: string | null } | undefined;
    changeHash(target, true, marker?.session === session ? marker.parent ?? null : null);
    return;
  }
  changeHash(target, false, window.location.hash);
}

export function backMapLevel(): void {
  const route = parseMapRoute(window.location.hash);
  if (route.level === 'COUNTRY') return;
  const parent = mapRouteHash(route.level === 'PLOT'
    ? { level: 'REGION', oblastId: route.oblastId } : { level: 'COUNTRY' });
  const marker = window.history.state?.[key] as { session?: string; parent?: string } | undefined;
  if (marker?.session === session && marker.parent === parent) window.history.back();
  else changeHash(parent, true, null);
}
