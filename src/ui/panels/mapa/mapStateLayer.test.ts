import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { selectMapState } from '../../selectors/mapState';
import { renderMapStateLayer } from './mapStateLayer';

describe('шар стану мапи', () => {
  it('рендерить класи фаз, чип області, підсвітку часу й доступний список', () => {
    const model = selectMapState(createInitialStateV40());
    const field = model.fields[0]!;
    const oblast = model.oblasts[0]!;
    const layer = renderMapStateLayer({
      model,
      fields: [{ field, x: 120, y: 80, outlinePath: 'M1 2L3 4Z' }],
      oblasts: [{ oblast, x: 150, y: 90 }],
      accessibleOblasts: [{ oblastId: oblast.oblastId, name: oblast.name }],
      viewBox: { x: 0, y: 0, width: 1000, height: 640 },
      lod: 'FARM', focusedOblastId: oblast.oblastId,
      selectedWeather: null, yard: { x: 130, y: 90 },
    });
    expect(layer.html).toContain('class="mapa-state"');
    expect(layer.html).toContain('class="mapa-tint"');
    expect(layer.html.indexOf('class="mapa-tint"')).toBeLessThan(layer.html.indexOf('class="mapa-phase-path"'));
    expect(layer.html).toContain('data-phase="UNRENTED"');
    expect(layer.html).toContain('data-map-oblast-chip="UA-32"');
    expect(layer.html).not.toMatch(/#[\da-f]{3,8}\b/i);
    expect(layer.accessibilityHtml).toContain('data-map-objects');
    expect(layer.accessibilityHtml).toContain('data-map-object="field:FIELD-01"');
    expect(layer.accessibilityHtml).toContain('data-map-object="oblast:UA-32"');
    expect(layer.accessibilityHtml).toContain('data-map-object="yard"');
  });
});
