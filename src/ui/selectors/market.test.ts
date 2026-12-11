import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createMarketAt } from '../../core/market';
import { selectMarket } from './market';
import { selectPriceChart } from './marketChart';
import { renderPriceChart } from '../components/PriceChart';

describe('ціни на базарі', () => {
  it('показує ту саму перехідну ціну, за якою гравець купує пальне', () => {
    const state = createInitialState();
    state.legacyPriceTransition = { startGameMinute: state.gameMinute };
    const row = selectMarket(state).groups.flatMap((group) => group.rows).find((item) => item.id === 'SKU-55')!;
    expect(row.priceUah).toBe(56);
    expect(row.sparkline.at(-1)).toBe(56);
    expect(selectPriceChart(state, 'SKU-55', 90).lastPrice).toBe(56);
  });
  it('не вигадує графік до накопичення історії', () => {
    const state = createInitialState();
    state.market = createMarketAt(0, state.calendarDate);
    const chart = selectPriceChart(state, 'SKU-55', 30);
    expect(chart.empty).toBe(true);
    expect(renderPriceChart(chart)).toContain('data-chart-empty');
  });
});
