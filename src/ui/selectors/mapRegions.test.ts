import { describe, expect, it } from 'vitest';
import counts from '../../data/fields/counts.json';
import { ukraineOblasts } from '../../data/geo/schema';
import { projectMap } from '../panels/mapa/projection';
import { fullView, viewBoxOf, type MapView } from './mapView';
import { hitTestRegion, layoutLabels, pickRegion, pointInRegion, selectRegionDetails } from './mapRegions';

const regions = projectMap(ukraineOblasts.features, []).regions;

function expectValidLabels(labels: Map<string, { x: number; y: number }>, view: MapView, scale: number): void {
  const box = viewBoxOf(view);
  const rectangles = [...labels].map(([id, point]) => {
    const region = regions.find((item) => item.id === id)!;
    expect(pointInRegion(region, point.x, point.y)).toBe(true);
    const x = (point.x - box.x) * scale;
    const y = (point.y - box.y) * scale;
    const halfWidth = [...region.name].length * 0.6 * 12 / 2;
    const rect = { left: x - halfWidth, right: x + halfWidth, top: y - 1.1 * 12, bottom: y + 0.3 * 12 };
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.top).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(box.width * scale);
    expect(rect.bottom).toBeLessThanOrEqual(box.height * scale);
    return rect;
  });
  for (const [i, a] of rectangles.entries()) for (const b of rectangles.slice(i + 1)) {
    expect(a.left >= b.right + 2 || b.left >= a.right + 2 || a.top >= b.bottom + 2 || b.top >= a.bottom + 2).toBe(true);
  }
}

describe('селектори областей мапи', () => {
  it('розрізняє Київ, Київщину і море', () => {
    const kyiv = regions.find((region) => region.id === 'UA-30')!;
    expect(hitTestRegion(regions, ...kyiv.label)).toBe('UA-30');
    const oblast = regions.find((region) => region.id === 'UA-32')!;
    const hits: string[] = [];
    for (let x = oblast.bounds.minX; x <= oblast.bounds.maxX; x += 3) {
      for (let y = oblast.bounds.minY; y <= oblast.bounds.maxY; y += 3) {
        const hit = hitTestRegion(regions, x, y);
        if (hit) hits.push(hit);
      }
    }
    expect(hits).toContain('UA-32');
    expect(hitTestRegion(regions, 0, 0)).toBeNull();
  });

  it('читає дані кількості полів', () => {
    expect(Object.values(counts).reduce((sum, entry) => sum + entry.totalFields, 0)).toBe(1749);
    expect(selectRegionDetails('UA-30', 'UA-05')).toMatchObject({ fieldCount: 0, isStart: false });
    expect(selectRegionDetails('UA-05', 'UA-05').isStart).toBe(true);
  });

  it('виключає отвори й обирає менший полігон при перетині', () => {
    const region = regions[0]!;
    const square = (a: number, b: number): [number, number][] => [[a, a], [b, a], [b, b], [a, b], [a, a]];
    const outer = {
      ...region, id: 'outer', polygons: [[square(0, 100), square(40, 60)]],
      bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 }, areaWorld: 10000,
    };
    const inner = {
      ...region, id: 'inner', polygons: [[square(10, 30)]],
      bounds: { minX: 10, minY: 10, maxX: 30, maxY: 30 }, areaWorld: 400,
    };
    expect(hitTestRegion([outer, inner], 20, 20)).toBe('inner');
    expect(hitTestRegion([outer, inner], 50, 50)).toBeNull();
    expect(hitTestRegion([outer, inner], 70, 70)).toBe('outer');
  });

  it('допомагає вибрати невелике місто, не підміняючи далеку область', () => {
    const sevastopol = regions.find(({ id }) => id === 'UA-40')!;
    const scale = 342 / 1000;
    const x = (sevastopol.bounds.minX + sevastopol.bounds.maxX) / 2 + 10 / scale;
    const y = (sevastopol.bounds.minY + sevastopol.bounds.maxY) / 2;
    expect(pickRegion(regions, x, y, 22, scale)).toBe('UA-40');
    const large = regions.find(({ id }) => id === 'UA-05')!;
    const largeX = (large.bounds.minX + large.bounds.maxX) / 2;
    const largeY = (large.bounds.minY + large.bounds.maxY) / 2;
    expect(hitTestRegion(regions, largeX, largeY)).toBe('UA-05');
    expect(pickRegion(regions, largeX, largeY, 22, scale)).toBe('UA-05');
  });

  it('обирає Севастополь поряд із Кримом, але зберігає вибір центру Криму', () => {
    const sevastopol = regions.find(({ id }) => id === 'UA-40')!;
    const crimea = regions.find(({ id }) => id === 'UA-43')!;
    const scale = 342 / 1000;
    const x = (sevastopol.bounds.minX + sevastopol.bounds.maxX) / 2 + 10 / scale;
    const y = (sevastopol.bounds.minY + sevastopol.bounds.maxY) / 2;
    expect(hitTestRegion(regions, x, y)).toBe('UA-43');
    expect(pickRegion(regions, x, y, 22, scale)).toBe('UA-40');
    expect(hitTestRegion(regions, ...crimea.label)).toBe('UA-43');
    expect(pickRegion(regions, ...crimea.label, 22, scale)).toBe('UA-43');
  });

  it.each([342, 960])('розміщує підписи без накладень на ширині %i', (width) => {
    const fontPx = 12;
    const scale = width / 1000;
    const visible = layoutLabels(regions, fullView(), scale, { fontPx, gapPx: 2, startOblastId: 'UA-05' });
    expect(visible.has('UA-05')).toBe(true);
    expectValidLabels(visible, fullView(), scale);
  });

  it('підписує більшість значно видимих областей при zoom 4', () => {
    const view = { zoom: 4, cx: 500, cy: 320 };
    const box = viewBoxOf(view);
    const visibleArea = new Map<string, number>();
    for (const region of regions) {
      let samples = 0;
      for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) {
        if (pointInRegion(region, box.x + (x + 0.5) * box.width / 100, box.y + (y + 0.5) * box.height / 100)) samples++;
      }
      if (samples >= 400) visibleArea.set(region.id, samples);
    }
    expect(visibleArea.size).toBeGreaterThan(0);
    const labels = layoutLabels(regions, view, 960 / box.width, { fontPx: 12, gapPx: 2, startOblastId: 'UA-05' });
    expect([...visibleArea.keys()].filter((id) => labels.has(id)).length / visibleArea.size).toBeGreaterThanOrEqual(0.6);
    if (visibleArea.has('UA-05')) expect(labels.has('UA-05')).toBe(true);
    expectValidLabels(labels, view, 960 / box.width);
  });
});
