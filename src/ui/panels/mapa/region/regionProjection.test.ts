import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../../../core/initialState';
import { createInitialStateV40 } from '../../../../core/initialStateV40';
import { selectFieldCatalog } from '../../../../core/data/fieldCatalog/selectFieldCatalog';
import { ukraineOblasts } from '../../../../data/geo/schema';
import { selectRegionPlots } from '../../../selectors/regionPlots';
import { projectRegion } from './regionProjection';

describe('проєкція області', () => {
  it('вміщує ділянки та відображає контури в реальних метрах', () => {
    const state = createInitialState(42, 'UA-32');
    const stateV40 = createInitialStateV40(42, 'UA-32');
    const catalog = selectFieldCatalog(state);
    const plots = selectRegionPlots(state, stateV40, catalog, 'UA-32').plots;
    const region = ukraineOblasts.features.find((item) => item.id === 'UA-32')!;
    const projection = projectRegion(region, plots);
    expect(projection.path).toMatch(/^M/);
    expect(projection.neighbors.length).toBeGreaterThan(0);
    expect(projection.metersPerUnit).toBe(1);
    for (const plot of plots) {
      const [x, y] = projection.project(plot.anchor);
      expect(x).toBeGreaterThanOrEqual(projection.bounds.minX);
      expect(x).toBeLessThanOrEqual(projection.bounds.maxX);
      expect(y).toBeGreaterThanOrEqual(projection.bounds.minY);
      expect(y).toBeLessThanOrEqual(projection.bounds.maxY);
      const area = Math.abs(plot.shape.reduce((sum, [px, py], index) => {
        const [nx, ny] = plot.shape[(index + 1) % plot.shape.length]!;
        return sum + px * ny - nx * py;
      }, 0)) / 2;
      expect(Math.abs(area / (plot.areaHa * 10_000) - 1)).toBeLessThan(0.01);
    }
  });

  it('наближено зберігає відстань на широті області', () => {
    const region = ukraineOblasts.features.find((item) => item.id === 'UA-32')!;
    const projection = projectRegion(region, []);
    const a = projection.project([30, 50.5]);
    const b = projection.project([30, 50.6]);
    expect(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) / 11_119 - 1)).toBeLessThan(0.02);
  });
});
