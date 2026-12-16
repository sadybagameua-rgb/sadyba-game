import { startOblastIds } from '../core/data/fieldCatalog/catalogState';
import type { MapView } from './selectors/mapView';

const KEY = 'sadyba.ui.regionViews';
type ViewStorage = Pick<Storage, 'getItem' | 'setItem'>;
const validOblasts: ReadonlySet<string> = new Set(startOblastIds);

function isView(value: unknown): value is MapView {
  if (!value || typeof value !== 'object') return false;
  const view = value as Partial<MapView>;
  return typeof view.zoom === 'number' && Number.isFinite(view.zoom) && view.zoom > 0
    && typeof view.cx === 'number' && Number.isFinite(view.cx)
    && typeof view.cy === 'number' && Number.isFinite(view.cy);
}

export function createMapViewMemory(storage: ViewStorage | null) {
  const views = new Map<string, MapView>();
  if (storage) {
    try {
      const raw = storage.getItem(KEY);
      if (raw !== null) {
        const data: unknown = JSON.parse(raw);
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          for (const [id, value] of Object.entries(data)) {
            if (validOblasts.has(id) && isView(value)) views.set(id, { zoom: value.zoom, cx: value.cx, cy: value.cy });
          }
        }
      }
    } catch (error) {
      console.warn('Не вдалося прочитати збережений вигляд мапи:', error);
    }
  }
  return {
    get(oblastId: string): MapView | undefined {
      const view = views.get(oblastId);
      return view ? { ...view } : undefined;
    },
    set(oblastId: string, view: MapView): void {
      if (!validOblasts.has(oblastId) || !isView(view)) throw new Error('MAP_VIEW_MEMORY_INVALID');
      views.set(oblastId, { ...view });
      if (!storage) return;
      try {
        storage.setItem(KEY, JSON.stringify(Object.fromEntries(views)));
      } catch (error) {
        console.warn('Не вдалося зберегти вигляд мапи:', error);
      }
    },
  };
}

export const regionViewMemory = createMapViewMemory(typeof localStorage === 'undefined' ? null : localStorage);
