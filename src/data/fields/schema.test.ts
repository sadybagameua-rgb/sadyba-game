import { describe, expect, it } from 'vitest';
import { ukraineOblasts } from '../geo/schema';
import { fieldInstanceSchema, fieldOblasts, fieldTemplates, fieldTiers, oblastCounts } from './schema';

describe('дані каталогу полів', () => {
  it('містять усі географічні одиниці та 1749 полів', () => {
    const ids = ukraineOblasts.features.map(({ id }) => id).sort();
    expect(fieldOblasts.map(({ id }) => id).sort()).toEqual(ids);
    expect(Object.keys(oblastCounts).sort()).toEqual(ids);
    expect(Object.values(oblastCounts).reduce((sum, item) => sum + item.totalFields, 0)).toBe(1749);
    expect(fieldTiers.every(({ minHa, maxHa }) => minHa < maxHa)).toBe(true);
  });
  it('містять 34 контури одиничної площі', () => {
    expect(fieldTemplates).toHaveLength(34);
    for (const { points } of fieldTemplates) {
      const area = Math.abs(points.reduce((sum, point, index) => {
        const next = points[(index + 1) % points.length]!;
        return sum + point[0] * next[1] - next[0] * point[1];
      }, 0)) / 2;
      expect(area).toBeGreaterThanOrEqual(0.99);
      expect(area).toBeLessThanOrEqual(1.01);
    }
  });
  it('відхиляє ознаки недоступності в полі', () => {
    const field = { id: 'UA-05-F0042', oblastId: 'UA-05', tier: 'T1', areaHa: 3, shapeTemplateId: 'TPL-T1-01',
      rotationDeg: 0, mirror: false, anchor: [28, 49], soilZone: 'LS', cropSuitability: null,
      mode: 'free', fieldId: null, priceRef: null, rentRef: null };
    expect(fieldInstanceSchema.safeParse(field).success).toBe(true);
    expect(fieldInstanceSchema.safeParse({ ...field, availability: 'unavailable' }).success).toBe(false);
    expect(fieldInstanceSchema.safeParse({ ...field, locked: true }).success).toBe(false);
  });
});
