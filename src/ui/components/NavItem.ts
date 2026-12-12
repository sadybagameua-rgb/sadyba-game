import { escapeHtml } from '../html';
import { icon } from '../icons';
import type { NavItemView } from '../selectors/navigation';
import { renderBadge } from './Badge';

export function renderNavItem(view: NavItemView, variant: 'rail' | 'tile'): string {
  const action = view.id === 'journal' ? 'open-journal' : view.id === 'settings' ? 'open-settings' : '';
  const routeAttributes = view.kind === 'route' ? ` data-route="${view.id}"` : '';
  const actionAttributes = view.kind === 'action' ? ` data-action="${action}"` : '';
  const focusKey = view.kind === 'route' ? `route-${view.id}` : `${view.id}-open`;
  const active = view.active ? ' aria-current="page"' : '';
  const badge = view.attention > 0
    ? `<span data-nav-attention="${view.id}" aria-label="Потрібна увага: ${view.attention}">${renderBadge(String(view.attention), 'nav-attention')}</span>`
    : '';
  return `<button type="button" class="ui-button ui-button--secondary nav-item nav-item-${variant}" data-nav-item="${view.id}"${routeAttributes}${actionAttributes} data-focus-key="${focusKey}" aria-label="${escapeHtml(view.label)}"${active}>${icon(view.icon, variant === 'tile' ? 28 : 22)}<span class="nav-label">${escapeHtml(variant === 'tile' ? view.label : view.shortLabel)}</span>${badge}</button>`;
}
