import { describe, expect, it } from 'vitest';
import { getSadybaTab, getSectionFromHash, resolveLegacyRoute } from './router';

describe('маршрути розділів', () => {
  it('відкриває «Мапу» за замовчуванням і для невідомих маршрутів', () => {
    expect(getSectionFromHash('')).toBe('mapa');
    expect(getSectionFromHash('#/unknown')).toBe('mapa');
  });

  it('розпізнає розділ і підмаршрут', () => {
    expect(getSectionFromHash('#/polya')).toBe('polya');
    expect(getSectionFromHash('#/polya/robots')).toBe('polya');
    expect(getSectionFromHash('#/mapa')).toBe('mapa');
    expect(getSectionFromHash('#/roslyny')).toBe('roslyny');
    expect(getSectionFromHash('#/pratsivnyky')).toBe('pratsivnyky');
    expect(getSectionFromHash('#/pratsivnyky/naimannia')).toBe('pratsivnyky');
  });

  it('перенаправляє застарілі маршрути, зберігаючи нові підмаршрути', () => {
    expect(resolveLegacyRoute('#/tvaryny')).toBe('#/dvir/tvaryny');
    expect(resolveLegacyRoute('#/komora')).toBe('#/dvir/sklad');
    expect(resolveLegacyRoute('#/budivli')).toBe('#/dvir/rozvytok');
    expect(resolveLegacyRoute('#/roslyny')).toBe('#/polya');
    expect(resolveLegacyRoute('#/dovidka')).toBe('#/dvir');
    expect(resolveLegacyRoute('#/rada')).toBe('#/dvir');
    expect(resolveLegacyRoute('#/meriia')).toBe('#/dvir');
    expect(resolveLegacyRoute('#/polya/stan')).toBeNull();
    expect(resolveLegacyRoute('#/tekhnika/kupivlia')).toBeNull();
    expect(resolveLegacyRoute('#/pratsivnyky/naimannia')).toBeNull();
    expect(resolveLegacyRoute('#/bazar/rynok')).toBeNull();
  });

  it('визначає підвкладки садиби та безпечний маршрут за замовчуванням', () => {
    expect(getSadybaTab('#/dvir')).toBe('oglyad');
    expect(getSadybaTab('#/dvir/sklad')).toBe('sklad');
    expect(getSadybaTab('#/dvir/tvaryny')).toBe('tvaryny');
    expect(getSadybaTab('#/dvir/pererobka')).toBe('pererobka');
    expect(getSadybaTab('#/dvir/rozvytok')).toBe('rozvytok');
    expect(getSadybaTab('#/dvir/unknown')).toBe('oglyad');
  });
});
