import { assumptions } from '../../core/config';
import type { WorldState } from '../../core/types';

export interface HudResources {
  cashUah: number;
  fuel: { liters: number; capacityLiters: number; fillPct: number };
  grainTons: number;
  weather: { kind: 'CLEAR' | 'RAIN'; label: string; temperatureC: null };
  isPaused: boolean;
  timeScale: WorldState['timeScale'];
}

export function selectHudResources(state: WorldState): HudResources {
  const capacityLiters = assumptions.fuelStoreCapacityLiters;
  return {
    cashUah: state.balance.UAH,
    fuel: {
      liters: state.fuelStockLiters,
      capacityLiters,
      fillPct: capacityLiters > 0 ? Math.min(100, (state.fuelStockLiters / capacityLiters) * 100) : 0,
    },
    grainTons: state.batches.reduce((total, batch) => total + batch.quantityTons, 0),
    weather: {
      kind: state.weather,
      label: state.weather === 'RAIN' ? 'Дощ' : 'Ясно',
      temperatureC: null,
    },
    isPaused: state.isPaused,
    timeScale: state.timeScale,
  };
}
