import { renderBadge, renderButton, renderCard, renderLinkButton, renderProgress } from '../../components';
import { renderPriceChart, renderSparkline } from '../../components/PriceChart';
import { formatGameDate, formatPercent, formatMoney, formatPricePerTon, formatTons } from '../../format';
import { renderStatTile } from '../../components/StatTile';
import type { MarketId, WorldStateV41 } from '../../../core/types';
import type { MarketView } from '../../selectors/market';
import type { PriceChartView } from '../../selectors/marketChart';
import { selectSaleOverview } from '../../selectors/sales';
import { marketPrice } from '../../../core/market';

export interface BazarUiState { selectedId: MarketId; range: 30 | 90 | 365; quantityTons?: number }

export function renderSalePreview(sale: ReturnType<typeof selectSaleOverview>): string {
  return `<p role="status">Очікувана виручка: ${sale.quote.ok ? formatMoney(sale.quote.revenueUah) : '—'}. Після угоди: ${formatPricePerTon(sale.quote.priceAfterUahPerTon)}.</p>
    ${renderButton({ className: 'staff-action', attributes: ' data-market-sell data-focus-key="market-sell"',
      availability: sale.availability, reasonId: 'market-sale-reason', content: 'Продати' })}`;
}

function renderTradeControls(state: WorldStateV41, ui: BazarUiState): string {
  const alert = state.priceAlerts.find((alert) => alert.marketId === ui.selectedId);
  const price = marketPrice(state, ui.selectedId);
  const isCrop = ui.selectedId === 'C-03' || ui.selectedId === 'C-08';
  const sale = isCrop ? selectSaleOverview(state, ui.selectedId as 'C-03' | 'C-08', ui.quantityTons ?? 0.1) : null;
  const trading = sale ? `<section class="market-trade" aria-labelledby="market-sale-title"><h3 id="market-sale-title">Продати</h3>
    <p>На складі: ${formatTons(sale.quote.availableTons)} · сьогодні ${formatPricePerTon(sale.priceUahPerTon)}</p>
    <label>Кількість, т <input type="number" min="0.1" max="${sale.quote.availableTons}" step="0.1" value="${ui.quantityTons ?? 0.1}" data-market-sale-quantity data-focus-key="market-sale-quantity" aria-label="Кількість урожаю для продажу, тонни"></label>
    <p>Середня за 30 діб: ${formatPricePerTon(sale.mean30UahPerTon)} · за 90 діб: ${formatPricePerTon(sale.min90UahPerTon)} – ${formatPricePerTon(sale.max90UahPerTon)}</p>
    <div data-market-sale-summary>${renderSalePreview(sale)}</div></section>` : '';
  return `${trading}<section class="market-trade" aria-labelledby="market-alert-title"><h3 id="market-alert-title">Ціновий сигнал</h3>
    <label>Повідомити, коли ціна <select data-market-alert-direction aria-label="Напрям цінового сигналу"><option value="ABOVE"${(alert?.direction ?? (isCrop ? 'ABOVE' : 'BELOW')) === 'ABOVE' ? ' selected' : ''}>Не нижча за</option><option value="BELOW"${(alert?.direction ?? (isCrop ? 'ABOVE' : 'BELOW')) === 'BELOW' ? ' selected' : ''}>Не вища за</option></select></label>
    <label>Ціна, ₴ <input type="number" min="0.01" step="0.01" value="${alert?.targetUahPerTon ?? price}" data-market-alert-target aria-label="Цільова ціна"></label>
    ${renderButton({ className: 'staff-action', attributes: ' data-market-alert-set', content: alert ? 'Оновити сигнал' : 'Поставити сигнал' })}
    ${alert ? renderButton({ variant: 'secondary', attributes: ' data-market-alert-clear', content: 'Прибрати сигнал' }) : ''}</section>`;
}

export function renderBazarPanel(view: MarketView, chart: PriceChartView, ui: BazarUiState, state?: WorldStateV41): string {
  const selected = view.groups.flatMap((group) => group.rows).find((row) => row.id === ui.selectedId);
  if (!selected) throw new Error('MARKET_SELECTION_MISSING');
  const groups = view.groups.map((group) => `<section><h2>${group.title}</h2>${group.rows.map((row) => {
    const change = row.change1dPct;
    const trend = change === null || change === 0 ? 'flat' : change > 0 ? 'up' : 'down';
    const text = change === null ? '—' : `${change > 0 ? '↑' : change < 0 ? '↓' : '→'} ${formatPercent(Math.abs(change))}`;
    return renderButton({ className: 'market-row', attributes: ` data-market-item="${row.id}" data-focus-key="market-${row.id}" aria-pressed="${row.id === ui.selectedId}"`,
      content: `<strong>${row.name}</strong><span>${row.priceText}</span>${renderBadge(text, 'market-change')}<span class="market-corridor">У коридорі${renderProgress({ className: 'staff-progress', label: 'Позиція ціни у коридорі', value: Math.round(row.corridorPct), text: '', fillClass: 'staff-progress-fill', labelClass: 'staff-progress-label' })}</span>${renderSparkline(row.sparkline, trend)}` });
  }).join('')}</section>`).join('');
  const months = ['січні', 'лютому', 'березні', 'квітні', 'травні', 'червні', 'липні', 'серпні', 'вересні', 'жовтні', 'листопаді', 'грудні'];
  const date = formatGameDate(view.date);
  return `<section class="market-panel"><header><div class="section-summary-grid">${renderStatTile({ label: 'Дані на', value: date })}</div><p>Ціни змінюються щодоби в коридорі; великі угоди зсувають їх.</p></header>${groups}${renderCard(`<h2>${selected.name}</h2><div class="market-ranges">${([30, 90, 365] as const).map((range) => renderButton({ className: 'staff-action', attributes: ` data-market-range="${range}" data-focus-key="range-${range}" aria-pressed="${ui.range === range}"`, content: range === 365 ? 'Рік' : `${range} діб` })).join('')}</div>${renderPriceChart(chart)}${state ? renderTradeControls(state, ui) : ''}<p>Опорна ціна: ${selected.seedText} на ${formatGameDate(selected.seedAsOf)}</p><p>Коридор: ${selected.corridorMinText} – ${selected.corridorMaxText}</p><p>Ваш вплив: ${selected.playerImpactPct > 0 ? '+' : ''}${formatPercent(selected.playerImpactPct)} (від ваших угод; спадає щодоби)</p><p>Зміна за 30 діб: ${selected.change30dPct === null ? 'недостатньо даних' : formatPercent(selected.change30dPct)}</p>${selected.season ? `<p>Сезонність: ціна мінімальна у ${months[Number(selected.season.slice(0, 2)) - 1]}.</p>` : ''}${state?.logistics ? '<p data-fuel-station-note>Пальне продають лише на АЗС: трактор заїжджає туди сам через «Техніка → Поїхати…».</p>' : `<p>${renderLinkButton({ className: 'staff-action', href: '#/mapa/hospodarstvo/sklad', content: 'Купити пальне — Господарство · Склад' })}</p>`}`, 'staff-detail-card')}</section>`;
}
