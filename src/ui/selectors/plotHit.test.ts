import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectFieldCatalog } from '../../core/data/fieldCatalog/selectFieldCatalog';
import { projectMap } from '../panels/mapa/projection';
import { ukraineOblasts } from '../../data/geo/schema';
import { pickRegion } from './mapRegions';
import { selectRegionPlots } from './regionPlots';
import { selectNearestPlotPin, selectPlotTarget } from './plotHit';
import { isTap } from './mapView';

describe('hit-test областей та ділянок', () => {
  it('розпізнає область з допуском пальця', () => {
    const regions = projectMap(ukraineOblasts.features, []).regions;
    const region = regions.find((item) => item.id === 'UA-32')!;
    let found = false;
    for (let row = 1; row < 20 && !found; row++) {
      for (let col = 1; col < 20 && !found; col++) {
        const x = region.bounds.minX + col * (region.bounds.maxX - region.bounds.minX) / 20;
        const y = region.bounds.minY + row * (region.bounds.maxY - region.bounds.minY) / 20;
        found = pickRegion(regions, x, y, 22, 1) === 'UA-32';
      }
    }
    expect(found).toBe(true);
  });
  it('вибирає тільки видиму ціль і не плутає перетягування з дотиком', () => {
    const state = createInitialState(42, 'UA-32');
    const world = createInitialStateV40(42, 'UA-32');
    const plots = selectRegionPlots(state, world, selectFieldCatalog(state), 'UA-32').plots;
    expect(selectPlotTarget(plots[0]!.parcelId, plots)).toBe(plots[0]!.parcelId);
    expect(selectPlotTarget('not-visible', plots)).toBeNull();
    expect(isTap({ x: 10, y: 10 }, { x: 12, y: 12 })).toBe(true);
    expect(isTap({ x: 10, y: 10 }, { x: 50, y: 50 })).toBe(false);
  });

  it('обирає найближчий пін у межах дотику, надаючи пріоритет власним полям', () => {
    const pins = [
      { parcelId: 'far', x: 20, y: 0, mine: false },
      { parcelId: 'near', x: 10, y: 0, mine: false },
    ];
    expect(selectNearestPlotPin({ x: 0, y: 0 }, pins, 22)).toBe('near');
    expect(selectNearestPlotPin({ x: -13, y: 0 }, pins, 22)).toBeNull();
    expect(selectNearestPlotPin({ x: 0, y: 0 }, [...pins, { parcelId: 'mine', x: 21, y: 0, mine: true }], 22)).toBe('mine');
  });
});
