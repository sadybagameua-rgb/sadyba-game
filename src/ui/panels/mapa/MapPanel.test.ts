import { describe, expect, it } from 'vitest';
import { renderMapPanel, renderYardPin, workedPolygon } from './MapPanel';
import { ukraineOblasts } from '../../../data/geo/schema';
import { createInitialState } from '../../../core/initialState';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { projectV40ToV39 } from '../../../core/saveV40Migration';
import { selectFieldCatalog } from '../../../core/data/fieldCatalog/selectFieldCatalog';

describe('мапа України', () => {
  it('показує всі одиниці з назвами та доступним вибором', () => {
    const html = renderMapPanel();
    expect(html.match(/data-region=/g)).toHaveLength(27);
    expect(html.match(/data-label=/g)).toHaveLength(27);
    expect(html.match(/data-region-pick=/g)).toHaveLength(27);
    for (const region of ukraineOblasts.features) {
      expect(html).toContain(`aria-label="${region.name},`);
      expect(html).toContain(`>${region.name}</text>`);
    }
    expect(html).toContain('class="mapa-river"');
    expect(html).toContain('data-map-control="reset"');
    expect(html).toContain('data-map-control="zoom-in"');
    expect(html).toContain('data-map-control="zoom-out"');
    expect(html).toContain('data-map-legend-toggle');
    expect(html).toContain('data-map-sheet-host');
    expect(html).toContain('aria-describedby="mapa-keyboard-help"');
    expect(html).not.toContain('data-map-control="left"');
  });

  it('показує сім шарів маркерів для стартової та вибраної області', () => {
    const state = createInitialState(42, 'UA-05');
    const catalog = selectFieldCatalog(state);
    const countMarkerPoints = (html: string): number =>
      [...html.matchAll(/data-field-tier="T[1-7]" d="([^"]*)"/g)]
        .reduce((sum, match) => sum + (match[1]?.match(/M/g)?.length ?? 0), 0);
    const startOnly = renderMapPanel({ state, startOblastId: 'UA-05' });
    expect(startOnly.match(/data-field-tier=/g)).toHaveLength(7);
    expect(countMarkerPoints(startOnly)).toBe(catalog.filter(({ oblastId }) => oblastId === 'UA-05').length);
    const selected = renderMapPanel({ state, startOblastId: 'UA-05', selectedOblastId: 'UA-46' });
    expect(countMarkerPoints(selected)).toBe(catalog.filter(({ oblastId }) => oblastId === 'UA-05' || oblastId === 'UA-46').length);
    expect(selected).toContain('Вінницька · 89');
  });

  it('показує аркуш лише для вибраної області й плаваюче керування', () => {
    const state = createInitialState(42, 'UA-32');
    const unselected = renderMapPanel({ state, startOblastId: 'UA-32', selectedOblastId: null });
    const selected = renderMapPanel({ state, startOblastId: 'UA-32', selectedOblastId: 'UA-32' });
    expect(unselected).not.toContain('data-sheet="mapa"');
    expect(selected).toContain('data-sheet="mapa"');
    expect(selected).toContain('Стартова область');
    expect(selected).toContain('data-map-legend-toggle');
    expect(selected).toContain('aria-label="Уся країна"');
  });

  it('показує доступний пін і лічильник причин уваги', () => {
    const html = renderYardPin({
      oblastId: 'UA-32', anchor: [30.5, 50.4], label: 'Господарство',
      attention: 1, hints: ['Є непроданий урожай'],
    });
    expect(html).toContain('data-yard-pin');
    expect(html).toContain('role="button" tabindex="0"');
    expect(html).toContain('aria-label="Господарство. Є непроданий урожай"');
    expect(html).toContain('class="mapa-yard-attention"');
    expect(html).toContain('>1</text>');
  });

  it('залишає стартове поле доступним на рівні країни', () => {
    const stateV40 = createInitialStateV40();
    const html = renderMapPanel({ state: projectV40ToV39(stateV40), stateV40 });
    expect(html).not.toContain('data-map-owned-field="FIELD-01"');
    expect(html).toContain('data-map-object="field:FIELD-01"');
  });

  it('обмежує смугу роботи контуром і просуває її вздовж довшої сторони', () => {
    const rectangle = [[-1, -3], [1, -3], [1, 3], [-1, 3]] as const;
    expect(workedPolygon(rectangle, 0)).toEqual([]);
    expect(workedPolygon(rectangle, 1)).toEqual(rectangle);
    expect(workedPolygon(rectangle, 0.5)).toEqual([[-1, 0], [-1, -3], [1, -3], [1, 0]]);
  });

  it('позначає області з орендованими полями', () => {
    const stateV40 = createInitialStateV40();
    stateV40.fields[0]!.tenure = 'LEASED';
    const html = renderMapPanel({ state: projectV40ToV39(stateV40), stateV40 });
    expect(html).toContain('data-region="UA-32" data-start="true" data-owned="true"');
  });
});
