import type { WorldState } from '../core/types';
import { formatGameDateTime, formatLiters, formatMoney, formatTons } from './format';
import { icon } from './icons';
import { selectHudResources } from './selectors/hudResources';
import { selectNewsTicker } from './selectors/newsTicker';
import { getSectionFromHash } from './router';
import { renderPolyaPanel, type PolyaPanelOptions } from './panels/polya/PolyaPanel';
import { renderBadge } from './components/Badge';
import { renderHudChip } from './components/HudChip';
import { renderNavItem } from './components/NavItem';
import { renderSheet } from './components/Sheet';
import { selectNavigation } from './selectors/navigation';
import { formatTemperature } from './selectors/weather';

export function renderAppShell(
  state: WorldState,
  gameScreen: string,
  overlays = '',
  selectedFieldId?: string | null,
  polyaOptions: PolyaPanelOptions = {},
): string {
  const activeSection = getSectionFromHash(window.location.hash);
  const resources = selectHudResources(state);
  const latestNews = selectNewsTicker(state, 1)[0];
  const navigation = selectNavigation(state, window.location.hash, { unreadJournal: 0 });
  const isDesktop = document.documentElement.dataset.layout === 'desktop';
  const sectionName: Record<string, string> = {
    tekhnika: 'Техніка',
    pratsivnyky: 'Працівники',
    bazar: 'Базар',
  };
  let stageContent = '';
  let sheets = '';

  if (activeSection === 'dvir') {
    sheets = renderSheet({
      id: 'sadyba', title: 'Садиба', titleId: 'sadyba-title', state: 'half',
      size: 'narrow', content: gameScreen, closable: false,
    });
  } else if (activeSection === 'mapa') {
    stageContent = '<div id="mapa-panel" class="mapa-stage"><h1 class="sr-only">Мапа України</h1><p>Завантаження мапи…</p></div>';
  } else if (activeSection === 'polya') {
    stageContent = renderPolyaPanel(state, window.location.hash, selectedFieldId, polyaOptions);
  } else if (activeSection in sectionName) {
    const title = sectionName[activeSection]!;
    const sectionPanel = `<div id="section-panel" data-section="${activeSection}" aria-busy="true"><h2 class="sr-only">${title}</h2><p>Завантаження…</p></div>`;
    sheets = renderSheet({
      id: activeSection, title, titleId: `${activeSection}-title`, state: 'full',
      size: 'wide', content: sectionPanel, closable: false,
    });
  } else {
    sheets = renderSheet({
      id: 'sadyba', title: 'Садиба', titleId: 'sadyba-title', state: 'half',
      size: 'narrow', content: gameScreen, closable: false,
    });
  }

  const dateTime = formatGameDateTime(state.calendarDate, state.gameMinute % 1440);
  const fullFuel = formatLiters(resources.fuel.capacityLiters);
  const moreTiles = navigation.more.map((item) => renderNavItem(item, 'tile')).join('');
  const moreSheet = `<div id="more-sheet" data-more-sheet hidden>${renderSheet({
    id: 'more', title: 'Ще', titleId: 'more-title', state: 'half', size: 'narrow',
    content: `<div class="more-grid">${moreTiles}</div>`, closable: true, modal: true,
  })}</div>`;
  const isFullscreen = Boolean(document.fullscreenElement);
  const fullScreenButton = `<button type="button" class="hud-fullscreen" data-action="toggle-fullscreen" aria-label="${isFullscreen ? 'Вийти з повного екрана' : 'На весь екран'}">${icon(isFullscreen ? 'compress' : 'expand', 20)}</button>`;
  const hud = `
    <header class="app-hud" data-ui-chrome aria-label="Ігровий HUD">
      ${isDesktop ? `<a class="app-brand" href="#/dvir" aria-label="САДИБА">${icon('house', 22)}<span>САДИБА</span></a>` : ''}
      <div class="hud-chip-row">
        ${renderHudChip({ icon: 'clock', value: dateTime, label: 'Дата і час', ariaLabel: `Дата і час: ${dateTime}`, priority: 1, valueDataAttribute: 'data-hud-datetime' })}
        ${renderHudChip({ icon: 'coin', value: formatMoney(resources.cashUah), label: 'Каса', ariaLabel: `Каса: ${formatMoney(resources.cashUah)}`, priority: 1, valueDataAttribute: 'data-hud-money', extra: '<small class="cash-delta" data-cash-delta aria-hidden="true"></small>' })}
        ${renderHudChip({ icon: resources.weather.kind === 'CLEAR' ? 'sun' : 'rain', value: `${resources.weather.label} · ${formatTemperature(resources.weather.temperatureC)}`, label: 'Погода', ariaLabel: `Погода: ${resources.weather.label}, ${formatTemperature(resources.weather.temperatureC)}`, priority: 2 })}
        ${renderHudChip({ icon: 'fuel', value: `${formatLiters(resources.fuel.liters)} / ${fullFuel}`, label: 'Пальне', ariaLabel: `Пальне: ${formatLiters(resources.fuel.liters)} з ${fullFuel}`, priority: 3 })}
        ${renderHudChip({ icon: 'wheat', value: formatTons(resources.grainTons), label: 'Зерно', ariaLabel: `Зерно: ${formatTons(resources.grainTons)}`, priority: 4 })}
      </div>
      <div class="hud-actions">
        ${!isDesktop ? fullScreenButton : ''}
        <button type="button" class="hud-pause" data-action="pause" aria-label="${resources.isPaused ? 'Продовжити час' : 'Поставити час на паузу'}">${icon(resources.isPaused ? 'play' : 'pause', 20)}${isDesktop ? `<span>${resources.isPaused ? 'Продовжити' : 'Пауза'}</span>` : ''}</button>
        ${isDesktop ? '<button type="button" class="hud-journal" data-action="open-journal" data-focus-key="journal-open" aria-label="Журнал">Журнал</button>' : ''}
      </div>
    </header>`;

  const primaryItems = navigation.primary.map((item) => renderNavItem(item, 'rail')).join('');
  const desktopMoreItems = navigation.more.map((item) => renderNavItem(item, 'rail')).join('');
  const mobileMore = `<button type="button" class="nav-item nav-item-rail nav-more${navigation.moreActive ? ' is-active' : ''}" data-nav-more aria-expanded="false" aria-controls="more-sheet" aria-label="Ще"${navigation.moreActive ? ' aria-current="page"' : ''}>${icon('more', 22)}${navigation.moreAttention > 0 ? `<span data-nav-attention="more" aria-label="Потрібна увага: ${navigation.moreAttention}">${renderBadge(String(navigation.moreAttention), 'nav-attention')}</span>` : ''}</button>`;

  return `
    <a class="skip-link" href="#main-content">Перейти до змісту</a>
    <div class="app-shell" data-route-section="${activeSection}">
      ${hud}
      <main class="app-stage" id="main-content" tabindex="-1" data-stage="${activeSection}">${stageContent}</main>
      <div class="panel-host" data-panel-host>${sheets}${moreSheet}</div>
      <nav class="app-nav" data-ui-chrome aria-label="Розділи гри">
        <div class="app-nav-track" role="list">${primaryItems}<span class="nav-divider" aria-hidden="true"></span><div class="desktop-more">${desktopMoreItems}</div>${mobileMore}</div>
      </nav>
      <div class="toast-region" data-ui-chrome aria-live="polite"></div>
      <button type="button" class="event-pill" data-ui-chrome data-event-pill${latestNews ? '' : ' hidden'}>${latestNews ? `${latestNews.time} · ${latestNews.text}` : ''}</button>
      ${overlays}
    </div>`;
}
