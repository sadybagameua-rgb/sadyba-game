import type { WorldState } from '../../../core/types';
import { formatGameDateTime, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { renderCard } from '../../components';
import { selectFieldHistory } from '../../selectors/fieldHistory';
import { TASK_LABELS } from './renderFieldProgress';

const TASK_DONE = /^Завдання завершено: (SOIL_ANALYSIS|SOWING|HARVEST)\.$/;

function displayText(text: string): string {
  const done = TASK_DONE.exec(text);
  return done ? `Завдання завершено: ${TASK_LABELS[done[1] as keyof typeof TASK_LABELS]}.` : text;
}

export function renderFieldHistory(state: WorldState, fieldId: string): string {
  const history = selectFieldHistory(state, fieldId);
  if (history.length === 0) return '<p>Записів ще немає</p>';
  const currentDay = Math.floor(state.gameMinute / 1440) * 1440;
  return `<ol class="polya-history">${history.map((entry) => renderCard(`
    ${entry.gameMinute === null ? '<span>Час: —</span>' : `<time>${formatGameDateTime(state.calendarDate, entry.gameMinute - currentDay)}</time>`}
    <p>${escapeHtml(displayText(entry.text))}</p>
    ${entry.amountUah === null ? '' : `<strong>${entry.kind === 'EXPENSE' ? '−' : '+'}${formatMoney(entry.amountUah)}</strong>`}
  `, 'polya-state-card', 'li')).join('')}</ol>`;
}
