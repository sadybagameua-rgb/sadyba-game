import { describe, expect, it } from 'vitest';
import { cameraPosition, clampOrbit, DEFAULT_ORBIT, orbitByPixels, rotateStep, zoomOrbit } from './orbitCamera';

describe('орбітальна камера', () => {
  it('обмежує відстань і висоту та нормалізує азимут', () => {
    const orbit = clampOrbit({ azimuth: 7 * Math.PI, elevation: 3, distance: 100 }, 2);
    expect(orbit.azimuth).toBeCloseTo(Math.PI);
    expect(orbit.elevation).toBe(1.45);
    expect(orbit.distance).toBe(10);
    expect(clampOrbit({ ...orbit, elevation: -1, distance: 0 }, 2)).toMatchObject({ elevation: 0.1, distance: 3.2 });
  });
  it('обертає, масштабує і зберігає відстань до початку', () => {
    expect(rotateStep(rotateStep(DEFAULT_ORBIT, 1), -1).azimuth).toBeCloseTo(DEFAULT_ORBIT.azimuth);
    expect(orbitByPixels(DEFAULT_ORBIT, 200, 200).elevation).toBeCloseTo(DEFAULT_ORBIT.elevation + 1);
    const orbit = clampOrbit(zoomOrbit(DEFAULT_ORBIT, 0.01), 2);
    expect(orbit.distance).toBe(3.2);
    expect(Math.hypot(...cameraPosition(orbit))).toBeCloseTo(orbit.distance);
  });
});
