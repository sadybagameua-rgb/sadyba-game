import { getMarketEntry, MARKET_IDS } from '../data/catalog';
import { dateForGameMinute } from './calendar';
import { marketName, marketPrice } from './market';
import type { WorldStateV41 } from './types';

export function stepMarketSignals(current: WorldStateV41, previousMinute: number, checkAlerts = true): WorldStateV41 {
  const state = structuredClone(current);
  const previousDayStart = Math.floor(previousMinute / 1440) * 1440;
  state.marketShocks = state.marketShocks.filter((shock) => shock.untilMinute > state.gameMinute)
    .map((shock) => ({ ...shock, pct: shock.pct * (shock.untilMinute - state.gameMinute) / (shock.untilMinute - previousDayStart) }));
  for (const id of MARKET_IDS) {
    const history = state.market.history[id];
    history[history.length - 1] = marketPrice(state, id);
  }
  return checkAlerts ? checkPriceAlerts(state) : state;
}

export function checkPriceAlerts(current: WorldStateV41): WorldStateV41 {
  const state = structuredClone(current);
  state.priceAlerts = state.priceAlerts.filter((alert) => {
    const id = MARKET_IDS.find((id) => id === alert.marketId);
    if (!id) throw new Error(`INVALID_PRICE_ALERT:${alert.marketId}`);
    const price = marketPrice(state, id);
    const reached = alert.direction === 'ABOVE' ? price >= alert.targetUahPerTon : price <= alert.targetUahPerTon;
    if (!reached) return true;
    state.eventLog.push(`${dateForGameMinute(state.gameMinute)} — Ціновий сигнал: ${marketName(id)} · ${price.toLocaleString('uk-UA')} ₴/${getMarketEntry(id).unit} — ваша ціль досягнута.`);
    return false;
  });
  return state;
}
