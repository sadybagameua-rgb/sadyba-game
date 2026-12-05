import { describe, expect, it } from 'vitest';
import { machineryCatalog } from '../../data/catalog';
import { machineModelSpec } from './machineModel';

describe('процедурні моделі техніки', () => {
  it('вміщує всі частини тридцяти моделей у радіус і відтворюється детерміновано', () => {
    const minimum = { tractor: 8, harvester: 8, implement: 3, truck: 8, loader: 7, other: 3 };
    expect(machineryCatalog).toHaveLength(30);
    for (const def of machineryCatalog) {
      const spec = machineModelSpec(def.id);
      expect(spec).toEqual(machineModelSpec(def.id));
      expect(spec.parts.length).toBeGreaterThanOrEqual(minimum[spec.kind]);
      expect(spec.boundingRadius).toBeGreaterThan(0);
      for (const part of spec.parts) {
        const [x, y, z] = part.position;
        const farthest = part.shape === 'box'
          ? Math.hypot(...part.size.map((size, index) => Math.abs(part.position[index]!) + size / 2))
          : part.axis === 'x' ? Math.hypot(Math.abs(x) + part.length / 2, Math.hypot(y, z) + part.radius)
            : Math.hypot(Math.abs(z) + part.length / 2, Math.hypot(x, y) + part.radius);
        const dimensions = part.shape === 'box' ? part.size : [part.radius, part.length];
        expect(dimensions.every((value) => Number.isFinite(value) && value > 0)).toBe(true);
        expect(farthest * spec.scale).toBeLessThanOrEqual(spec.boundingRadius + 1e-10);
        if (part.role === 'wheel') expect(part.shape).toBe('cylinder');
      }
    }
    expect(machineModelSpec('M-05').scale).toBeGreaterThan(machineModelSpec('M-01').scale);
    expect(machineModelSpec('M-17').parts).not.toEqual(machineModelSpec('M-11').parts);
  });
});
