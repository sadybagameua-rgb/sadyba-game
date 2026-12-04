import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ukraineOblasts, ukraineOblastsSchema } from './schema';

describe('географія України', () => {
  it('містить усі 27 рівноправних одиниць за кодами ISO', () => {
    expect(ukraineOblasts.features.map((item) => item.id)).toEqual([
      'UA-05', 'UA-07', 'UA-09', 'UA-12', 'UA-14', 'UA-18', 'UA-21', 'UA-23', 'UA-26',
      'UA-30', 'UA-32', 'UA-35', 'UA-40', 'UA-43', 'UA-46', 'UA-48', 'UA-51', 'UA-53',
      'UA-56', 'UA-59', 'UA-61', 'UA-63', 'UA-65', 'UA-68', 'UA-71', 'UA-74', 'UA-77',
    ]);
    expect(new Set(ukraineOblasts.features.map((item) => item.id)).size).toBe(27);
    expect(JSON.stringify(ukraineOblasts)).not.toMatch(/окупован|недоступн/i);
    expect(ukraineOblastsSchema.safeParse({
      ...ukraineOblasts, features: ukraineOblasts.features.map((item, index) => index ? item : { ...item, status: 'unavailable' }),
    }).success).toBe(false);
  });

  it('зберігає спрощені замкнені полігони до 300 КБ', () => {
    const file = readFileSync(new URL('./ukraine-oblasts.json', import.meta.url));
    expect(file.byteLength).toBeLessThanOrEqual(300 * 1024);
    expect(ukraineOblasts.features.every((feature) => feature.polygons.length > 0)).toBe(true);
  });
});
