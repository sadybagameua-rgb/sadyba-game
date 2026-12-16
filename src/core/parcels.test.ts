import { describe, expect, it } from 'vitest';
import { createInitialState } from './initialState';
import { checkParcelAction, isTierUnlocked, PARCEL_TIER_RULES, parcelMode, quoteParcel, selectStartParcelId } from './parcels';
import { selectFieldCatalog } from './data/fieldCatalog/selectFieldCatalog';
import { assumptions } from './config';
import { fieldTiers } from '../data/fields/schema';
import type { FieldInstance } from '../data/fields/schema';

describe('ділянки каталогу', () => {
  it('відповідає правилам тирів і визначає стартове поле детерміновано', () => {
    expect(Object.entries(PARCEL_TIER_RULES).map(([id, rule]) => ({
      id,
      buy: rule.buy ? true : 'later',
      unlock: rule.unlock,
    }))).toEqual(fieldTiers.map(({ id, buy, unlock }) => ({ id, buy, unlock })));
    const state = createInitialState(42, 'UA-05');
    const catalog = selectFieldCatalog(state);
    const startId = selectStartParcelId(catalog, 'UA-05');
    expect(startId).toBe(selectStartParcelId(selectFieldCatalog(createInitialState(42, 'UA-05')), 'UA-05'));
    expect(catalog.find(({ id }) => id === startId)?.tier).toBe('T3');
    expect(selectStartParcelId(catalog, 'UA-40')).toBe('UA-40-F0001');
    expect(selectStartParcelId(catalog, 'UA-30')).toBeNull();
    expect(parcelMode(state, catalog, catalog.find(({ id }) => id === startId)!)).toBe('busy');
  });

  it('відкриває тири лише за відповідним прогресом', () => {
    const state = createInitialState();
    expect(['T1', 'T2', 'T3'].every((tier) => isTierUnlocked(state, tier as 'T1' | 'T2' | 'T3'))).toBe(true);
    expect(isTierUnlocked(state, 'T4')).toBe(false);
    state.field.previousCropId = 'C-03';
    expect(isTierUnlocked(state, 'T4')).toBe(true);
    expect(isTierUnlocked(state, 'T5')).toBe(false);
    state.developmentStage = 2;
    expect(isTierUnlocked(state, 'T5')).toBe(true);
    expect(isTierUnlocked(state, 'T6')).toBe(false);
    state.developmentStage = 3;
    expect(isTierUnlocked(state, 'T6')).toBe(true);
    expect(isTierUnlocked(state, 'T7')).toBe(false);
  });

  it('оновлює вибір, якщо елементи замороженого списку можна змінювати', () => {
    const source = selectFieldCatalog(createInitialState(42, 'UA-05'));
    const start = source.find((field) => field.id === selectStartParcelId(source, 'UA-05'))!;
    const alternate = source.find((field) => field.oblastId === 'UA-05' && field.id !== start.id)!;
    const fields = Object.freeze([{ ...start }, { ...alternate, tier: 'T1' as const }]);
    expect(selectStartParcelId(fields, 'UA-05')).toBe(start.id);
    fields[0]!.oblastId = 'UA-32';
    expect(selectStartParcelId(fields, 'UA-05')).toBe(alternate.id);
  });

  it('перевіряє всі блоки оренди й купівлі та дозволяє купити орендоване', () => {
    const state = createInitialState(42, 'UA-05');
    const catalog = selectFieldCatalog(state);
    const normal = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T1')!;
    const start = catalog.find((field) => field.id === selectStartParcelId(catalog, 'UA-05'))!;
    const t4 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T4')!;
    const t6 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T6')!;
    expect(checkParcelAction(state, undefined, normal.id, 'rent')).toEqual({ ok: false, code: 'FIELD_CATALOG_NOT_READY' });
    expect(checkParcelAction(state, catalog, 'UA-05-F9999', 'rent')).toEqual({ ok: false, code: 'PARCEL_NOT_FOUND' });
    expect(checkParcelAction(state, catalog, start.id, 'rent')).toEqual({ ok: false, code: 'PARCEL_BUSY' });
    expect(checkParcelAction(state, catalog, t4.id, 'rent')).toEqual({ ok: false, code: 'TIER_LOCKED' });
    expect(checkParcelAction(state, catalog, t6.id, 'buy')).toEqual({ ok: false, code: 'TIER_LOCKED' });

    state.developmentStage = 3;
    expect(checkParcelAction(state, catalog, t6.id, 'buy')).toEqual({ ok: false, code: 'TIER_BUY_LATER' });
    expect(checkParcelAction(state, catalog, t6.id, 'rent').ok).toBe(true);

    state.catalog.parcels[normal.id] = { mode: 'rented', since: state.gameMinute };
    expect(checkParcelAction(state, catalog, normal.id, 'rent')).toEqual({ ok: false, code: 'PARCEL_ALREADY_RENTED' });
    expect(checkParcelAction(state, catalog, normal.id, 'buy').ok).toBe(true);
    state.catalog.parcels[normal.id] = { mode: 'owned', since: state.gameMinute };
    expect(checkParcelAction(state, catalog, normal.id, 'rent')).toEqual({ ok: false, code: 'PARCEL_ALREADY_OWNED' });
    expect(checkParcelAction(state, catalog, normal.id, 'buy')).toEqual({ ok: false, code: 'PARCEL_ALREADY_OWNED' });

    delete state.catalog.parcels[normal.id];
    const withoutPrice = catalog.map((field) => field.id === normal.id ? { ...field, priceRef: null } : field) satisfies FieldInstance[];
    expect(checkParcelAction(state, withoutPrice, normal.id, 'buy')).toEqual({ ok: false, code: 'PARCEL_PRICE_MISSING' });
    const withoutRent = catalog.map((field) => field.id === normal.id ? { ...field, rentRef: null } : field) satisfies FieldInstance[];
    expect(checkParcelAction(state, withoutRent, normal.id, 'rent')).toEqual({ ok: false, code: 'PARCEL_PRICE_MISSING' });
    state.balance.UAH = 0;
    expect(checkParcelAction(state, catalog, normal.id, 'rent')).toEqual({ ok: false, code: 'INSUFFICIENT_FUNDS' });
    state.balance.UAH = assumptions.startBalanceUah;
    const rentQuote = quoteParcel(normal, 'rent');
    expect(rentQuote).toBe(normal.rentRef?.totalUahYear);
  });
});
