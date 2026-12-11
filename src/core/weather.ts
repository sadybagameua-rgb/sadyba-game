import { getClimate } from '../data/catalog';
import { assumptions } from './config';
import { gaussian01, uniform01 } from './random';
import type { WeatherDay } from './types';

export function extraterrestrialRadiationMm(latDeg: number, dayOfYear: number): number {
  const latitude = latDeg * Math.PI / 180;
  const dr = 1 + 0.033 * Math.cos(2 * Math.PI * dayOfYear / 365);
  const declination = 0.409 * Math.sin(2 * Math.PI * dayOfYear / 365 - 1.39);
  const sunset = Math.acos(Math.max(-1, Math.min(1, -Math.tan(latitude) * Math.tan(declination))));
  return (24 * 60 / Math.PI) * 0.0820 * dr
    * (sunset * Math.sin(latitude) * Math.sin(declination)
      + Math.cos(latitude) * Math.cos(declination) * Math.sin(sunset)) * 0.408;
}

export function hargreavesEt0Mm(tMaxC: number, tMinC: number, raMm: number): number {
  return Number(Math.max(0, 0.0023 * ((tMaxC + tMinC) / 2 + 17.8)
    * Math.sqrt(Math.max(0, tMaxC - tMinC)) * raMm).toFixed(2));
}

export function monthlyNormal(values: readonly number[], date: string): number {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const position = month - 1 + (day - 0.5) / daysInMonth - 0.5;
  const lower = Math.floor(position);
  const fraction = position - lower;
  const first = values[(lower + 12) % 12]!;
  const second = values[(lower + 13) % 12]!;
  return first + (second - first) * fraction;
}

export function weatherForDate(seed: number, oblastId: string, date: string): WeatherDay {
  const station = getClimate(oblastId);
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(timestamp)) throw new Error(`INVALID_WEATHER_DATE:${date}`);
  const ordinal = Math.floor(timestamp / 86_400_000);
  const utcDate = new Date(timestamp);
  const year = utcDate.getUTCFullYear();
  const month = utcDate.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const dayOfYear = Math.floor((timestamp - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
  const correlation = assumptions.tempAnomalyCorrelationDays;
  const node = Math.floor(ordinal / correlation);
  const fraction = (ordinal - node * correlation) / correlation;
  const smooth = fraction * fraction * (3 - 2 * fraction);
  const first = gaussian01(`${seed}:${oblastId}:t:${node}`) * assumptions.tempAnomalySigmaC;
  const second = gaussian01(`${seed}:${oblastId}:t:${node + 1}`) * assumptions.tempAnomalySigmaC;
  const anomaly = first + (second - first) * smooth;
  const tMaxC = Number((monthlyNormal(station.tMaxC, date) + anomaly).toFixed(1));
  const tMinC = Number((monthlyNormal(station.tMinC, date) + anomaly).toFixed(1));
  const wetProbability = Math.max(0.02, Math.min(0.9,
    station.precipMm[month]! / (daysInMonth * assumptions.meanWetDayPrecipMm)));
  const rainMm = uniform01(`${seed}:${oblastId}:r:${ordinal}`) < wetProbability
    ? Number(Math.min(assumptions.precipMaxPerDayMm,
      -Math.log(1 - uniform01(`${seed}:${oblastId}:a:${ordinal}`)) * assumptions.meanWetDayPrecipMm).toFixed(1))
    : 0;
  return { tMaxC, tMinC, rainMm, et0Mm: hargreavesEt0Mm(tMaxC, tMinC, extraterrestrialRadiationMm(station.latDeg, dayOfYear)) };
}

export function isRainBlocked(day: WeatherDay): boolean {
  return day.rainMm >= assumptions.rainBlockMm;
}

export function weatherKind(day: WeatherDay): 'CLEAR' | 'RAIN' | 'SNOW' {
  return !isRainBlocked(day) ? 'CLEAR' : (day.tMaxC + day.tMinC) / 2 < 0 ? 'SNOW' : 'RAIN';
}

export function moisturePctFromWater(waterMm: number): number {
  return Number((100 * waterMm / assumptions.soilWaterCapacityMm).toFixed(1));
}

export function applyDailyWater(waterMm: number, day: WeatherDay): number {
  const capacity = assumptions.soilWaterCapacityMm;
  const afterRainAndEvaporation = Math.max(0, Math.min(capacity,
    waterMm + day.rainMm - day.et0Mm * assumptions.soilEvaporationFractionOfEt0));
  const fieldCapacity = capacity * assumptions.soilFieldCapacityFraction;
  const drainage = Math.max(0, afterRainAndEvaporation - fieldCapacity) * assumptions.soilDrainageFractionPerDay;
  return Number((afterRainAndEvaporation - drainage).toFixed(2));
}
