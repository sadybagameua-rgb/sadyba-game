import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectFieldCatalog } from '../../core/data/fieldCatalog/selectFieldCatalog';
import { checkParcelAction, selectStartParcelId } from '../../core/parcels';
import { fieldIdForParcel, parcelIdForField, selectCountryOblasts, selectRegionPlots } from './regionPlots';

describe('реальні ділянки області', () => {
  it.each([
    { balance: 1_000_000_000, developmentStage: 1, seasonYear: 2026 },
    { balance: 1_000_000_000, developmentStage: 1, seasonYear: 2027 },
    { balance: 1_000_000_000, developmentStage: 2, seasonYear: 2027 },
    { balance: 0, developmentStage: 1, seasonYear: 2026 },
  ] as const)('узгоджує видимість із командами для $balance та етапу $developmentStage', (settings) => {
    const state = createInitialState(42, 'UA-32');
    const stateV40 = createInitialStateV40(42, 'UA-32');
    state.balance.UAH = settings.balance;
    state.developmentStage = settings.developmentStage;
    state.seasonYear = settings.seasonYear;
    const catalog = selectFieldCatalog(state);
    const { plots, hiddenLockedCount } = selectRegionPlots(state, stateV40, catalog, 'UA-32');
    const startId = selectStartParcelId(catalog, 'UA-32')!;
    expect(plots.find((plot) => plot.parcelId === startId)?.status).toBe('MINE_RENTED');
    expect(plots.find((plot) => plot.parcelId === startId)?.stageText).toBe('Ваша ділянка · оренда потрібна');
    expect(parcelIdForField('FIELD-01', catalog, 'UA-32')).toBe(startId);
    expect(fieldIdForParcel(startId, catalog, 'UA-32')).toBe('FIELD-01');
    expect(plots.length + hiddenLockedCount).toBe(catalog.filter((item) => item.oblastId === 'UA-32').length);
    if (settings.seasonYear === 2026 && settings.developmentStage === 1) {
      expect(plots.every((plot) => ['T1', 'T2', 'T3'].includes(catalog.find((item) => item.id === plot.parcelId)!.tier))).toBe(true);
    }
    for (const plot of plots.filter((item) => item.fieldId === null)) {
      const checks = (['rent', 'buy'] as const).map((kind) => checkParcelAction(state, catalog, plot.parcelId, kind));
      expect(plot.number).toBe(Number(plot.parcelId.slice(-4)));
      if (plot.status === 'AVAILABLE') expect(checks.some((check) => check.ok)).toBe(true);
      else expect(checks.some((check) => !check.ok && check.code === 'INSUFFICIENT_FUNDS')).toBe(true);
    }
    const visible = new Set(plots.map((plot) => plot.parcelId));
    for (const parcel of catalog.filter((item) => item.oblastId === 'UA-32' && !visible.has(item.id))) {
      expect((['rent', 'buy'] as const).every((kind) => !checkParcelAction(state, catalog, parcel.id, kind).ok)).toBe(true);
    }
  });

  it('підсумовує власні й доступні ділянки та не показує чужі зайняті', () => {
    const state = createInitialState(42, 'UA-32');
    const stateV40 = createInitialStateV40(42, 'UA-32');
    const original = selectFieldCatalog(state);
    const [target, missingPrice] = original.filter((item) => item.oblastId === 'UA-32' && item.tier === 'T1');
    const catalog = original.map((item) => item.id === target!.id ? { ...item, mode: 'busy' as const }
      : item.id === missingPrice!.id ? { ...item, priceRef: null, rentRef: null } : item);
    const region = selectRegionPlots(state, stateV40, catalog, 'UA-32');
    expect(region.plots.some((plot) => plot.parcelId === target!.id || plot.parcelId === missingPrice!.id)).toBe(false);
    const country = selectCountryOblasts(state, stateV40, catalog);
    expect(country).toHaveLength(27);
    expect(country.find((item) => item.oblastId === 'UA-32')).toMatchObject({ status: 'MINE', mineCount: 1 });
    expect(country.find((item) => item.oblastId === 'UA-30')).toMatchObject({ status: 'NONE', mineCount: 0 });
  });

  it('показує щойно орендовану ділянку, коли запис каталогу не містить fieldId', () => {
    const state = createInitialState(42, 'UA-32');
    const stateV40 = createInitialStateV40(42, 'UA-32');
    const initial = selectFieldCatalog(state);
    const start = selectStartParcelId(initial, 'UA-32');
    const parcel = initial.find((item) => item.oblastId === 'UA-32' && item.id !== start && item.tier === 'T1')!;
    state.catalog.parcels[parcel.id] = { mode: 'rented', since: state.gameMinute };
    stateV40.fields.push({ ...structuredClone(stateV40.fields[0]!), fieldId: parcel.id, tenure: 'LEASED' });
    const catalog = selectFieldCatalog(state);
    expect(fieldIdForParcel(parcel.id, catalog, 'UA-32')).toBe(parcel.id);
    expect(selectRegionPlots(state, stateV40, catalog, 'UA-32').plots.find((plot) => plot.parcelId === parcel.id))
      .toMatchObject({ fieldId: parcel.id, status: 'MINE_RENTED' });
  });
});
