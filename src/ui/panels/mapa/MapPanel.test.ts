import { describe, expect, it } from 'vitest';
import { ukraineOblasts } from '../../../data/geo/schema';
import { createInitialState } from '../../../core/initialState';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { selectFieldCatalog } from '../../../core/data/fieldCatalog/selectFieldCatalog';
import { mapRouteHash } from '../../mapRoute';
import { selectCountryOblasts, selectRegionPlots } from '../../selectors/regionPlots';
import { renderCountryMap } from './CountryMapScreen';
import { workedPolygon } from './region/workedPolygon';

describe('мапа України', () => {
  it('показує всі одиниці з назвами та доступним вибором', () => {
    const html = renderCountryMap();
    expect(html.match(/data-region=/g)).toHaveLength(27);
    expect(html.match(/data-label=/g)).toHaveLength(27);
    expect(html.match(/data-country-region=/g)).toHaveLength(27);
    for (const region of ukraineOblasts.features) {
      expect(html).toContain(`aria-label="${region.name}"`);
      expect(html).toContain(`>${region.name}</text>`);
    }
    expect(html).toContain('class="mapa-river"');
    expect(html).toContain('data-country-control="reset"');
    expect(html).toContain('data-country-control="in"');
    expect(html).toContain('data-country-control="out"');
  });

  it('не захаращує рівень країни маркерами ділянок', () => {
    expect(renderCountryMap()).not.toContain('data-field-tier=');
    expect(renderCountryMap()).not.toContain('data-region-plot=');
  });

  it('відкриває область окремим маршрутом замість шухляди', () => {
    expect(renderCountryMap()).not.toContain('data-sheet="mapa"');
    expect(mapRouteHash({ level: 'REGION', oblastId: 'UA-32' })).toBe('#/mapa/oblast/UA-32');
  });

  it('має доступну кнопку господарства', () => {
    const html = renderCountryMap();
    expect(html).toContain('data-map-control="yard"');
    expect(html).toContain('>Господарство</button>');
  });

  it('залишає стартове поле доступним через область', () => {
    const state = createInitialState(42, 'UA-32');
    const world = createInitialStateV40(42, 'UA-32');
    const catalog = selectFieldCatalog(state);
    expect(selectCountryOblasts(state, world, catalog).find((item) => item.oblastId === 'UA-32')?.mineCount).toBe(1);
    expect(selectRegionPlots(state, world, catalog, 'UA-32').plots.some((plot) => plot.fieldId === 'FIELD-01')).toBe(true);
  });

  it('обмежує смугу роботи контуром і просуває її вздовж довшої сторони', () => {
    const rectangle = [[-1, -3], [1, -3], [1, 3], [-1, 3]] as const;
    expect(workedPolygon(rectangle, 0)).toEqual([]);
    expect(workedPolygon(rectangle, 1)).toEqual(rectangle);
    expect(workedPolygon(rectangle, 0.5)).toEqual([[-1, 0], [-1, -3], [1, -3], [1, 0]]);
  });

  it('позначає області з орендованими полями', () => {
    const state = createInitialState(42, 'UA-32');
    const world = createInitialStateV40(42, 'UA-32');
    world.fields[0]!.tenure = 'LEASED';
    const region = selectCountryOblasts(state, world, selectFieldCatalog(state)).find((item) => item.oblastId === 'UA-32');
    expect(region).toMatchObject({ status: 'MINE', mineCount: 1 });
  });
});
