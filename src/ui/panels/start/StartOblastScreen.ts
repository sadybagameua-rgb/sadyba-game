import { renderButton, renderCard } from '../../components';
import { formatFieldCount } from '../../format';
import { escapeHtml } from '../../html';
import { selectStartOblasts } from '../../selectors/startOblasts';
import './start.css';

export function renderStartOblastScreen(): string {
  const options = selectStartOblasts().map(({ id, name, fieldCount }) => renderButton({
    className: 'start-option',
    attributes: ` data-start-oblast="${escapeHtml(id)}" aria-pressed="false"`,
    content: `<span>${escapeHtml(name)}</span><span>${formatFieldCount(fieldCount)}</span>`,
  })).join('');
  return `<main class="start-screen" data-start-screen>${renderCard(`
    <h1>Оберіть стартову область</h1>
    <p>Оберіть область, у якій почнеться ваше господарство.</p>
    <div class="start-options">${options}</div>
    ${renderButton({ className: 'start-submit', attributes: ' data-action="start-game" disabled', content: 'Почати' })}
  `, 'start-card')}</main>`;
}
