import { describe, expect, it } from 'vitest';
import { fitBounds, viewBoxOf } from './mapView';
import { renderCountryMap } from '../panels/mapa/CountryMapScreen';

describe('мої поля й видимий вибір', () => {
  it('вміщує всі поля, одне поле збільшує, без полів бере область', () => {
    const bounds = [{ left: 100, top: 100, width: 40, height: 40 }, { left: 800, top: 500, width: 40, height: 40 }];
    const box = viewBoxOf(fitBounds(bounds));
    for (const field of bounds) {
      expect(box.x).toBeLessThanOrEqual(field.left);
      expect(box.x + box.width).toBeGreaterThanOrEqual(field.left + field.width);
      expect(box.y).toBeLessThanOrEqual(field.top);
      expect(box.y + box.height).toBeGreaterThanOrEqual(field.top + field.height);
    }
    expect(fitBounds([bounds[0]!]).zoom).toBeGreaterThan(fitBounds(bounds).zoom);
    expect(fitBounds([], bounds[0])).toEqual(fitBounds([bounds[0]!]));
  });

  it('відкриває господарство окремою кнопкою, що не перекриває поля', () => {
    const html = renderCountryMap();
    expect(html).toContain('data-map-control="yard"');
    expect(html).not.toContain('data-yard-pin');
  });
});
