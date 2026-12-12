import type { WorldStateV41 } from '../../../core/types';
import { selectFarmCalendar, selectUndatedCalendar, type CalendarEntry } from '../../selectors/farmCalendar';
import { formatGameDate } from '../../format';
import { escapeHtml } from '../../html';
import './finance.css';

export function renderFarmCalendar(state: WorldStateV41): string {
  const days = selectFarmCalendar(state);
  const undated = selectUndatedCalendar(state);
  const row = (entry: CalendarEntry) => `<a class="ui-button ui-button--secondary calendar-row" href="${escapeHtml(entry.openTarget.route)}"${entry.openTarget.fieldId ? ` data-calendar-field="${escapeHtml(entry.openTarget.fieldId)}"` : ''}><span aria-hidden="true">${entry.kind === 'RISK' ? '!' : '·'}</span><span><strong>${escapeHtml(entry.title)}</strong><small>${escapeHtml(entry.detail)}</small></span></a>`;
  let lastWeek = -1;
  const dated = days.map((day) => {
    const delta = Math.round((Date.parse(`${day.date}T00:00:00Z`) - Date.parse(`${state.calendarDate}T00:00:00Z`)) / 86_400_000);
    const week = Math.floor(delta / 7);
    const header = week === lastWeek ? '' : `<h3>${week === 0 ? 'Цей тиждень' : week === 1 ? 'Наступний тиждень' : `Через ${week} тижні`}</h3>`;
    lastWeek = week;
    return `${header}<section><h4>${formatGameDate(day.date, state.calendarDate)} · ${delta === 0 ? 'сьогодні' : `через ${delta} дн.`}</h4>${day.entries.map(row).join('')}</section>`;
  }).join('');
  return `<section class="finance-panel" aria-labelledby="calendar-title"><h2 id="calendar-title">Календар господарства · 56 діб</h2>${dated || '<p>У найближчі 56 діб відомих подій немає.</p>'}${undated.length ? `<h3>Без дати</h3>${undated.map(row).join('')}` : ''}</section>`;
}
