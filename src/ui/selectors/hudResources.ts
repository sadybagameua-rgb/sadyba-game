import { assumptions } from '../../core/config';
import type { WorldState } from '../../core/types';
import { weatherKind } from '../../core/weather';

export interface HudResources {
  cashUah: number;
  fuel: { liters: number; capacityLiters: number; fillPct: number };
  grainTons: number;
  weather: { kind: 'CLEAR' | 'RAIN' | 'SNOW'; label: string; temperatureC: number };
  isPaused: boolean;
}

export function selectHudResources(state: WorldState): HudResources {
  const capacityLiters = assumptions.fuelStoreCapacityLiters;
  const kind = weatherKind(state.weatherDay);
  return {
    cashUah: state.balance.UAH,
    fuel: {
      liters: state.fuelStockLiters,
      capacityLiters,
      fillPct: capacityLiters > 0 ? Math.min(100, (state.fuelStockLiters / capacityLiters) * 100) : 0,
    },
    grainTons: state.batches.reduce((total, batch) => total + batch.quantityTons, 0),
    weather: {
      kind,
      label: { CLEAR: 'Ясно', RAIN: 'Дощ', SNOW: 'Сніг' }[kind],
      temperatureC: Math.round(state.weatherDay.tMaxC),
    },
    isPaused: state.isPaused,
  };
}
