import type { WorldState } from '../../../core/types';
import { renderSheet } from '../../components/Sheet';
import { formatGameDate } from '../../format';
import { escapeHtml } from '../../html';
import { selectNewsTicker } from '../../selectors/newsTicker';

export function renderJournalSheet(state: WorldState): string {
  const events = selectNewsTicker(state, 50);
  const days = new Map<string, { title: string; events: typeof events }>();
  for (const event of events) {
    const key = event.date || 'undated';
    const day = days.get(key) ?? { title: event.date ? formatGameDate(event.date) : 'Інші події', events: [] };
    day.events.push(event);
    days.set(key, day);
  }
  const content = [...days.values()].map((day) => `<section class="journal-day">
    <h3>${escapeHtml(day.title)}</h3>${day.events.map((event) => `<article class="journal-entry">
      ${event.time ? `<time datetime="${event.date}T${event.time}:00Z">${event.time}</time>` : ''}
      <p>${escapeHtml(event.text)}</p></article>`).join('')}</section>`).join('')
    || '<p class="empty-state">Подій поки немає.</p>';
  return `<div class="journal-sheet-overlay">
    <button type="button" class="ui-button ui-button--secondary sheet-scrim" data-action="close-journal" aria-label="Закрити журнал подій"></button>
    ${renderSheet({ id: 'journal', title: 'Журнал подій', titleId: 'journal-title', state: 'full',
      size: 'narrow', modal: true, closable: true, closeAction: 'close-journal',
      closeLabel: 'Закрити журнал', content: `<div class="journal-list">${content}</div>` })}
  </div>`;
}
