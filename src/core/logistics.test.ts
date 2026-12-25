import { describe, expect, it } from 'vitest';
import { siteCatalog, siteSchema } from '../data/catalog';
import { roadKm } from './logistics';

describe('точки та відстані логістики', () => {
  it('обчислює дорожню відстань між дилером і АЗС Кагарлик', () => {
    const dealer = siteCatalog.find((site) => site.id === 'DL-01')!;
    const station = siteCatalog.find((site) => site.id === 'ST-01')!;
    expect(roadKm(dealer.lonLat, station.lonLat)).toBe(67.1);
    expect(roadKm(station.lonLat, dealer.lonLat)).toBe(67.1);
    expect(roadKm(station.lonLat, station.lonLat)).toBe(0);
    expect(Math.ceil(roadKm(dealer.lonLat, station.lonLat) / 25 * 60)).toBe(162);
    expect(Number((roadKm(dealer.lonLat, station.lonLat) * 0.2).toFixed(1))).toBe(13.4);
  });

  it('містить погоджені точки та відхиляє некоректні дані станції', () => {
    expect(siteCatalog).toHaveLength(9);
    expect(siteCatalog.filter((site) => site.kind === 'FUEL_STATION')).toHaveLength(5);
    expect(siteCatalog.every((site) => site.oblastId === 'UA-32')).toBe(true);
    expect(siteSchema.safeParse({ ...siteCatalog[0], priceFactor: -1 }).success).toBe(false);
  });
});
