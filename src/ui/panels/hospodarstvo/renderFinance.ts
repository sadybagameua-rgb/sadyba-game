import type { WorldStateV41 } from '../../../core/types';
import { projectV41ForExecution } from '../../../core/saveV41Migration';
import { dateForGameMinute } from '../../../core/calendar';
import { selectCashFlow, selectFieldEconomics, selectOperationCostComparison } from '../../selectors/finance';
import { fieldLabel } from '../../selectors/labels';
import { formatGameDate, formatMoney, formatPricePerTon } from '../../format';
import { escapeHtml } from '../../html';
import { renderLinkButton } from '../../components';
import './finance.css';

export function renderFinance(state: WorldStateV41): string {
  const flow = selectCashFlow(state);
  const values = [flow.cashNowUah, ...flow.payments.map((payment) => payment.cashAfterUah)];
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const points = values.map((cash, index) => `${12 + 576 * index / Math.max(1, values.length - 1)},${12 + 76 * (max - cash) / (max - min)}`).join(' ');
  const description = `Каса сьогодні ${formatMoney(flow.cashNowUah)}. Найменша каса після відомих нарахувань ${formatMoney(flow.minimumCashUah)}.`;
  const execution = projectV41ForExecution(state);
  return `<section class="finance-panel" aria-labelledby="finance-title"><h2 id="finance-title">Каса сьогодні: ${formatMoney(flow.cashNowUah)}</h2>
    <svg class="finance-chart" viewBox="0 0 600 100" role="img" aria-label="${escapeHtml(description)}"><title>${escapeHtml(description)}</title><polyline points="${points}"/></svg>
    <p>${escapeHtml(description)}</p>${flow.shortage ? `<p class="finance-shortage" role="status">${formatGameDate(flow.shortage.date)} каси не вистачить на зарплату на ${formatMoney(flow.shortage.shortfallUah)}.</p>` : ''}
    <h3>Найближчі платежі</h3>${flow.payments.map((payment) => `<p>${formatGameDate(payment.date)} · ${escapeHtml(payment.label)} · ${formatMoney(payment.amountUah)}</p>`).join('') || '<p>Відомих автоматичних платежів у наступні 56 діб немає.</p>'}
    ${flow.receipts.map((receipt) => `<p>Погоджений дохід: ${escapeHtml(receipt.label)} · ${formatMoney(receipt.amountUah)}</p>`).join('')}
    <h3>За вашим рішенням</h3>${flow.optional.map((payment) => `<p>${escapeHtml(payment.label)} · ${payment.minute === null ? 'без дати' : formatGameDate(dateForGameMinute(payment.minute))} · ${formatMoney(payment.amountUah)}</p>`).join('') || '<p>Немає робіт або продовжень, які потребують вашого рішення.</p>'}
    <h3>Склад за сьогоднішньою ціною</h3><p>${formatMoney(flow.inventoryUah)} (якщо продати все; без прогнозу ціни й без тиску майбутніх угод).</p>
    ${renderLinkButton({ className: 'staff-action', href: '#/bazar', content: 'До Базару' })}
    <h3>Собівартість по полях</h3>${state.fields.filter((field) => field.tenure !== 'NONE').map((field) => {
      const economics = selectFieldEconomics(execution, field.fieldId);
      const comparison = selectOperationCostComparison(execution, field.fieldId, 'TILL');
      return `<article><h4>${escapeHtml(fieldLabel(field, state))}</h4><p>Витрати ${formatMoney(economics.costUahPerHa)}/га · поточний цикл ${formatMoney(economics.costsUah)}.</p><p>Беззбиткова ціна ${economics.breakEvenUahPerTon === null ? 'ще невідома' : formatPricePerTon(economics.breakEvenUahPerTon)}${economics.priceUahPerTon === null ? '' : ` · на Базарі зараз ${formatPricePerTon(economics.priceUahPerTon)}`}.</p><p>Підрядник чи своя техніка — орієнтир для культивації: ${escapeHtml(comparison.detail)}</p></article>`;
    }).join('') || '<p>Спочатку орендуйте поле.</p>'}<p class="finance-note">${escapeHtml(flow.note)}</p></section>`;
}
