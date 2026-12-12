import { escapeHtml } from '../html';
import { renderBadge } from './Badge';

export interface SegmentedItem {
  id: string;
  label: string;
  href?: string;
  active: boolean;
  attention?: number;
  tabId?: string;
  controlsId?: string;
  tabIndex?: number;
  focusKey?: string;
}

export function renderSegmented(options: {
  label: string;
  items: SegmentedItem[];
  dataAttr: string;
}): string {
  const { label, items, dataAttr } = options;
  if (!/^data-[a-z][a-z0-9-]*$/.test(dataAttr)) throw new Error('INVALID_SEGMENTED_DATA_ATTRIBUTE');
  const hasLinks = items.some((item) => item.href !== undefined);
  const hasButtons = items.some((item) => item.href === undefined);
  if (hasLinks && hasButtons) throw new Error('MIXED_SEGMENTED_ITEM_KINDS');
  const tag = hasLinks ? 'nav' : 'div';
  const role = hasLinks ? '' : ' role="tablist"';
  const children = items.map((item) => {
    const active = hasLinks
      ? (item.active ? ' aria-current="page"' : '')
      : ` aria-selected="${item.active}"`;
    const attention = item.attention ? renderBadge(String(item.attention), 'segmented-attention') : '';
    const tabAttributes = [
      item.tabId ? ` id="${escapeHtml(item.tabId)}"` : '',
      item.controlsId ? ` aria-controls="${escapeHtml(item.controlsId)}"` : '',
      item.tabIndex !== undefined ? ` tabindex="${item.tabIndex}"` : '',
      item.focusKey ? ` data-focus-key="${escapeHtml(item.focusKey)}"` : '',
    ].join('');
    return item.href !== undefined
      ? `<a class="segmented-item${item.active ? ' is-active' : ''}" ${dataAttr}="${escapeHtml(item.id)}" href="${escapeHtml(item.href)}"${active}${tabAttributes}>${escapeHtml(item.label)}${attention}</a>`
      : `<button type="button" class="ui-button ui-button--secondary segmented-item${item.active ? ' is-active' : ''}" role="tab" ${dataAttr}="${escapeHtml(item.id)}"${active}${tabAttributes}>${escapeHtml(item.label)}${attention}</button>`;
  }).join('');
  return `<${tag} class="segmented" aria-label="${escapeHtml(label)}"${role}>${children}</${tag}>`;
}
