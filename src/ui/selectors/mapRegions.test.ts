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
    const zoomed = layoutLabels(regions, { zoom: 2, cx: 500, cy: 320 }, scale * 2, { fontPx, gapPx: 2, startOblastId: 'UA-05' });
    expect(zoomed.length).toBeGreaterThan(visible.length);
  });
});
