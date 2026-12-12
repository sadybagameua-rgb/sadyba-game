import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectYardPin } from './yardPin';

describe('пін господарства', () => {
  it('не показує штучних сповіщень на початку гри', () => {
    const pin = selectYardPin(createInitialStateV40());
    expect(pin).toMatchObject({ label: 'Господарство', attention: 0, hints: [] });
    expect(pin.anchor).toHaveLength(2);
  });

  it('показує непроданий урожай та нестачу пального для наявної техніки', () => {
    const state = createInitialStateV40();
    state.batches.push({
      batchId: 'harvest', skuCode: 'SKU-21', quantityTons: 2, reservedTons: 0,
      moisturePct: 14, qualityPct: 90, harvestedAtMinute: 0, expiresAtMinute: 10_000,
      storageId: 'ST-LOCAL', cycleRef: null,
    });
    expect(selectYardPin(state)).toMatchObject({ attention: 1, hints: ['Є непроданий урожай'] });
    state.machines.push({ unitId: 'tractor', modelId: 'M-02', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    expect(selectYardPin(state)).toMatchObject({ attention: 2, hints: ['Є непроданий урожай', 'Мало пального'] });
  });

  it('показує доступний розвиток після оренди поля', () => {
    const state = createInitialStateV40();
    state.fields[0]!.tenure = 'LEASED';
    expect(selectYardPin(state).hints).toContain('Доступний розвиток господарства');
  });
});
