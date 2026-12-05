export interface MapView { zoom: number; cx: number; cy: number }
export interface Point { x: number; y: number }
export type PointPair = readonly [Point, Point];
export interface MapRect { left: number; top: number; width: number; height: number }

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
const WIDTH = 1000;
const HEIGHT = 640;

export function fullView(): MapView {
  return { zoom: 1, cx: WIDTH / 2, cy: HEIGHT / 2 };
}

export function clampView(view: MapView): MapView {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom));
  const halfWidth = WIDTH / zoom / 2;
  const halfHeight = HEIGHT / zoom / 2;
  return {
    zoom,
    cx: Math.max(halfWidth, Math.min(WIDTH - halfWidth, view.cx)),
    cy: Math.max(halfHeight, Math.min(HEIGHT - halfHeight, view.cy)),
  };
}

export function viewBoxOf(view: MapView): { x: number; y: number; width: number; height: number } {
  const { zoom, cx, cy } = clampView(view);
  const width = WIDTH / zoom;
  const height = HEIGHT / zoom;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

export function zoomAt(view: MapView, factor: number, anchorWorld: Point): MapView {
  const current = clampView(view);
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, current.zoom * factor));
  const ratio = current.zoom / zoom;
  return clampView({
    zoom,
    cx: anchorWorld.x + (current.cx - anchorWorld.x) * ratio,
    cy: anchorWorld.y + (current.cy - anchorWorld.y) * ratio,
  });
}

export function panByPixels(view: MapView, dx: number, dy: number, pxPerUnit: number): MapView {
  return clampView({ ...view, cx: view.cx - dx / pxPerUnit, cy: view.cy - dy / pxPerUnit });
}

export function screenToWorld(view: MapView, rect: MapRect, clientX: number, clientY: number): Point {
  const box = viewBoxOf(view);
  const scale = Math.min(rect.width / box.width, rect.height / box.height);
  const left = rect.left + (rect.width - box.width * scale) / 2;
  const top = rect.top + (rect.height - box.height * scale) / 2;
  return { x: box.x + (clientX - left) / scale, y: box.y + (clientY - top) / scale };
}

export function pinchView(start: { view: MapView; points: PointPair }, now: PointPair, rect: MapRect, pxPerUnit: number): MapView {
  const midpoint = (points: PointPair): Point => ({
    x: (points[0].x + points[1].x) / 2,
    y: (points[0].y + points[1].y) / 2,
  });
  const distance = (points: PointPair): number =>
    Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  const before = midpoint(start.points);
  const after = midpoint(now);
  const initialDistance = distance(start.points);
  if (initialDistance === 0) return clampView(start.view);
  const anchor = screenToWorld(start.view, rect, before.x, before.y);
  const zoomed = zoomAt(start.view, distance(now) / initialDistance, anchor);
  return panByPixels(zoomed, after.x - before.x, after.y - before.y, pxPerUnit * zoomed.zoom / start.view.zoom);
}

export function isTap(down: Point, up: Point, thresholdPx = 6): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= thresholdPx;
}
