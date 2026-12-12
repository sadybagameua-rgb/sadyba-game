import { describe, expect, it } from 'vitest';
import { getHospodarstvoTab, getSectionFromHash, resolveLegacyRoute } from './router';

describe('маршрути розділів', () => {
  it('відкриває «Мапу» за замовчуванням і для невідомих маршрутів', () => {
    expect(getSectionFromHash('')).toBe('mapa');
    expect(getSectionFromHash('#/unknown')).toBe('mapa');
  });

  it('розпізнає розділ і підмаршрут', () => {
    expect(getSectionFromHash('#/polya')).toBe('polya');
    expect(getSectionFromHash('#/polya/robots')).toBe('polya');
    expect(getSectionFromHash('#/mapa')).toBe('mapa');
    expect(getSectionFromHash('#/mapa/oblast/UA-32/dilyanka/UA-32-F0042/roboty')).toBe('mapa');
    expect(getSectionFromHash('#/roslyny')).toBe('roslyny');
    expect(getSectionFromHash('#/pratsivnyky')).toBe('pratsivnyky');
    expect(getSectionFromHash('#/pratsivnyky/naimannia')).toBe('pratsivnyky');
  });

  it('перенаправляє застарілі маршрути, зберігаючи нові підмаршрути', () => {
    expect(resolveLegacyRoute('#/tvaryny')).toBe('#/mapa/hospodarstvo/tvaryny');
    expect(resolveLegacyRoute('#/komora')).toBe('#/mapa/hospodarstvo/sklad');
    expect(resolveLegacyRoute('#/budivli')).toBe('#/mapa/hospodarstvo/rozvytok');
    expect(resolveLegacyRoute('#/roslyny')).toBe('#/polya');
    expect(resolveLegacyRoute('#/dovidka')).toBe('#/mapa');
    expect(resolveLegacyRoute('#/rada')).toBe('#/mapa');
    expect(resolveLegacyRoute('#/meriia')).toBe('#/mapa');
    expect(resolveLegacyRoute('#/dvir')).toBe('#/mapa/hospodarstvo');
    expect(resolveLegacyRoute('#/dvir/sklad')).toBe('#/mapa/hospodarstvo/sklad');
    expect(resolveLegacyRoute('#/dvir/unknown')).toBe('#/mapa/hospodarstvo');
    expect(resolveLegacyRoute('#/polya/stan')).toBeNull();
    expect(resolveLegacyRoute('#/tekhnika/kupivlia')).toBeNull();
    expect(resolveLegacyRoute('#/pratsivnyky/naimannia')).toBeNull();
    expect(resolveLegacyRoute('#/bazar/rynok')).toBeNull();
  });

  it('визначає підвкладки садиби та безпечний маршрут за замовчуванням', () => {
    expect(getHospodarstvoTab('#/mapa/hospodarstvo')).toBe('oglyad');
    expect(getHospodarstvoTab('#/mapa/hospodarstvo/sklad')).toBe('sklad');
    expect(getHospodarstvoTab('#/mapa/hospodarstvo/tvaryny')).toBe('tvaryny');
    expect(getHospodarstvoTab('#/mapa/hospodarstvo/pererobka')).toBe('pererobka');
    expect(getHospodarstvoTab('#/mapa/hospodarstvo/rozvytok')).toBe('rozvytok');
    expect(getHospodarstvoTab('#/mapa/hospodarstvo/unknown')).toBe('oglyad');
    expect(getSectionFromHash('#/mapa/hospodarstvo/sklad')).toBe('mapa');
  });
});
