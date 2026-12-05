import { describe, expect, it } from 'vitest';
import { catalogStateSchema } from './catalogState';

describe('контракт каталогу в сейві', () => {
  const catalog = {
    generatorVersion: 'fieldgen-2',
    worldSeed: 'seed',
    startOblastId: 'UA-32',
    parcels: { 'UA-05-F0001': { mode: 'rented', fieldId: 'FIELD-01', since: 420 } },
  };

  it('приймає конфігурацію та дельти ділянок', () => {
    expect(catalogStateSchema.safeParse(catalog).success).toBe(true);
  });

  it('відхиляє зайві поля, невалідні ідентифікатори й часові мітки', () => {
    expect(catalogStateSchema.safeParse({ ...catalog, availability: true }).success).toBe(false);
    expect(catalogStateSchema.safeParse({ ...catalog, parcels: {
      'UA-05-F0001': { mode: 'busy', since: -1, locked: true },
    } }).success).toBe(false);
    expect(catalogStateSchema.safeParse({ ...catalog, parcels: {
      invalid: { mode: 'owned', since: 0 },
    } }).success).toBe(false);
  });
});
