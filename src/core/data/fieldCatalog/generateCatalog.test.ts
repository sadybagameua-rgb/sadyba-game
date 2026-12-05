import { performance } from 'node:perf_hooks';
import { beforeAll, describe, expect, it } from 'vitest';
import { ukraineOblasts } from '../../../data/geo/schema';
import { fieldOblasts, fieldInstanceSchema, fieldTiers, oblastCounts } from '../../../data/fields/schema';
import { generateCatalog } from './generateCatalog';
import { prepareGeometry } from './geometry';
import { fnv1a, mulberry32 } from './prng';

// Спільні CI-ранери можуть працювати повільніше за локальну машину.
const GENERATION_LIMIT_MS = process.env.CI ? 300 : 100;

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
  let catalog: ReturnType<typeof generateCatalog>;
  let generationMs: number;

  beforeAll(() => {
    catalog = generateCatalog('sadyba-ua-v1', ukraineOblasts.features);
    generationMs = Infinity;
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      generateCatalog('sadyba-ua-v1', ukraineOblasts.features);
      generationMs = Math.min(generationMs, performance.now() - start);
    }
  });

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

  it(`генерує повний каталог менш ніж за ${GENERATION_LIMIT_MS} мс`, () => {
    console.info(`Генерація каталогу: ${generationMs.toFixed(2)} мс`);
    expect(generationMs).toBeLessThan(GENERATION_LIMIT_MS);
  });

  it('генерує однаковий каталог для однакового seed і змінює координати для іншого', () => {
    expect(generateCatalog('sadyba-ua-v1', ukraineOblasts.features)).toEqual(catalog);
    expect(generateCatalog('another-seed', ukraineOblasts.features)[0]?.anchor).not.toEqual(catalog[0]?.anchor);
    expect(() => generateCatalog('seed', ukraineOblasts.features.slice(1))).toThrow('FIELD_CATALOG_MISSING_REGION');
  });

  it('відповідає лічильникам, межам тиру та геометрії', () => {
    const geometries = new Map(ukraineOblasts.features.map((region) => [region.id, region.polygons]));
    expect(catalog).toHaveLength(1749);
    expect(new Set(catalog.map(({ id }) => id)).size).toBe(1749);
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
        expect(field.anchor[0]).toBe(Math.round(field.anchor[0] * 10_000) / 10_000);
        expect(field.anchor[1]).toBe(Math.round(field.anchor[1] * 10_000) / 10_000);
        const inside = geometries.get(id)!.some(([outer, ...holes]) => outer
          && pointInRing(field.anchor, outer) && !holes.some((hole) => pointInRing(field.anchor, hole)));
        expect(inside).toBe(true);
        expect(field.priceRef).not.toBeNull();
        expect(field.rentRef).not.toBeNull();
      }
    }
    expect(catalog.filter((field) => field.oblastId === 'UA-30')).toHaveLength(oblastCounts['UA-30']!.totalFields);
    expect(catalog.filter((field) => field.oblastId === 'UA-40')).toHaveLength(oblastCounts['UA-40']!.totalFields);
  });

  it('калібрує середню площу кожного тиру області в межах 3 %', () => {
    for (const [oblastId, counts] of Object.entries(oblastCounts)) {
      for (const [tierId, target] of Object.entries(counts.tierMeanHaReal ?? {})) {
        const fields = catalog.filter((field) => field.oblastId === oblastId && field.tier === tierId);
        if (!fields.length || !target) continue;
        const mean = fields.reduce((sum, field) => sum + field.areaHa, 0) / fields.length;
        expect(Math.abs(mean / target - 1), `${oblastId} ${tierId}: ${mean} vs ${target}`).toBeLessThanOrEqual(0.03);
      }
    }
  });

  it('вибирає ґрунтову зону лише з ненульовими вагами області', () => {
    const weights = new Map(fieldOblasts.map((oblast) => [oblast.id, oblast.soilZones.weights]));
    for (const field of catalog) expect(weights.get(field.oblastId)?.[field.soilZone]).toBeGreaterThan(0);
  });

  it('розподіляє ґрунтові зони за вагами області в межах z ≤ 3', () => {
    for (const oblast of fieldOblasts) {
      const fields = catalog.filter((field) => field.oblastId === oblast.id);
      for (const [zone, weight] of Object.entries(oblast.soilZones.weights)) {
        const observed = fields.filter((field) => field.soilZone === zone).length;
        const expected = fields.length * weight;
        const standardDeviation = Math.sqrt(fields.length * weight * (1 - weight));
        if (standardDeviation === 0) {
          expect(observed, `${oblast.id} ${zone}`).toBe(expected);
          continue;
        }
        const z = Math.abs(observed - expected) / standardDeviation;
        expect(z, `${oblast.id} ${zone}: observed ${observed}, expected ${expected}`).toBeLessThanOrEqual(3);
      }
    }
  });

  it('збігається із золотим знімком перших 20 полів трьох областей', () => {
    const golden = Object.fromEntries(['UA-05', 'UA-21', 'UA-65'].map((id) => [
      id, catalog.filter((field) => field.oblastId === id).slice(0, 20).map(
        ({ id, tier, areaHa, shapeTemplateId, rotationDeg, mirror, soilZone, anchor }) =>
          ({ id, tier, areaHa, shapeTemplateId, rotationDeg, mirror, soilZone, anchor })),
    ]));
    expect(golden).toMatchSnapshot();
  });
});
