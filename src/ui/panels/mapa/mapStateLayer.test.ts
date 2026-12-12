import { describe, expect, it, vi } from 'vitest';
import { createInitialStateV40 } from '../../../core/initialStateV40';
import { selectMapState } from '../../selectors/mapState';
import { intersectsMapView, renderMapStateLayer } from './mapStateLayer';

describe('шар стану мапи', () => {
  it('відсікає невидимі об’єкти з урахуванням радіуса маркера', () => {
    const box = { x: 10, y: 20, width: 100, height: 50 };
    expect(intersectsMapView(5, 40, 5, box)).toBe(true);
    expect(intersectsMapView(4, 40, 5, box)).toBe(false);
    expect(intersectsMapView(60, 76, 5, box)).toBe(false);
    expect(intersectsMapView(60, 40, 0, box)).toBe(true);
  });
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

  it('показує штрихи лише для дощу та снігу', () => {
    vi.stubGlobal('window', { innerWidth: 1200, matchMedia: () => ({ matches: false }) });
    try {
      const model = selectMapState(createInitialStateV40());
      const weather = {
        kind: 'CLEAR' as const, tMaxC: 20, tMinC: 10, rainMm: 0,
        path: 'M0 0L10 0L10 10Z', bounds: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
      };
      const options = {
        model, fields: [], oblasts: [], accessibleOblasts: [],
        viewBox: { x: 0, y: 0, width: 1000, height: 640 },
        lod: 'OBLAST' as const, focusedOblastId: 'UA-32', yard: { x: 0, y: 0 },
      };
      expect(renderMapStateLayer({ ...options, selectedWeather: weather }).html).not.toContain('mapa-weather-strokes');
      expect(renderMapStateLayer({ ...options, selectedWeather: { ...weather, kind: 'RAIN' } }).html).toContain('mapa-weather-strokes');
      expect(renderMapStateLayer({ ...options, selectedWeather: { ...weather, kind: 'SNOW' } }).html).toContain('mapa-weather-strokes');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('оновлює шар при зміні видимих контурів і позначає роботу техніки', () => {
    const model = selectMapState(createInitialStateV40());
    const field = model.fields[0]!;
    const options = {
      model, oblasts: [], accessibleOblasts: [],
      viewBox: { x: 0, y: 0, width: 1000, height: 640 },
      lod: 'FARM' as const, focusedOblastId: null, selectedWeather: null, yard: { x: 0, y: 0 },
    };
    const visible = renderMapStateLayer({
      ...options,
      fields: [{ field, x: 10, y: 20, outlinePath: 'M0 0L4 0L4 4Z', workedPath: 'M0 0L2 0L2 2Z', machine: 'CONTRACTOR' }],
    });
    const hidden = renderMapStateLayer({ ...options, fields: [] });
    expect(visible.renderKey).not.toBe(hidden.renderKey);
    expect(visible.html).toContain('class="mapa-worked-path" d="M0 0L2 0L2 2Z"');
    expect(visible.html).toContain('aria-label="Працює підрядник"');
    expect(hidden.accessibilityHtml).toContain('data-map-object="field:FIELD-01"');
  });
});
