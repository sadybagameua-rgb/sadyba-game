import { escapeHtml } from '../html';
import { icon } from '../icons';
import { formatEventMessage } from '../selectors/newsTicker';

export function renderToast(options: {
  id: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  text: string;
  actionLabel?: string;
  actionAttr?: string;
  autoDismissMs: number;
}): string {
  const { id, kind, text, actionLabel, actionAttr, autoDismissMs } = options;
  if (!Number.isFinite(autoDismissMs) || autoDismissMs < 0) throw new RangeError('INVALID_TOAST_TIMEOUT');
  let action = '';
  if (actionLabel !== undefined) {
    const match = actionAttr?.match(/^(data-[a-z][a-z0-9-]*)="([^"]*)"$/);
    if (!match) throw new Error('INVALID_TOAST_ACTION_ATTRIBUTE');
    action = `<button type="button" class="ui-button ui-button--secondary toast-action" ${match[1]}="${escapeHtml(match[2] ?? '')}">${escapeHtml(actionLabel)}</button>`;
  } else if (actionAttr !== undefined) {
    throw new Error('TOAST_ACTION_LABEL_REQUIRED');
  }
  return `<div class="toast toast-${kind}" data-toast="${escapeHtml(id)}" data-autodismiss-ms="${autoDismissMs}" role="${kind === 'error' ? 'alert' : 'status'}">${escapeHtml(formatEventMessage(text))}${action}<button type="button" class="ui-button ui-button--secondary toast-close" aria-label="Закрити">${icon('close', 18)}</button></div>`;
}
