import { describe, expect, it } from 'vitest';
import counts from '../../data/fields/counts.json';
import { ukraineOblasts } from '../../data/geo/schema';
import { projectMap } from '../panels/mapa/projection';
import { fullView } from './mapView';
import { hitTestRegion, layoutLabels, selectRegionDetails } from './mapRegions';

const regions = projectMap(ukraineOblasts.features, []).regions;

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

  it.each([342, 960])('розміщує підписи без накладень на ширині %i', (width) => {
    const fontPx = 12;
    const scale = width / 1000;
    const visible = layoutLabels(regions, fullView(), scale, { fontPx, gapPx: 2, startOblastId: 'UA-05' });
    expect(visible).toContain('UA-05');
    const chosen = regions.filter(({ id }) => visible.includes(id));
    for (const [i, a] of chosen.entries()) for (const b of chosen.slice(i + 1)) {
      const horizontal = Math.abs(a.label[0] - b.label[0]) * scale;
      const vertical = Math.abs(a.label[1] - b.label[1]) * scale;
      expect(horizontal >= (a.name.length + b.name.length) * 0.3 * fontPx + 2 || vertical >= fontPx + 2).toBe(true);
    }
  });

  it('показує більше близьких підписів при збільшенні', () => {
    const first = regions[0]!;
    const second = regions[1]!;
    const nearby = [
      { ...first, name: 'А', label: [495, 320] as const },
      { ...second, name: 'Б', label: [505, 320] as const },
    ];
    const options = { fontPx: 12, gapPx: 2, startOblastId: first.id };
    const scale = 342 / 1000;
    const initial = layoutLabels(nearby, fullView(), scale, options);
    const zoomed = layoutLabels(nearby, { zoom: 4, cx: 500, cy: 320 }, scale * 4, options);
    expect(initial).toContain(first.id);
    expect(zoomed.length).toBeGreaterThan(initial.length);
  });
});
