import { renderButton, renderSheet } from '../../components';
import { dateForGameMinute } from '../../../core/calendar';
import { getAgronomy } from '../../../data/catalog';
import type { CycleReportView } from '../../selectors/cycleReport';
import type { ExpansionOption } from '../../selectors/nextExpansion';
import { escapeHtml } from '../../html';

export function renderCycleSummary(report: CycleReportView, expansion: ExpansionOption[] = []): string {
  const rows = report.lines.map((line) => `<tr><th scope="row">${escapeHtml(line.label)}</th><td>${Math.round(line.amountUah).toLocaleString('uk-UA')} ₴</td></tr>`).join('');
  const options = expansion.map((item) => `<article class="cycle-expansion">
    <h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.detail)}</p>
    ${renderButton({ className: 'cycle-expansion-action', attributes: ` data-expansion="${item.id}"${item.enabled ? '' : ' disabled'}`, content: item.id === 'SECOND_FIELD' ? 'Орендувати' : item.id === 'REPEAT_CYCLE' ? item.action === 'RENT_FIELD' ? 'Продовжити оренду' : 'До полів' : 'До Техніки' })}
    ${item.id === 'SECOND_FIELD' ? renderButton({ className: 'cycle-expansion-action', attributes: ` data-expansion-map="${item.parcelId}"`, content: 'Показати на мапі' }) : ''}
  </article>`).join('');
  const profitClass = report.profitUah >= 0 ? 'is-positive' : 'is-negative';
  const possibleYield = getAgronomy(report.report.cropId).referenceYieldTPerHa;
  return `<div class="cycle-summary-overlay">
    <button class="ui-button ui-button--secondary sheet-scrim" data-action="close-cycle-summary" aria-label="Закрити підсумок"></button>
    ${renderSheet({
      id: 'cycle-summary', title: `Урожай ${dateForGameMinute(report.report.harvestedAtMinute).slice(0, 4)} · ${report.report.cropId === 'C-08' ? 'Соя' : 'Ярий ячмінь'} · ${report.report.areaHa} га`,
      titleId: 'cycle-summary-title', state: 'full', size: 'wide', modal: true, closable: true,
      closeAction: 'close-cycle-summary',
      content: `<div class="cycle-summary">
        <div class="cycle-summary-totals"><div><span>Виручка</span><strong>${Math.round(report.revenueUah).toLocaleString('uk-UA')} ₴</strong></div><div><span>Витрати</span><strong>${Math.round(report.costsUah).toLocaleString('uk-UA')} ₴</strong></div><div class="${profitClass}"><span>Прибуток</span><strong data-profit-counter="${Math.round(report.profitUah)}">${Math.round(report.profitUah).toLocaleString('uk-UA')} ₴</strong><small>Маржа ${report.marginPct} %</small></div></div>
        <table><tbody>${rows}</tbody></table>
        <p>Урожай ${report.report.areaHa > 0 ? (report.report.harvestedTons / report.report.areaHa).toLocaleString('uk-UA') : '0'} т/га із ${possibleYield.toLocaleString('uk-UA')} можливих · ${report.factorsText}</p><p>${escapeHtml(report.explanation)}</p>
        <section><h2>Наступна ціль</h2>${options}</section>
      </div>`,
    })}
  </div>`;
}
