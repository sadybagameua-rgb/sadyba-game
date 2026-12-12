import type { WorldStateV41 } from '../../../core/types';
import { selectReturnReport } from '../../selectors/returnReport';
import { renderPeriodContent } from './renderWeeklySummary';
import { renderSheet } from '../../components';
import { escapeHtml } from '../../html';

export function renderReturnReport(state: WorldStateV41): string {
  const view = selectReturnReport(state);
  if (!view) throw new Error('RETURN_REPORT_NOT_FOUND');
  return renderSheet({ id: 'weekly-summary', title: 'Поки вас не було', titleId: 'weekly-summary-title',
    state: 'full', size: 'narrow', modal: true, closable: true, closeAction: 'close-period-report',
    content: `<p>За ${view.days} днів, поки вас не було.</p>${view.capped ? '<p>Гра врахувала перші 14 діб.</p>' : ''}${renderPeriodContent(view)}
      <h3>Що вирішено за вас</h3>${view.autoChoices.map((line) => `<p>${escapeHtml(line)}</p>`).join('') || '<p>Автоматичних ризикових рішень не було.</p>'}
      <h3>Що чекає зараз</h3>${view.waiting.map((item) => `<p>${escapeHtml(item.title)} · ${escapeHtml(item.detail)}</p>`).join('') || '<p>Черга справ порожня.</p>'}
      <a class="ui-button ui-button--secondary" href="#/mapa/hospodarstvo/spravy">До справ</a>` });
}
