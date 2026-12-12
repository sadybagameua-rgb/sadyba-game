import { getMarketEntry, MARKET_IDS } from '../data/catalog';
import type { MarketEntry } from '../data/catalog';
import { assumptions } from './config';
import { gaussian01 } from './random';
import { legacyTransitionPrice } from './legacyPrices';
import type { MarketId, MarketState, WorldState } from './types';

export { MARKET_IDS };

export function marketName(id: MarketId): string {
  return {
    'C-03': 'Ячмінь', 'C-08': 'Соя', 'SKU-55': 'Дизельне пальне', 'SKU-60': 'Корм',
    'SKU-64': 'Яйця', 'SKU-74': 'Олія', 'SKU-75': 'Шрот',
  }[id];
}

function dayOfYear(date: string): number {
  const monthDay = date.slice(-5) === '02-29' ? '02-28' : date.slice(-5);
  return Math.floor((Date.parse(`2001-${monthDay}T00:00:00Z`) - Date.UTC(2001, 0, 1)) / 86_400_000);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function marketRecord<T>(makeValue: (id: MarketId) => T): Record<MarketId, T> {
  return Object.fromEntries(MARKET_IDS.map((id) => [id, makeValue(id)])) as Record<MarketId, T>;
}

export function seasonFactor(season: MarketEntry['season'], date: string): number {
  if (!season) return 1;
  return 1 - season.amplitude * Math.cos(2 * Math.PI * (dayOfYear(date) - dayOfYear(season.troughMonthDay)) / 365);
}

export function anchorPrice(id: MarketId, date: string): number {
  const entry = getMarketEntry(id);
  return entry.seedPriceUah * seasonFactor(entry.season, date) / seasonFactor(entry.season, entry.asOf);
}

export function corridor(id: MarketId): { min: number; max: number } {
  const entry = getMarketEntry(id);
  if (entry.observedBounds) return { min: entry.observedBounds.min, max: entry.observedBounds.max };
  return { min: entry.seedPriceUah * entry.minMultiplier, max: entry.seedPriceUah * entry.maxMultiplier };
}

export function priceFrom(id: MarketId, date: string, logDeviation: number, pressure: number): number {
  const { min, max } = corridor(id);
  const rounded = Number(clamp(anchorPrice(id, date) * Math.exp(logDeviation) * (1 + assumptions.marketImpactPerDepth * pressure), min, max).toFixed(2));
  // Keep cent-rounded prices inside corridors whose bounds may contain fractions of a cent.
  return clamp(rounded, Math.ceil(min * 100) / 100, Math.floor(max * 100) / 100);
}

export function createMarketAt(dayIndex: number, date: string): MarketState {
  const prices = marketRecord((id) => priceFrom(id, date, 0, 0));
  return {
    dayIndex,
    logDeviation: marketRecord(() => 0),
    pressure: marketRecord(() => 0),
    prices,
    history: marketRecord((id) => [prices[id]]),
  };
}

export function createInitialMarket(): MarketState {
  return createMarketAt(0, assumptions.newGameStartDate);
}

export function stepMarketDay(market: MarketState, seed: number, dayIndex: number, date: string): MarketState {
  if (dayIndex !== market.dayIndex + 1) throw new Error('MARKET_DAY_SKIPPED');
  const logDeviation = marketRecord((id) =>
    market.logDeviation[id] * (1 - assumptions.marketMeanReversionPerDay)
      + getMarketEntry(id).dailySigma * gaussian01(`${seed}:market:${id}:${dayIndex}`));
  const pressure = marketRecord((id) =>
    clamp(market.pressure[id] * (1 - assumptions.marketPressureDecayPerDay), -assumptions.marketPressureLimit, assumptions.marketPressureLimit));
  const prices = marketRecord((id) => priceFrom(id, date, logDeviation[id], pressure[id]));
  const history = marketRecord((id) => [...market.history[id], prices[id]].slice(-assumptions.marketHistoryDays));
  return { dayIndex, logDeviation, pressure, prices, history };
}

export function catchUpMarket(market: MarketState, seed: number, toDayIndex: number, dateOf: (dayIndex: number) => string): MarketState {
  let current = market;
  while (current.dayIndex < toDayIndex) {
    const dayIndex = current.dayIndex + 1;
    current = stepMarketDay(current, seed, dayIndex, dateOf(dayIndex));
  }
  return current;
}

export function applyMarketTrade(market: MarketState, id: MarketId, signedVolume: number, date: string): MarketState {
  const pressure = clamp(market.pressure[id] + signedVolume / getMarketEntry(id).depthUnits, -assumptions.marketPressureLimit, assumptions.marketPressureLimit);
  const price = priceFrom(id, date, market.logDeviation[id], pressure);
  const history = [...market.history[id]];
  history[history.length - 1] = price;
  return {
    ...market,
    pressure: { ...market.pressure, [id]: pressure },
    prices: { ...market.prices, [id]: price },
    history: { ...market.history, [id]: history },
  };
}

export function marketPrice(state: Pick<WorldState, 'market' | 'gameMinute' | 'legacyPriceTransition' | 'marketShocks'>, id: MarketId): number {
  const price = state.market.prices[id];
  const base = id === 'SKU-55' || id === 'SKU-60' || id === 'C-03' || id === 'SKU-64'
    ? legacyTransitionPrice(state, id, price)
    : price;
  const dayStart = Math.floor(state.gameMinute / 1440) * 1440;
  const shock = (state.marketShocks ?? []).filter((shock) => shock.marketId === id && shock.untilMinute > state.gameMinute)
    .reduce((sum, shock) => sum + shock.pct * (shock.untilMinute - state.gameMinute) / (shock.untilMinute - dayStart), 0);
  return Number((base * (1 + shock / 100)).toFixed(2));
}
