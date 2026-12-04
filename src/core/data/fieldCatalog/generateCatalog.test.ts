import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { ukraineOblasts } from '../../../data/geo/schema';
import { fieldInstanceSchema, fieldTiers, oblastCounts } from '../../../data/fields/schema';
import { generateCatalog } from './generateCatalog';
import { prepareGeometry } from './geometry';
import { fnv1a, mulberry32 } from './prng';

function pointInRing([x, y]: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

describe('каталог полів', () => {
  it('відтворює еталонний PRNG', () => {
    const random = mulberry32(fnv1a('sadyba-ua-v1:UA-05'));
    for (const expected of [0.7035436779, 0.1685691772, 0.0333151133, 0.5751265886, 0.0976603827]) {
      expect(Math.abs(random() - expected)).toBeLessThan(1e-9);
    }
  });
  it('виключає отвори й враховує окремі полігони', () => {
    const geometry = prepareGeometry({ id: 'UA-05', name: 'Тест', polygons: [
      [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], [[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]]],
      [[[5, 0], [6, 0], [6, 1], [5, 1], [5, 0]]],
    ] });
    expect(geometry.contains(0.5, 0.5)).toBe(true);
    expect(geometry.contains(2, 2)).toBe(false);
    expect(geometry.contains(5.5, 0.5)).toBe(true);
    expect(geometry.contains(4.5, 0.5)).toBe(false);
  });
  it('генерує швидко, детерміновано, з усіма інваріантами та золотим знімком', () => {
    const start = performance.now();
    const catalog = generateCatalog('sadyba-ua-v1', ukraineOblasts.features);
    const elapsed = performance.now() - start;
    console.info(`Генерація каталогу: ${elapsed.toFixed(2)} мс`);
    expect(elapsed).toBeLessThan(100);
    expect(generateCatalog('sadyba-ua-v1', ukraineOblasts.features)).toEqual(catalog);
    expect(generateCatalog('another-seed', ukraineOblasts.features)[0]?.anchor).not.toEqual(catalog[0]?.anchor);
    expect(() => generateCatalog('seed', ukraineOblasts.features.slice(1))).toThrow('FIELD_CATALOG_MISSING_REGION');
    expect(catalog).toHaveLength(1749);
    expect(new Set(catalog.map(({ id }) => id)).size).toBe(1749);
    const geometries = new Map(ukraineOblasts.features.map((region) => [region.id, region.polygons]));
    for (const [id, counts] of Object.entries(oblastCounts)) {
      const fields = catalog.filter((field) => field.oblastId === id);
      expect(fields).toHaveLength(counts.totalFields);
      for (const tier of fieldTiers) {
        expect(fields.filter((field) => field.tier === tier.id)).toHaveLength(counts.tierCounts[tier.id]);
      }
      for (const field of fields) {
        expect(field.id).toMatch(new RegExp(`^${id}-F\\d{4}$`));
        expect(fieldInstanceSchema.safeParse(field).success).toBe(true);
        const tier = fieldTiers.find((value) => value.id === field.tier)!;
        expect(field.areaHa).toBeGreaterThanOrEqual(tier.minHa);
        expect(field.areaHa).toBeLessThanOrEqual(tier.maxHa);
        const inside = geometries.get(id)!.some(([outer, ...holes]) => outer
          && pointInRing(field.anchor, outer) && !holes.some((hole) => pointInRing(field.anchor, hole)));
        expect(inside).toBe(true);
        expect(field.priceRef).not.toBeNull();
        expect(field.rentRef).not.toBeNull();
      }
    }
    expect(catalog.filter((field) => field.oblastId === 'UA-30')).toHaveLength(oblastCounts['UA-30']!.totalFields);
    expect(catalog.filter((field) => field.oblastId === 'UA-40')).toHaveLength(oblastCounts['UA-40']!.totalFields);
    const golden = Object.fromEntries(['UA-05', 'UA-21', 'UA-65'].map((id) => [
      id, catalog.filter((field) => field.oblastId === id).slice(0, 20).map(
        ({ id, tier, areaHa, shapeTemplateId, rotationDeg, mirror, soilZone }) =>
          ({ id, tier, areaHa, shapeTemplateId, rotationDeg, mirror, soilZone })),
    ]));
    expect(golden).toMatchSnapshot();
  });
});
