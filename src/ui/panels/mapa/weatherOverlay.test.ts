import { describe, expect, it } from 'vitest';
import { renderWeatherOverlay } from './weatherOverlay';
import { renderCountryMap } from './CountryMapScreen';

describe('погода й освітлення мапи', () => {
  const weather = {
    kind: 'CLEAR' as const, path: 'M0 0L10 0L10 10Z',
    bounds: { minX: 0, minY: 0, maxX: 10, maxY: 10 },
  };
  it('показує штрихи лише для дощу та снігу', () => {
    expect(renderWeatherOverlay(weather, false, true)).toBe('');
    expect(renderWeatherOverlay({ ...weather, kind: 'RAIN' }, false, true)).toContain('mapa-weather-strokes');
    expect(renderWeatherOverlay({ ...weather, kind: 'SNOW' }, false, true)).toContain('mapa-weather-strokes');
  });
  it('вимикає штрихи на малих екранах і за зменшеного руху', () => {
    expect(renderWeatherOverlay({ ...weather, kind: 'RAIN' }, true, true)).toBe('');
    expect(renderWeatherOverlay({ ...weather, kind: 'RAIN' }, false, false)).toBe('');
  });
  it('зберігає окремий шар освітлення та доступні області', () => {
    const html = renderCountryMap();
    expect(html).toContain('class="mapa-tint"');
    expect(html).toContain('data-country-region="UA-32"');
    expect(html).toContain('data-map-control="yard"');
    expect(html).not.toMatch(/#[\da-f]{3,8}\b/i);
  });
});
