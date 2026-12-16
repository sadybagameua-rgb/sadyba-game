import { renderButton } from './Button';
import { escapeHtml } from '../html';

export function renderChip(label: string, attributes = ''): string {
  return renderButton({ variant: 'ghost', className: 'ui-chip', attributes: ` aria-label="${escapeHtml(label)}"${attributes}`, content: `<span>${escapeHtml(label)}</span>` });
}
