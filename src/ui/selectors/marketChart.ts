import { getMarketEntry } from '../../data/catalog';
import { dateForGameMinute } from '../../core/calendar';
import { corridor } from '../../core/market';
import type { MarketId, WorldState } from '../../core/types';
import { effectiveHistory, marketName, marketPriceText } from './market';
import { formatNumber } from '../format';
import { marketNewsDescription } from '../../core/riskChoices';

export interface PriceChartPoint { x: number; y: number; price: number; date: string }
export interface PriceChartView {
  id: MarketId; name: string; unit: string; rangeDays: 30 | 90 | 365; points: PriceChartPoint[];
  yMin: number; yMax: number; yTicks: { y: number; label: string }[]; xTicks: { x: number; label: string }[];
  corridor: { minY: number | null; maxY: number | null }; seedY: number | null;
  lastPrice: number; changePct: number | null; empty: boolean; summary: string;
  sales: { x: number; y: number; label: string; price: number }[];
  news: string[];
}
export function selectPriceChart(state: WorldState, id: MarketId, rangeDays: 30 | 90 | 365): PriceChartView {
  const history = effectiveHistory(state, id).slice(-rangeDays);
  const entry = getMarketEntry(id); const bounds = corridor(id);
  const firstDay = state.market.dayIndex - history.length + 1;
  const sales = state.ledger.filter((entry) => entry.kind === 'INCOME' && entry.marketId === id
    && entry.quantityTons !== undefined && entry.minute >= firstDay * 1440 && entry.minute <= state.gameMinute);
  const salePrices = sales.map((entry) => entry.amount / entry.quantityTons!);
  const lo = Math.min(...history, ...salePrices); const hi = Math.max(...history, ...salePrices);
  const pad = 0.1 * Math.max(hi - lo, 0.04 * entry.seedPriceUah);
  let yMin = Math.min(lo, Math.max(lo - pad, bounds.min * 0.95));
  let yMax = Math.max(hi, Math.min(hi + pad, bounds.max * 1.05));
  if (yMax <= yMin) { yMin = Math.max(0, yMin - 0.02 * entry.seedPriceUah); yMax += 0.02 * entry.seedPriceUah; }
  const pos = (price: number) => (yMax - price) / (yMax - yMin);
  const visible = (price: number) => price >= yMin && price <= yMax ? pos(price) : null;
  const points = history.map((price, i) => ({ x: history.length > 1 ? i / (history.length - 1) : 0,
    y: pos(price), price, date: dateForGameMinute((state.market.dayIndex - (history.length - 1 - i)) * 1440) }));
  const xTicks = [0, 0.5, 1].map((x) => {
    const point = points[Math.round(x * (points.length - 1))]!;
    return { x, label: `${point.date.slice(8, 10)}.${point.date.slice(5, 7)}` };
  });
  const lastPrice = history[history.length - 1]!;
  return { id, name: marketName(id), unit: entry.unit, rangeDays, points, yMin, yMax,
    sales: sales.map((entry) => ({ x: history.length > 1
      ? Math.min(1, Math.max(0, (entry.minute / 1440 - firstDay) / (history.length - 1))) : 0,
      y: pos(entry.amount / entry.quantityTons!), label: `Продано ${formatNumber(entry.quantityTons!, 3)} т`,
      price: entry.amount / entry.quantityTons! })),
    news: (state.marketShocks ?? []).filter((shock) => shock.marketId === id && shock.untilMinute > state.gameMinute)
      .map(() => {
        const risk = state.riskEvents?.filter((risk) => risk.kind === 'MARKET_NEWS' && risk.targetId === id)
          .sort((a, b) => b.createdAtMinute - a.createdAtMinute)[0];
        return risk ? marketNewsDescription(state.seed, risk) : `Новина: змінилася закупівельна ціна · ${marketName(id)}`;
      }),
    yTicks: [0, 1, 2, 3].map((i) => ({ y: i / 3, label: marketPriceText(id, yMax - (yMax - yMin) * i / 3) })),
    xTicks, corridor: { minY: visible(bounds.min), maxY: visible(bounds.max) }, seedY: visible(entry.seedPriceUah),
    lastPrice, changePct: history.length > 1 ? Number(((lastPrice / history[0]! - 1) * 100).toFixed(1)) : null,
    empty: history.length < 2,
    summary: `Ціна: ${marketName(id)} за ${rangeDays} діб: від ${marketPriceText(id, lo)} до ${marketPriceText(id, hi)}, зараз ${marketPriceText(id, lastPrice)}` };
}
