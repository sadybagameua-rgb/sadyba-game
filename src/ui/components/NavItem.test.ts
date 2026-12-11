import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { selectNavigation } from '../selectors/navigation';
import { renderNavItem } from './NavItem';
import { expectNoInlineColors } from './testUtils';

describe('renderNavItem', () => {
  it('preserves route and current-page attributes with a numeric attention badge', () => {
    const view = selectNavigation(createInitialState(), '#/dvir', { unreadJournal: 0 }).primary.find((item) => item.id === 'dvir')!;
    const html = renderNavItem({ ...view, attention: 2 }, 'rail');
    expect(html).toContain('data-nav-item="dvir"');
    expect(html).toContain('data-route="dvir"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('data-nav-attention="dvir"');
    expect(html).toContain('Потрібна увага: 2');
    expectNoInlineColors(html);
  });

  it('renders action items without a route attribute', () => {
    const view = selectNavigation(createInitialState(), '#/dvir', { unreadJournal: 0 }).more[1]!;
    const html = renderNavItem(view, 'tile');
    expect(html).toContain('data-action="open-journal"');
    expect(html).not.toContain('data-route=');
    expectNoInlineColors(html);
  });

  it('escapes labels used in text and accessible names', () => {
    const view = selectNavigation(createInitialState(), '#/dvir', { unreadJournal: 0 }).primary[0]!;
    const html = renderNavItem({ ...view, label: '<script>', shortLabel: '<script>' }, 'rail');
    expect(html).toContain('aria-label="&lt;script&gt;"');
    expect(html).toContain('<span class="nav-label">&lt;script&gt;</span>');
    expectNoInlineColors(html);
  });
});
