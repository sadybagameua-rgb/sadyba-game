import { describe, expect, it } from 'vitest';
import { ukraineOblasts } from '../../../data/geo/schema';
import dnipro from '../../../data/geo/dnipro.json';
import { mercator, projectMap } from './projection';

describe('проєкція мапи', () => {
  it('зберігає напрямки та проєктує всі області й Дніпро', () => {
    expect(mercator([30, 50])[0]).toBeGreaterThan(mercator([29, 50])[0]);
    expect(mercator([30, 51])[1]).toBeLessThan(mercator([30, 50])[1]);
    const lines: [number, number][][] = dnipro.lines.map((line) => line.map(([x, y]) => [x!, y!]));
    const result = projectMap(ukraineOblasts.features, lines);
    expect(result.regions).toHaveLength(27);
    expect(new Set(result.regions.map(({ id }) => id)).size).toBe(27);
    expect(result.regions.every(({ path, label }) => path.startsWith('M') && path.includes('Z') && label.every(Number.isFinite))).toBe(true);
    expect(result.riverPath).toMatch(/^M/);
    expect(result.riverPath).not.toContain('NaN');
  });
  it('відхиляє порожні геодані', () => {
    expect(() => projectMap([], [])).toThrow('MAP_GEOMETRY_EMPTY');
  });
});
