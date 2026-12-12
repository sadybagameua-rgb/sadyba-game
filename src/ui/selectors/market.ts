import { getMarketEntry } from '../../data/catalog';
import { assumptions } from '../../core/config';
import { legacyTransitionPrice } from '../../core/legacyPrices';
import { corridor, marketPrice } from '../../core/market';
import type { MarketId, WorldState } from '../../core/types';
import { formatNumber, formatPricePerTon } from '../format';

const names: Record<MarketId, string> = {
  'C-03': 'Ячмінь', 'C-08': 'Соя', 'SKU-55': 'Дизельне пальне', 'SKU-60': 'Корм',
  'SKU-64': 'Яйця', 'SKU-74': 'Олія', 'SKU-75': 'Шрот',
};
export const MARKET_GROUPS: { id: 'crops' | 'inputs' | 'products'; title: string; ids: MarketId[] }[] = [
  { id: 'crops', title: 'Культури', ids: ['C-03', 'C-08'] },
  { id: 'inputs', title: 'Пальне й корми', ids: ['SKU-55', 'SKU-60'] },
  { id: 'products', title: 'Тваринництво й переробка', ids: ['SKU-64', 'SKU-74', 'SKU-75'] },
];
export function marketName(id: MarketId): string { return names[id]; }
export function marketPriceText(id: MarketId, value: number): string {
  const entry = getMarketEntry(id);
  const digits = id === 'SKU-55' ? 2 : 0;
  return entry.unit === 'т' ? formatPricePerTon(value) : `${formatNumber(value, digits)} ₴/${entry.unit}`;
}
export function effectiveHistory(state: WorldState, id: MarketId): number[] {
  const history = state.market.history[id];
  return history.map((price, i) => {
    if (i === history.length - 1) return marketPrice(state, id);
    if (id !== 'SKU-55' && id !== 'SKU-60' && id !== 'C-03') return price;
    return legacyTransitionPrice({ ...state, gameMinute: (state.market.dayIndex - (history.length - 1 - i)) * 1440 }, id, price);
  });
}
export interface MarketRowView {
  id: MarketId; name: string; unit: string; priceUah: number; priceText: string;
  change1dPct: number | null; change30dPct: number | null; corridorPct: number;
  corridorMinText: string; corridorMaxText: string; seedText: string; seedAsOf: string; seedSource: string;
  playerImpactPct: number; sparkline: number[]; season: string | null;
}
export interface MarketView { date: string; groups: { id: 'crops' | 'inputs' | 'products'; title: string; rows: MarketRowView[] }[] }
export function selectMarket(state: WorldState): MarketView {
  return { date: state.calendarDate, groups: MARKET_GROUPS.map((group) => ({ id: group.id, title: group.title, rows: group.ids.map((id) => {
    const entry = getMarketEntry(id); const { min, max } = corridor(id);
    const price = marketPrice(state, id); const history = effectiveHistory(state, id);
    const change = (previous: number) => Number(((price / previous - 1) * 100).toFixed(1));
    return { id, name: names[id], unit: entry.unit, priceUah: price, priceText: marketPriceText(id, price),
      change1dPct: history.length >= 2 ? change(history[history.length - 2]!) : null,
      change30dPct: history.length >= 7 ? change(history[Math.max(0, history.length - 31)]!) : null,
      corridorPct: Math.max(0, Math.min(100, (price - min) / (max - min) * 100)),
      corridorMinText: marketPriceText(id, min), corridorMaxText: marketPriceText(id, max),
      seedText: marketPriceText(id, entry.seedPriceUah), seedAsOf: entry.asOf, seedSource: entry.source,
      playerImpactPct: Number((assumptions.marketImpactPerDepth * state.market.pressure[id] * 100).toFixed(1)),
      sparkline: history.slice(-30), season: entry.season?.troughMonthDay ?? null };
  }) })) };
}
