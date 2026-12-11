import { escapeHtml } from '../html';

interface ButtonOptions {
  className: string;
  attributes?: string;
  content: string;
}

export function renderButton({ className, attributes = '', content }: ButtonOptions): string {
  return `<button type="button" class="${className}"${attributes}>${content}</button>`;
}

export function renderLinkButton(options: { className: string; href: string; content: string }): string {
  return `<a class="${escapeHtml(options.className)}" href="${escapeHtml(options.href)}">${options.content}</a>`;
}
