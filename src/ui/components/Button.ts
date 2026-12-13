import { escapeHtml } from '../html';
import type { ActionAvailability } from '../selectors/action';
import { renderDisabledReason } from './DisabledReason';

export interface ButtonOptions {
  className?: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'm' | 's';
  icon?: string;
  loading?: boolean;
  attributes?: string;
  content: string;
  availability?: ActionAvailability;
  reasonId?: string;
}

export function renderButton({ className = '', variant = 'secondary', size = 'm', icon = '', loading = false, attributes = '', content, availability, reasonId }: ButtonOptions): string {
  if (availability && !availability.enabled && !reasonId) throw new Error('DISABLED_ACTION_DESCRIPTION_REQUIRED');
  const descriptionId = reasonId ?? '';
  const disabled = availability && !availability.enabled
    ? `${/\bdisabled\b/.test(attributes) ? '' : ' disabled'} aria-disabled="true" aria-describedby="${escapeHtml(descriptionId)}"` : '';
  return `<button type="button" class="ui-button ui-button--${variant} ui-button--${size} ${escapeHtml(className)}"${loading ? ' disabled aria-busy="true"' : ''}${attributes}${disabled}>${loading ? '<span class="ui-spinner" aria-hidden="true"></span>' : icon}${content}</button>${availability && !availability.enabled ? renderDisabledReason(descriptionId, availability) : ''}`;
}

export function renderLinkButton(options: { className: string; href: string; content: string }): string {
  return `<a class="ui-button ui-button--secondary ${escapeHtml(options.className)}" href="${escapeHtml(options.href)}">${options.content}</a>`;
}
