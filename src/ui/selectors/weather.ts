import { getClimate } from '../../data/catalog';
import { weatherForDate, weatherKind } from '../../core/weather';
import type { WeatherDay, WorldState } from '../../core/types';
import { formatNumber } from '../format';

export interface WeatherView extends WeatherDay {
  oblastId: string; stationName: string; isHome: boolean;
  kind: 'CLEAR' | 'RAIN' | 'SNOW'; label: string; normalLine: string;
}
const months = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const labels = { CLEAR: 'Ясно', RAIN: 'Дощ', SNOW: 'Сніг' } as const;
export function formatTemperature(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${Math.abs(rounded)} °C`;
}
export function formatRain(value: number): string { return `${formatNumber(value, 1)} мм`; }
function view(state: WorldState, oblastId: string, day: WeatherDay): WeatherView {
  const station = getClimate(oblastId);
  const month = Number(state.calendarDate.slice(5, 7)) - 1;
  const decimal = (n: number) => `${n > 0 ? '+' : ''}${formatNumber(n, 1)}`;
  const kind = weatherKind(day);
  return { ...day, oblastId, stationName: station.station, isHome: oblastId === state.catalog.startOblastId,
    kind, label: labels[kind],
    normalLine: `Норма ${months[month]}: ${decimal(station.tMaxC[month]!)} / ${decimal(station.tMinC[month]!)} °C, ${formatNumber(station.precipMm[month]!)} мм` };
}
export function selectHomeWeather(state: WorldState): WeatherView {
  return view(state, state.catalog.startOblastId, state.weatherDay);
}
export function selectOblastWeather(state: WorldState, oblastId: string): WeatherView {
  return oblastId === state.catalog.startOblastId ? selectHomeWeather(state)
    : view(state, oblastId, weatherForDate(state.seed, oblastId, state.calendarDate));
}
