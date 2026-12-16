import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../initialState';
import { deserializeSave, serializeSave } from '../../save';
import { selectFieldCatalog } from './selectFieldCatalog';

describe('відтворення каталогу із сейва', () => {
  it('відтворює той самий каталог після round-trip, застосовуючи дельти', async () => {
    const state = createInitialState(42);
    const initial = selectFieldCatalog(state);
    const id = initial[0]!.id;
    state.catalog.parcels[id] = { mode: 'rented', fieldId: 'FIELD-01', since: state.gameMinute };
    const before = selectFieldCatalog(state);
    const restored = await deserializeSave(await serializeSave(state));
    const after = selectFieldCatalog(restored);
    expect(after).toEqual(before);
    expect(after[0]?.mode).toBe('rented');
    expect(after[0]?.fieldId).toBe('FIELD-01');
    expect(initial[0]?.mode).toBe('free');
    expect(Object.isFrozen(after)).toBe(true);
    expect(Object.isFrozen(after[0])).toBe(true);
    expect(selectFieldCatalog(restored)).toBe(after);
    expect(() => { after[0]!.areaHa = -1; }).toThrow();
  });

  it('відхиляє дельту невідомої ділянки', () => {
    const state = createInitialState();
    const initial = selectFieldCatalog(state);
    state.catalog.parcels['UA-30-F9999'] = { mode: 'owned', since: 0 };
    expect(() => selectFieldCatalog(state)).toThrow('FIELD_CATALOG_UNKNOWN_PARCEL:UA-30-F9999');
    delete state.catalog.parcels['UA-30-F9999'];
    expect(selectFieldCatalog(state)).toBe(initial);
  });
});
