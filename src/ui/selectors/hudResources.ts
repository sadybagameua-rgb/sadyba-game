import { assumptions } from '../../core/config';
import type { WorldState } from '../../core/types';
import { weatherKind } from '../../core/weather';
import { formatCompactLiters, formatCompactMoney, formatCompactTons, formatHudDate } from '../format';
import { selectFarmStatistics } from './farmStatistics';
import { formatTemperature } from './weather';

export interface HudResources {
  cashUah: number;
  cashNegative: boolean;
  fuel: { liters: number; capacityLiters: number; fillPct: number; low: boolean };
  grainTons: number;
  weather: { kind: 'CLEAR' | 'RAIN' | 'SNOW'; label: string; temperatureC: number };
  isPaused: boolean;
  profitLast30DaysUah: number;
  compact: { date: string; cash: string; fuel: string; grain: string; weather: string };
}

export function selectHudResources(state: WorldState): HudResources {
  const capacityLiters = assumptions.fuelStoreCapacityLiters;
  const kind = weatherKind(state.weatherDay);
  const cashUah = state.balance.UAH;
  const grainTons = state.batches.reduce((total, batch) => total + batch.quantityTons, 0);
  const weatherLabel = { CLEAR: 'Ясно', RAIN: 'Дощ', SNOW: 'Сніг' }[kind];
  const temperatureC = Math.round(state.weatherDay.tMaxC);
  const profitLast30DaysUah = selectFarmStatistics(state).profitLast30DaysUah;
  return {
    cashUah,
    cashNegative: cashUah < 0,
    fuel: {
      liters: state.fuelStockLiters,
      capacityLiters,
      fillPct: capacityLiters > 0 ? Math.min(100, (state.fuelStockLiters / capacityLiters) * 100) : 0,
      low: capacityLiters > 0 && state.fuelStockLiters / capacityLiters < 0.15,
    },
    grainTons,
    weather: {
      kind,
      label: weatherLabel,
      temperatureC,
    },
    isPaused: state.isPaused,
    profitLast30DaysUah,
    compact: {
      date: formatHudDate(state.calendarDate, state.gameMinute % 1440),
      cash: formatCompactMoney(cashUah),
      fuel: formatCompactLiters(state.fuelStockLiters),
      grain: formatCompactTons(grainTons),
      weather: `${weatherLabel}, ${formatTemperature(temperatureC)}`,
    },
  };
}
