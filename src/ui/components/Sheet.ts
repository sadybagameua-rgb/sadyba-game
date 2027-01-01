import { escapeHtml } from '../html';
import { icon } from '../icons';

export interface SheetOptions {
  id: string;
  title: string;
  titleId: string;
  state: 'peek' | 'half' | 'full';
  size: 'narrow' | 'wide';
  headerExtra?: string;
  tabs?: string;
  content: string;
  footer?: string;
  closable: boolean;
  modal?: boolean;
  closeAction?: string;
  closeLabel?: string;
}

export function renderSheet(options: SheetOptions): string {
  const {
    id, title, titleId, state, size, headerExtra = '', tabs = '', content, closable, modal = false,
    closeAction, closeLabel = 'Закрити панель', footer = '',
  } = options;
  return `<section id="${escapeHtml(id)}-sheet" class="panel-sheet" data-sheet="${escapeHtml(id)}" data-sheet-state="${state}" data-sheet-size="${size}" data-ui-chrome role="dialog" aria-modal="${modal}" aria-labelledby="${escapeHtml(titleId)}">
    <button type="button" class="ui-button ui-button--secondary sheet-handle" data-sheet-toggle data-focus-key="${escapeHtml(id)}-toggle" aria-expanded="${state !== 'peek'}" aria-label="${state === 'full' ? 'Згорнути панель' : 'Розгорнути панель'}"><span aria-hidden="true">${id === 'hospodarstvo' ? icon(state === 'full' ? 'compress' : 'expand', 18) : ''}</span></button>
    <header class="sheet-header"><h2 id="${escapeHtml(titleId)}">${escapeHtml(title)}</h2>${headerExtra}${closable ? `<button type="button" class="ui-button ui-button--secondary sheet-close" data-sheet-close="${escapeHtml(id)}"${closeAction ? ` data-action="${escapeHtml(closeAction)}"` : ''} data-focus-key="${escapeHtml(id)}-close" aria-label="${escapeHtml(closeLabel)}">${icon('close')}</button>` : ''}</header>
    ${tabs}
    <div class="sheet-body" data-sheet-body>${content}</div>
    ${footer ? `<footer class="sheet-footer">${footer}</footer>` : ''}
  </section>`;
}
