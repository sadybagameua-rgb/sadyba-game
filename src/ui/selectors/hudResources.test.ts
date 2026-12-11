import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { assumptions } from '../../core/config';
import { selectHudResources } from './hudResources';
import { weatherKind } from '../../core/weather';

describe('селектор ресурсів HUD', () => {
  it('читає касу, пальне, зерно, погоду й паузу без вигаданих значень', () => {
    const state = createInitialState();
    const initial = selectHudResources(state);
    expect(initial).toMatchObject({
      cashUah: state.balance.UAH,
      cashNegative: false,
      fuel: { liters: 0, capacityLiters: assumptions.fuelStoreCapacityLiters, fillPct: 0, low: true },
      grainTons: 0,
      weather: {
        kind: weatherKind(state.weatherDay),
        label: { CLEAR: 'Ясно', RAIN: 'Дощ', SNOW: 'Сніг' }[weatherKind(state.weatherDay)],
        temperatureC: Math.round(state.weatherDay.tMaxC),
      },
      isPaused: state.isPaused,
      profitLast30DaysUah: 0,
    });
    expect(initial.compact.date).toContain(' · ');
    expect(initial.compact.cash).toContain('₴');
    expect(initial.compact.fuel).toBe('0 л');
    expect(initial.compact.grain).toBe('0 т');
    expect(initial.compact.weather).toContain(initial.weather.label);

    state.fuelStockLiters = assumptions.fuelStoreCapacityLiters / 2;
    state.weatherDay = { ...state.weatherDay, rainMm: 2, tMinC: 5, tMaxC: 10 };
    state.batches = [
      { batchId: 'B-1', skuCode: 'SKU-02', quantityTons: 1.25, reservedTons: 0, moisturePct: 15, qualityPct: 100, harvestedAtMinute: 0, expiresAtMinute: 100, storageId: 'ST-LOCAL' },
      { batchId: 'B-2', skuCode: 'SKU-26', quantityTons: 2, reservedTons: 0, moisturePct: 15, qualityPct: 100, harvestedAtMinute: 0, expiresAtMinute: 100, storageId: 'ST-LOCAL' },
    ];
    const resources = selectHudResources(state);
    expect(resources.fuel.fillPct).toBe(50);
    expect(resources.fuel.low).toBe(false);
    expect(resources.grainTons).toBe(3.25);
    expect(resources.weather).toEqual({ kind: 'RAIN', label: 'Дощ', temperatureC: 10 });
  });

  it('обмежує відображуване заповнення місткістю складу', () => {
    const state = createInitialState();
    state.fuelStockLiters = assumptions.fuelStoreCapacityLiters * 1.2;
    expect(selectHudResources(state).fuel.fillPct).toBe(100);
  });
});
