import { escapeHtml } from '../html';

export interface ButtonOptions {
  className?: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'm' | 's';
  icon?: string;
  loading?: boolean;
  attributes?: string;
  content: string;
}

export function renderButton({ className = '', variant = 'secondary', size = 'm', icon = '', loading = false, attributes = '', content }: ButtonOptions): string {
  return `<button type="button" class="ui-button ui-button--${variant} ui-button--${size} ${escapeHtml(className)}"${loading ? ' disabled aria-busy="true"' : ''}${attributes}>${loading ? '<span class="ui-spinner" aria-hidden="true"></span>' : icon}${content}</button>`;
}

export function renderLinkButton(options: { className: string; href: string; content: string }): string {
  return `<a class="ui-button ui-button--secondary ${escapeHtml(options.className)}" href="${escapeHtml(options.href)}">${options.content}</a>`;
}
