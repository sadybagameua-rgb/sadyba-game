import { describe, expect, it } from 'vitest';
import { getSectionFromHash } from './router';

describe('маршрути розділів', () => {
  it('відкриває «Двір» за замовчуванням і для невідомих маршрутів', () => {
    expect(getSectionFromHash('')).toBe('dvir');
    expect(getSectionFromHash('#/unknown')).toBe('dvir');
  });

  it('розпізнає розділ і підмаршрут', () => {
    expect(getSectionFromHash('#/polya')).toBe('polya');
    expect(getSectionFromHash('#/polya/robots')).toBe('polya');
    expect(getSectionFromHash('#/mapa')).toBe('mapa');
    expect(getSectionFromHash('#/roslyny')).toBe('roslyny');
    expect(getSectionFromHash('#/pratsivnyky')).toBe('pratsivnyky');
    expect(getSectionFromHash('#/pratsivnyky/naimannia')).toBe('pratsivnyky');
  });
});
