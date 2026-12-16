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
    for (const label of ['Дата і час', 'Гроші', 'Погода']) {
      expect(html).toContain(`class="sr-only">${label}</span>`);
      expect(html).not.toContain(`>${label.toLocaleUpperCase('uk-UA')}<`);
    }
    const details = html.match(/<div id="hud-details"[\s\S]*?<\/div>\s*<div class="hud-actions">/)?.[0] ?? '';
    expect(details).toContain('Пальне');
    expect(details).toContain('Зерно на складі');
    expectNoInlineColors(html);
  });

  it('renders the phone dock, twelve More items, and no retired shell elements', () => {
    const html = renderAppShell(createInitialState());
    const navigation = html.match(/<div class="app-nav-track"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
    const expanded = renderAppShell(createInitialState(), '', null, {}, false, { moreOpen: true });
    const moreGrid = expanded.match(/<div class="more-grid">([\s\S]*?)<\/div>/)?.[1] ?? '';

    expect([...navigation.matchAll(/data-nav-item="([^"]+)"/g)].map((match) => match[1]))
      .toEqual(['mapa', 'polya', 'tekhnika', 'pratsivnyky', 'sklady', 'bazar']);
    expect(navigation.match(/data-nav-more(?:\s|>)/g)).toHaveLength(1);
    expect(html).not.toContain('class="more-grid"');
    expect(moreGrid.match(/data-nav-item=/g)).toHaveLength(12);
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

  it('пояснює недоступність шарів поза мапою', () => {
    vi.stubGlobal('window', { location: { hash: '#/polya' } });
    const html = renderAppShell(createInitialState());
    expect(html).toContain('disabled aria-describedby="layers-unavailable"');
    expect(html).toContain('id="layers-unavailable" class="sr-only">Шари є лише на мапі');
  });
});
