import { renderBadge, renderButton, renderCard, renderLinkButton, renderProgress } from '../../components';
import { renderPriceChart, renderSparkline } from '../../components/PriceChart';
import { escapeHtml } from '../../html';
import { formatGameDate } from '../../format';
import { renderStatTile } from '../../components/StatTile';
import type { MarketId } from '../../../core/types';
import type { MarketView } from '../../selectors/market';
import type { PriceChartView } from '../../selectors/marketChart';

export function renderBazarPanel(view: MarketView, chart: PriceChartView, ui: { selectedId: MarketId; range: 30 | 90 | 365 }): string {
  const selected = view.groups.flatMap((group) => group.rows).find((row) => row.id === ui.selectedId);
  if (!selected) throw new Error('MARKET_SELECTION_MISSING');
  const groups = view.groups.map((group) => `<section><h2>${group.title}</h2>${group.rows.map((row) => {
    const change = row.change1dPct;
    const trend = change === null || change === 0 ? 'flat' : change > 0 ? 'up' : 'down';
    const text = change === null ? '—' : `${change > 0 ? '↑' : change < 0 ? '↓' : '→'} ${Math.abs(change).toLocaleString('uk-UA')} %`;
    return renderButton({ className: 'market-row', attributes: ` data-market-item="${row.id}" data-focus-key="market-${row.id}" aria-pressed="${row.id === ui.selectedId}"`,
      content: `<strong>${row.name}</strong><span>${row.priceText}</span>${renderBadge(text, 'market-change')} ${renderProgress({ className: 'staff-progress', label: 'Позиція ціни у коридорі', value: Math.round(row.corridorPct), text: 'У коридорі', fillClass: 'staff-progress-fill', labelClass: 'staff-progress-label' })}${renderSparkline(row.sparkline, trend)}` });
  }).join('')}</section>`).join('');
  const months = ['січні', 'лютому', 'березні', 'квітні', 'травні', 'червні', 'липні', 'серпні', 'вересні', 'жовтні', 'листопаді', 'грудні'];
  const date = formatGameDate(view.date);
  return `<section class="market-panel"><header><h2 class="sr-only">Базар</h2><div class="section-summary-grid">${renderStatTile({ label: 'Дані на', value: date })}</div><p>Ціни змінюються щодоби в коридорі; великі угоди зсувають їх.</p></header>${groups}${renderCard(`<h2>${selected.name}</h2><div class="market-ranges">${([30, 90, 365] as const).map((range) => renderButton({ className: 'staff-action', attributes: ` data-market-range="${range}" data-focus-key="range-${range}" aria-pressed="${ui.range === range}"`, content: range === 365 ? 'Рік' : `${range} діб` })).join('')}</div>${renderPriceChart(chart)}<p>Опорна ціна: ${selected.seedText} на ${selected.seedAsOf} — ${escapeHtml(selected.seedSource)}</p><p>Коридор: ${selected.corridorMinText} – ${selected.corridorMaxText}</p><p>Ваш вплив: ${selected.playerImpactPct > 0 ? '+' : ''}${selected.playerImpactPct.toLocaleString('uk-UA')} % (від ваших угод; спадає щодоби)</p><p>Зміна за 30 діб: ${selected.change30dPct === null ? 'недостатньо даних' : `${selected.change30dPct.toLocaleString('uk-UA')} %`}</p>${selected.season ? `<p>Сезонність: ціна мінімальна у ${months[Number(selected.season.slice(0, 2)) - 1]}.</p>` : ''}<p>${renderLinkButton({ className: 'staff-action', href: '#/dvir/sklad', content: 'Купити пальне — Садиба · Склад' })}</p>`, 'staff-detail-card')}</section>`;
}
