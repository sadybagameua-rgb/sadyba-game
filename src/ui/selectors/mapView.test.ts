import { describe, expect, it } from 'vitest';
import { clampView, ensureVisible, fullView, isTap, minimapToWorld, panByPixels, pinchView, scaleBar, screenToWorld, viewBoxOf, viewportRect, zoomAt } from './mapView';

describe('вид мапи', () => {
  it('обмежує масштаб і вікно межами світу', () => {
    expect(clampView({ zoom: 0.1, cx: -10, cy: 1000 })).toEqual({ zoom: 0.5, cx: 0, cy: 640 });
    expect(clampView({ zoom: 20, cx: -10, cy: 1000 })).toEqual({ zoom: 8, cx: 62.5, cy: 600 });
    expect(viewBoxOf(fullView())).toEqual({ x: 0, y: 0, width: 1000, height: 640 });
    expect(panByPixels({ zoom: 2, cx: 500, cy: 320 }, 10000, -10000, 1))
      .toEqual({ zoom: 2, cx: 250, cy: 480 });
  });

  it('залишає якір на місці, якщо межі світу не заважають', () => {
    const rect = { left: 0, top: 0, width: 1000, height: 640 };
    const anchor = screenToWorld(fullView(), rect, 600, 350);
    const zoomed = zoomAt(fullView(), 2, anchor);
    expect(screenToWorld(zoomed, rect, 600, 350)).toEqual(anchor);
    expect(zoomAt(zoomed, 100, anchor).zoom).toBe(8);
    expect(zoomAt(zoomed, 0.01, anchor).zoom).toBe(0.5);
  });

  it('масштабує жестом і відрізняє натискання від перетягування', () => {
    const points = [{ x: 450, y: 320 }, { x: 550, y: 320 }] as const;
    const now = [{ x: 400, y: 320 }, { x: 600, y: 320 }] as const;
    expect(pinchView({ view: fullView(), points }, now, { left: 0, top: 0, width: 1000, height: 640 }, 1).zoom).toBe(2);
    expect(isTap({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(true);
    expect(isTap({ x: 0, y: 0 }, { x: 7, y: 0 })).toBe(false);
  });

  it('вміщує мапу в безпечну область і зсуває вибрану область з-під аркуша', () => {
    expect(fullView({ top: 32, right: 120, bottom: 0, left: 80 })).toEqual({
      zoom: 0.8, cx: 520, cy: 304,
    });
    const view = { zoom: 2, cx: 500, cy: 320 };
    expect(ensureVisible(view, { left: 700, top: 280, width: 80, height: 80 }, { left: 0, top: 0, width: 650, height: 640 }))
      .toEqual({ zoom: 2, cx: 630, cy: 320 });
  });

  it('працює з довільним світом і рамкою мінікарти', () => {
    const world = { width: 4000, height: 2600, minZoom: 1, maxZoom: 20 };
    const view = clampView({ zoom: 2, cx: -100, cy: 10000 }, world);
    expect(view).toEqual({ zoom: 2, cx: 1000, cy: 1950 });
    expect(viewportRect(view, world)).toEqual({ left: 0, top: 1300, width: 2000, height: 1300 });
    expect(minimapToWorld({ x: 90, y: 70 }, { left: 10, top: 20, width: 160, height: 100 }, world))
      .toEqual({ x: 2000, y: 1300 });
    expect(viewBoxOf(fullView(undefined, world), world)).toEqual({ x: 0, y: 0, width: 4000, height: 2600 });
  });

  it('обирає читабельну довжину лінійки в межах доступної ширини', () => {
    for (const maxPx of [30, 80, 120]) {
      for (const pxPerUnit of [0.01, 0.1, 1, 10]) {
        const bar = scaleBar(1, pxPerUnit, maxPx);
        const power = 10 ** Math.floor(Math.log10(bar.meters));
        expect([1, 2, 5]).toContain(bar.meters / power);
        expect(bar.px).toBeLessThanOrEqual(maxPx);
      }
    }
    expect(scaleBar(1, 0.1, 120).label).toBe('1 км');
  });
});
