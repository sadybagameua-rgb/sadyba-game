import { escapeHtml } from '../html';
import type { ActionAvailability } from '../selectors/action';

export function renderDisabledReason(id: string, action: ActionAvailability): string {
  if (action.enabled) return '';
  if (!action.reason) throw new Error('DISABLED_ACTION_REASON_REQUIRED');
  return `<div class="ui-disabled-reason" id="${escapeHtml(id)}"><p>${escapeHtml(action.reason)}</p>${action.nextStep?.route
    ? `<a class="ui-button ui-button--secondary" href="${escapeHtml(action.nextStep.route)}">${escapeHtml(action.nextStep.label)}</a>` : ''}</div>`;
}
