import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../core/initialState';
import { renderAppShell } from './AppShell';
import { expectNoInlineColors } from './components/testUtils';

describe('renderAppShell', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { location: { hash: '#/mapa' } });
    vi.stubGlobal('document', {
      documentElement: { dataset: { layout: 'phone' } },
      fullscreenElement: null,
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('keeps HUD labels accessible without showing them beside compact values', () => {
    const html = renderAppShell(createInitialState());

    expect(html).toContain('class="app-hud"');
    for (const label of ['Каса', 'Пальне', 'Зерно', 'Погода']) {
      expect(html).toContain(`class="sr-only">${label}</span>`);
      expect(html).not.toContain(`>${label.toLocaleUpperCase('uk-UA')}<`);
    }
    expectNoInlineColors(html);
  });

  it('renders four primary routes, More with three items, and no retired shell elements', () => {
    const html = renderAppShell(createInitialState());
    const navigation = html.match(/<div class="app-nav-track"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
    const primary = navigation.replace(/<div class="desktop-more">[\s\S]*?<\/div>/, '');
    const expanded = renderAppShell(createInitialState(), '', null, {}, false, { moreOpen: true });
    const moreGrid = expanded.match(/<div class="more-grid">([\s\S]*?)<\/div>/)?.[1] ?? '';

    expect(primary.match(/data-nav-item="[^"]+" data-route="/g)).toHaveLength(4);
    expect(primary.match(/data-nav-more(?:\s|>)/g)).toHaveLength(1);
    expect(html).not.toContain('class="more-grid"');
    expect(moreGrid.match(/data-nav-item=/g)).toHaveLength(3);
    for (const retired of ['news-ticker', 'estate-drawer', 'premium-message', 'section-placeholder']) {
      expect(html).not.toContain(retired);
    }
  });

  it('anchors adviser advice outside the navigation rail', () => {
    const html = renderAppShell(createInitialState(), '', null, {}, false, {
      adviserBubble: '<aside class="adviser-bubble">Advice</aside>',
    });

    expect(html).toContain('<div class="adviser-anchor"><aside class="adviser-bubble">Advice</aside></div>');
  });

  it('відкриває склад із плиток пального та зерна', () => {
    const html = renderAppShell(createInitialState(), '', null, {}, true);
    expect(html).toContain('href="#/mapa/hospodarstvo/sklad" data-focus-key="hud-fuel-storage"');
    expect(html).toContain('href="#/mapa/hospodarstvo/sklad" data-focus-key="hud-grain-storage"');
  });
});
