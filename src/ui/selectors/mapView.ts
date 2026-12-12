export interface MapView { zoom: number; cx: number; cy: number }
export interface Point { x: number; y: number }
export type PointPair = readonly [Point, Point];
export interface MapRect { left: number; top: number; width: number; height: number }

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 8;
const WIDTH = 1000;
const HEIGHT = 640;

export interface MapInsets { top: number; right: number; bottom: number; left: number }

export function fullView(insets: MapInsets = { top: 0, right: 0, bottom: 0, left: 0 }): MapView {
  const zoom = Math.min(1,
    Math.max(MIN_ZOOM, (WIDTH - insets.left - insets.right) / WIDTH),
    Math.max(MIN_ZOOM, (HEIGHT - insets.top - insets.bottom) / HEIGHT));
  return clampView({
    zoom,
    cx: WIDTH / 2 + (insets.right - insets.left) / 2,
    cy: HEIGHT / 2 + (insets.bottom - insets.top) / 2,
  });
}

export function clampView(view: MapView): MapView {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom));
  const halfWidth = WIDTH / zoom / 2;
  const halfHeight = HEIGHT / zoom / 2;
  const minX = Math.min(halfWidth, WIDTH - halfWidth);
  const maxX = Math.max(halfWidth, WIDTH - halfWidth);
  const minY = Math.min(halfHeight, HEIGHT - halfHeight);
  const maxY = Math.max(halfHeight, HEIGHT - halfHeight);
  return {
    zoom,
    cx: Math.max(minX, Math.min(maxX, view.cx)),
    cy: Math.max(minY, Math.min(maxY, view.cy)),
  };
}

export function ensureVisible(view: MapView, regionBounds: MapRect, visibleRect: MapRect): MapView {
  const regionRight = regionBounds.left + regionBounds.width;
  const regionBottom = regionBounds.top + regionBounds.height;
  const visibleRight = visibleRect.left + visibleRect.width;
  const visibleBottom = visibleRect.top + visibleRect.height;
  let dx = 0;
  let dy = 0;
  if (regionBounds.left < visibleRect.left) dx = regionBounds.left - visibleRect.left;
  else if (regionRight > visibleRight) dx = regionRight - visibleRight;
  if (regionBounds.top < visibleRect.top) dy = regionBounds.top - visibleRect.top;
  else if (regionBottom > visibleBottom) dy = regionBottom - visibleBottom;
  return clampView({ ...view, cx: view.cx + dx, cy: view.cy + dy });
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

export function fitBounds(bounds: readonly MapRect[], fallback?: MapRect, insets: MapInsets = { top: 0, right: 0, bottom: 0, left: 0 }): MapView {
  const boxes = bounds.length ? bounds : fallback ? [fallback] : [];
  if (!boxes.length) return fullView(insets);
  const left = Math.min(...boxes.map((box) => box.left));
  const right = Math.max(...boxes.map((box) => box.left + box.width));
  const top = Math.min(...boxes.map((box) => box.top));
  const bottom = Math.max(...boxes.map((box) => box.top + box.height));
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
    (WIDTH - insets.left - insets.right) / (right - left + 64),
    (HEIGHT - insets.top - insets.bottom) / (bottom - top + 64)));
  return clampView({ zoom, cx: (left + right) / 2 + (insets.right - insets.left) / (2 * zoom),
    cy: (top + bottom) / 2 + (insets.bottom - insets.top) / (2 * zoom) });
}
