import { renderButton, type ButtonOptions } from './Button';
import { escapeHtml } from '../html';
import { icon } from '../icons';

export function renderEmptyState(text: string, action: ButtonOptions): string {
  return `<div class="ui-empty-state">${icon('sprout', 24)}<p>${escapeHtml(text)}</p>${renderButton(action)}</div>`;
}
