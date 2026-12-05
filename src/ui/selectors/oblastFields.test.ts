import { describe, expect, it } from 'vitest';
import counts from '../../data/fields/counts.json';
import { fieldTiers } from '../../data/fields/schema';
import { ukraineOblasts } from '../../data/geo/schema';
import { createInitialState } from '../../core/initialState';
import { selectFieldCatalog } from '../../core/data/fieldCatalog/selectFieldCatalog';
import { projectMap } from '../panels/mapa/projection';
import {
  selectFieldMarkers, selectOblastFieldSummary, selectOblastFields, selectOblastLandRefs, selectParcelActions,
} from './oblastFields';
import { selectStartParcelId } from '../../core/parcels';

const state = createInitialState(42, 'UA-05');
const catalog = selectFieldCatalog(state);

describe('поля областей', () => {
  it.each(['UA-05', 'UA-51', 'UA-40'])('повертає каталог полів для %s', (oblastId) => {
    expect(selectOblastFields(state, catalog, oblastId, 'tier')).toHaveLength(counts[oblastId as keyof typeof counts].totalFields);
  });

  it('показує стартове поле, підсумок за тирами та порожній Київ', () => {
    const rows = selectOblastFields(state, catalog, 'UA-05', 'tier');
    expect(rows.filter(({ isStartParcel }) => isStartParcel)).toHaveLength(1);
    expect(selectOblastFields(state, catalog, 'UA-30', 'tier')).toEqual([]);
    expect(selectOblastFieldSummary(state, catalog, 'UA-05')).toMatchObject({
      total: counts['UA-05'].totalFields,
      byTier: counts['UA-05'].tierCounts,
    });
  });

  it('сортує за тиром, площею та ціною', () => {
    const tierRows = selectOblastFields(state, catalog, 'UA-05', 'tier');
    const tierIndex = new Map(fieldTiers.map((tier, index) => [tier.id, index]));
    expect(tierRows.every((row, index) => index === 0
      || (tierIndex.get(tierRows[index - 1]!.tier) ?? 0) <= (tierIndex.get(row.tier) ?? 0))).toBe(true);
    const areaRows = selectOblastFields(state, catalog, 'UA-05', 'area');
    expect(areaRows.every((row, index) => index === 0 || areaRows[index - 1]!.areaHa >= row.areaHa)).toBe(true);
    const lastFieldIds = catalog.filter(({ oblastId }) => oblastId === 'UA-05').slice(-2).map(({ id }) => id);
    const withMissingPrice = catalog.map((field) => lastFieldIds.includes(field.id) ? { ...field, priceRef: null } : field);
    const priceRows = selectOblastFields(state, withMissingPrice, 'UA-05', 'price');
    const priced = priceRows.filter(({ priceTotalUah }) => priceTotalUah !== null);
    expect(priced.every((row, index) => index === 0 || priced[index - 1]!.priceTotalUah! <= row.priceTotalUah!)).toBe(true);
    expect(priceRows.slice(-2).every(({ priceTotalUah }) => priceTotalUah === null)).toBe(true);
  });

  it('проєктує маркери всіх тирів у межі відповідних областей', () => {
    const projection = projectMap(ukraineOblasts.features, []);
    const markers = selectFieldMarkers(catalog, projection.project, ['UA-05']);
    const region = projection.regions.find(({ id }) => id === 'UA-05')!;
    expect(Object.values(markers).reduce((sum, points) => sum + points.length, 0)).toBe(counts['UA-05'].totalFields);
    for (const point of Object.values(markers).flat()) {
      expect(point[0]).toBeGreaterThanOrEqual(region.bounds.minX);
      expect(point[0]).toBeLessThanOrEqual(region.bounds.maxX);
      expect(point[1]).toBeGreaterThanOrEqual(region.bounds.minY);
      expect(point[1]).toBeLessThanOrEqual(region.bounds.maxY);
    }
  });

  it('показує прямі та сусідні довідкові земельні ставки', () => {
    expect(selectOblastLandRefs('UA-05').price.label).toBe('довідкове');
    expect(selectOblastLandRefs('UA-07').rent.label).toBe('довідкове, за сусідньою областю: Рівненська');
    expect(selectOblastLandRefs('UA-30').price.uahPerHa).toBeGreaterThan(0);
  });

  it('показує доступність оренди й купівлі та зрозумілу причину блокування', () => {
    const freeT1 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T1')!;
    const startId = selectStartParcelId(catalog, 'UA-05')!;
    const startActions = selectParcelActions(state, catalog, startId);
    expect(startActions.rent.enabled).toBe(false);
    expect(startActions.rent.reason).toContain('навчальне поле');
    const actions = selectParcelActions(state, catalog, freeT1.id);
    expect(actions.rent).toMatchObject({ enabled: true, reason: '', costUah: freeT1.rentRef?.totalUahYear });
    expect(actions.balanceAfterRent).toBe(state.balance.UAH - freeT1.rentRef!.totalUahYear!);
    const t4 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T4')!;
    expect(selectParcelActions(state, catalog, t4.id).rent.reason).toContain('відкриється пізніше');
  });
});
