import { describe, expect, it } from 'vitest';
import { renderMapPanel } from './MapPanel';
import { ukraineOblasts } from '../../../data/geo/schema';

describe('мапа України', () => {
  it('показує всі одиниці з назвами та доступним вибором', () => {
    const html = renderMapPanel();
    expect(html.match(/data-region=/g)).toHaveLength(27);
    expect(html.match(/data-label=/g)).toHaveLength(27);
    expect(html.match(/data-region-pick=/g)).toHaveLength(27);
    for (const region of ukraineOblasts.features) {
      expect(html).toContain(`aria-label="${region.name}"`);
      expect(html).toContain(`>${region.name}</text>`);
    }
    expect(html).toContain('class="mapa-river"');
    expect(html).toContain('data-map-control="reset"');
  });
});
