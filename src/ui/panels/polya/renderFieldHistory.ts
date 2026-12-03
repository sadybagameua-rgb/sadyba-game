import type { WorldState } from '../../../core/types';
import { formatGameDateTime, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { selectFieldHistory } from '../../selectors/fieldHistory';

export function renderFieldHistory(state: WorldState, fieldId: string): string {
  const history = selectFieldHistory(state, fieldId);
  if (history.length === 0) return '<p>Записів ще немає</p>';
  const currentDay = Math.floor(state.gameMinute / 1440) * 1440;
  return `<ol class="polya-history">${history.map((entry) => `<li class="polya-state-card">
    ${entry.gameMinute === null ? '<span>Час: —</span>' : `<time>${formatGameDateTime(state.calendarDate, entry.gameMinute - currentDay)}</time>`}
    <p>${escapeHtml(entry.text)}</p>
    ${entry.amountUah === null ? '' : `<strong>${entry.kind === 'EXPENSE' ? '−' : '+'}${formatMoney(entry.amountUah)}</strong>`}
  </li>`).join('')}</ol>`;
}
