import { describe, expect, it } from 'vitest';
import { selectFieldCatalog } from '../../core/data/fieldCatalog/selectFieldCatalog';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectStartParcelId } from '../../core/parcels';
import { selectLand } from './land';
import { selectStartOblasts } from './startOblasts';

describe('земля біля садиби', () => {
  it('показує не більше шести вільних відкритих ділянок і не продає стартове поле', () => {
    const state = createInitialStateV40(20260301, 'UA-32');
    const catalog = selectFieldCatalog(state);
    const land = selectLand(state, catalog);
    expect(land.nearby.length).toBeGreaterThan(0);
    expect(land.nearby.length).toBeLessThanOrEqual(6);
    expect(land.nearby.every(({ field }) => field.oblastId === 'UA-32'
      && ['T1', 'T2', 'T3'].includes(field.tier)
      && field.id !== selectStartParcelId(catalog, 'UA-32'))).toBe(true);
    state.balance.UAH = 0;
    expect(selectLand(state, catalog).nearby[0]?.buy).toEqual({ ok: false, code: 'INSUFFICIENT_FUNDS' });
  });

  it('фіксує стартові області без іншої ділянки з ціною купівлі', () => {
    const missing = selectStartOblasts().filter(({ id }) => {
      const state = createInitialStateV40(20260301, id);
      return !selectLand(state, selectFieldCatalog(state)).nearby
        .some(({ field, buyPrice }) => ['T1', 'T2', 'T3'].includes(field.tier) && buyPrice !== null);
    }).map(({ id }) => id);
    expect(missing).toEqual(['UA-40']);
  });
});
