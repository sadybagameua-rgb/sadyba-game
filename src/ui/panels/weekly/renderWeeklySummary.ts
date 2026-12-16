import type { WorldStateV41 } from '../../../core/types';
import { selectWeeklySummary } from '../../selectors/weeklySummary';
import { selectPeriodSummary } from '../../selectors/periodSummary';
import { renderSheet } from '../../components';
import { formatGameDate, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { icon } from '../../icons';
import './weekly.css';

export function renderPeriodContent(view: ReturnType<typeof selectPeriodSummary>): string {
  return `<div class="weekly-content"><p>Каса: ${formatMoney(view.cashFromUah)} → ${formatMoney(view.cashToUah)}</p>
    <p>Доходи ${formatMoney(view.incomeUah)} · витрати ${formatMoney(view.expenseUah)} · зміна каси ${formatMoney(view.deltaCashUah)}.</p>
    ${view.categories.map((line) => `<p>${escapeHtml(line.label)}: ${formatMoney(line.amountUah)}</p>`).join('')}
    <h3>Що зроблено</h3>${view.done.map((text) => `<p>${escapeHtml(text)}</p>`).join('') || '<p>Завершених робіт і продажів за цей період немає.</p>'}
    <h3>Загрози зараз</h3>${view.threats.map((text) => `<p>${escapeHtml(text)}</p>`).join('') || '<p>Зафіксованих загроз немає.</p>'}
    ${view.advice ? `<aside class="weekly-advice"><span aria-hidden="true">${icon('sprout', 24)}</span><strong>Степан Іванович</strong><p>${escapeHtml(view.advice.text)}</p><details><summary class="ui-button ui-button--secondary">Чому?</summary><p>Чому: ${escapeHtml(view.advice.why)}</p><p>Без цього: ${escapeHtml(view.advice.ifNot)}</p></details></aside>` : ''}</div>`;
}

export function renderWeeklySummary(state: WorldStateV41): string {
  const view = selectWeeklySummary(state, Math.max(0, Math.floor(state.gameMinute / (7 * 1440)) - 1));
  return renderSheet({ id: 'weekly-summary', title: 'Як минув тиждень', titleId: 'weekly-summary-title',
    state: 'full', size: 'narrow', modal: true, closable: true, closeAction: 'close-period-report',
    content: `<p>${formatGameDate(view.fromDate)} — ${formatGameDate(view.toDate)}</p>${renderPeriodContent(view)}<h3>Наступного тижня</h3>${view.nextWeek.map((line) => `<p>${escapeHtml(line)}</p>`).join('') || '<p>Відомих датованих подій немає.</p>'}<a class="ui-button ui-button--secondary" href="#/mapa/hospodarstvo/kalendar">Календар</a>` });
}
