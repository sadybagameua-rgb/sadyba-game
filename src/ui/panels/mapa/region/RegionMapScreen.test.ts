import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../../../core/initialState';
import { createInitialStateV40 } from '../../../../core/initialStateV40';
import { selectFieldCatalog } from '../../../../core/data/fieldCatalog/selectFieldCatalog';
import { ukraineOblasts } from '../../../../data/geo/schema';
import { selectRegionPlots } from '../../../selectors/regionPlots';
import { projectRegion } from './regionProjection';
import { renderRegionPlots } from './RegionMapScreen';

describe('карта ділянок області', () => {
  it('малює лише відібрані ділянки й цілі дотику для них', () => {
    const state = createInitialState(42, 'UA-32');
    const stateV40 = createInitialStateV40(42, 'UA-32');
    const catalog = selectFieldCatalog(state);
    const { plots } = selectRegionPlots(state, stateV40, catalog, 'UA-32');
    const region = ukraineOblasts.features.find((item) => item.id === 'UA-32')!;
    const projection = projectRegion(region, plots);
    const html = renderRegionPlots(plots, projection.project, { labelWidth: 168, labelHeight: 38, labelGap: 4, pinRadius: 22 });
    expect(html.match(/data-region-plot=/g)).toHaveLength(plots.length);
    expect(html.match(/data-plot-pin-target r="22"/g)).toHaveLength(plots.length);
    expect(renderRegionPlots([], projection.project, { labelWidth: 168, labelHeight: 38, labelGap: 4, pinRadius: 22 })).toBe('');
  });
});
