import { describe, expect, it } from 'vitest';
import { fnv1a, mulberry32 as catalogMulberry32 } from './data/fieldCatalog/prng';
import { gaussian01, hash32, mulberry32, uniform01 } from './random';

describe('детермінована випадковість', () => {
  it('відповідає генератору каталогу', () => {
    for (const key of ['', 'seed', 'село', 'UA-32:2026-03-01', '😀']) {
      expect(hash32(key)).toBe(fnv1a(key));
    }
    for (const seed of [0, 1, 20260301]) {
      const actual = mulberry32(seed);
      const reference = catalogMulberry32(seed);
      for (let i = 0; i < 10; i += 1) expect(actual()).toBe(reference());
    }
  });

  it('має рівномірний та нормальний розподіли і повторювані значення', () => {
    let uniformSum = 0;
    let gaussianSum = 0;
    let gaussianSquares = 0;
    for (let i = 0; i < 20_000; i += 1) {
      const key = `sample:${i}`;
      const normal = gaussian01(key);
      expect(normal).toBe(gaussian01(key));
      gaussianSum += normal;
      gaussianSquares += normal * normal;
      if (i < 10_000) {
        const uniform = uniform01(key);
        expect(uniform).toBeGreaterThanOrEqual(0);
        expect(uniform).toBeLessThan(1);
        expect(uniform).toBe(uniform01(key));
        uniformSum += uniform;
      }
    }
    const mean = gaussianSum / 20_000;
    expect(Math.abs(uniformSum / 10_000 - 0.5)).toBeLessThan(0.02);
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(Math.sqrt(gaussianSquares / 20_000 - mean * mean) - 1)).toBeLessThan(0.03);
  });
});
