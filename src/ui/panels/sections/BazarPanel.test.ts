import { expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { selectMarket } from '../../selectors/market';
import { selectPriceChart } from '../../selectors/marketChart';
import { renderBazarPanel } from './BazarPanel';

it('uses a full-width panel structure, a responsive chart, and the Sadyba fuel route', () => {
  const state = createInitialState();
  const market = selectMarket(state);
  const selected = market.groups.flatMap((group) => group.rows)[0];
  if (!selected) throw new Error('MARKET_SELECTION_MISSING');
  const html = renderBazarPanel(market, selectPriceChart(state, selected.id, 90), { selectedId: selected.id, range: 90 });
  expect(html).toContain('<h2 class="sr-only">Базар</h2>');
  expect(html).toContain('class="price-chart"');
  expect(html).toContain('href="#/dvir/sklad"');
  expect(html).toContain('Купити пальне — Садиба · Склад');
  expect(html).not.toContain('<h1>');
});
