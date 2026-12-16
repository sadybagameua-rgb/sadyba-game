import { describe, expect, it } from 'vitest';
import { solarPosition } from './solar';

describe('положення сонця', () => {
  it.each([
    [172, 226, 1214],
    [355, 480, 960],
  ])('наближає схід і захід для Києва у день %i', (day, sunrise, sunset) => {
    // NOAA's sunrise convention is -0.833°; times here are local solar time.
    for (const minute of [sunrise, sunset]) {
      expect(solarPosition(50.45, day, minute).elevationDeg).toBeCloseTo(-0.833, 0);
    }
    expect(solarPosition(50.45, day, sunrise).azimuthDeg).toBeLessThan(180);
    expect(solarPosition(50.45, day, sunset).azimuthDeg).toBeGreaterThan(180);
  });

  it('показує сонце вище опівдні влітку та під горизонтом опівночі', () => {
    expect(solarPosition(50.45, 172, 720).elevationDeg)
      .toBeGreaterThan(solarPosition(50.45, 355, 720).elevationDeg);
    expect(solarPosition(50.45, 172, 0).elevationDeg).toBeLessThan(-6);
  });
});
