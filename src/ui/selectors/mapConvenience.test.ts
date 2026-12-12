import { describe, expect, it } from 'vitest';
import { fitBounds, viewBoxOf } from './mapView';
import { offsetYardPin, pickMapObject } from './mapHit';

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

  it('зсуває пін на край і вибирає найближчий видимий об’єкт', () => {
    const fields = [{ fieldId: 'field', x: 100, y: 100, radiusUnits: 20 }];
    const yard = { ...offsetYardPin({ x: 100, y: 100 }, fields, 0.8, 1), radiusUnits: 22 };
    expect(yard.x).toBe(168);
    const model = { fields: [], fieldTargets: fields, parcelTargets: [], regions: [], yard };
    expect(pickMapObject(model, { x: 110, y: 100 }, 1, 22)).toEqual({ kind: 'field', fieldId: 'field' });
    expect(pickMapObject(model, { x: 166, y: 100 }, 1, 22)).toEqual({ kind: 'yard' });
    expect(pickMapObject({ ...model, fieldTargets: [] }, { x: 100, y: 100 }, 1, 22)).toBeNull();
  });
});
