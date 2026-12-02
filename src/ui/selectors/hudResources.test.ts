import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { assumptions } from '../../core/config';
import { selectHudResources } from './hudResources';

describe('селектор ресурсів HUD', () => {
  it('читає касу, пальне, зерно, погоду й швидкість без вигаданих значень', () => {
    const state = createInitialState();
    expect(selectHudResources(state)).toEqual({
      cashUah: state.balance.UAH,
      fuel: { liters: 0, capacityLiters: assumptions.fuelStoreCapacityLiters, fillPct: 0 },
      grainTons: 0,
      weather: {
        kind: state.weather,
        label: state.weather === 'RAIN' ? 'Дощ' : 'Ясно',
        temperatureC: null,
      },
      isPaused: state.isPaused,
      timeScale: state.timeScale,
    });

    state.fuelStockLiters = assumptions.fuelStoreCapacityLiters / 2;
    state.weather = 'RAIN';
    state.batches = [
      { batchId: 'B-1', skuCode: 'SKU-02', quantityTons: 1.25, reservedTons: 0, moisturePct: 15, qualityPct: 100, harvestedAtMinute: 0, expiresAtMinute: 100, storageId: 'ST-LOCAL' },
      { batchId: 'B-2', skuCode: 'SKU-26', quantityTons: 2, reservedTons: 0, moisturePct: 15, qualityPct: 100, harvestedAtMinute: 0, expiresAtMinute: 100, storageId: 'ST-LOCAL' },
    ];
    const resources = selectHudResources(state);
    expect(resources.fuel.fillPct).toBe(50);
    expect(resources.grainTons).toBe(3.25);
    expect(resources.weather).toEqual({ kind: 'RAIN', label: 'Дощ', temperatureC: null });
  });

  it('обмежує відображуване заповнення місткістю складу', () => {
    const state = createInitialState();
    state.fuelStockLiters = assumptions.fuelStoreCapacityLiters * 1.2;
    expect(selectHudResources(state).fuel.fillPct).toBe(100);
  });
});
