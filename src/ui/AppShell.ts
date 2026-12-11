import type { WorldState } from '../core/types';
import { formatGameDateTime, formatLiters, formatMoney, formatTons } from './format';
import { icon, type IconName } from './icons';
import { selectHudResources } from './selectors/hudResources';
import { selectNewsTicker } from './selectors/newsTicker';
import { APP_SECTIONS, getSectionFromHash } from './router';
import { renderPolyaPanel, type PolyaPanelOptions } from './panels/polya/PolyaPanel';
import { selectNavigation } from './selectors/navigation';
import { renderBadge } from './components';
import { formatTemperature } from './selectors/weather';

const sectionIcons: Record<import('./selectors/navigation').NavItemId, IconName> = {
  dvir: 'house',
  mapa: 'map',
  polya: 'sprout',
  tekhnika: 'tractor',
  pratsivnyky: 'users',
  bazar: 'store',
  journal: 'news',
  settings: 'settings',
};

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
  const navigationItems = [...navigation.primary, ...navigation.more];
  const gameContent = activeSection === 'dvir'
    ? gameScreen
    : activeSection === 'polya'
      ? renderPolyaPanel(state, window.location.hash, selectedFieldId, polyaOptions)
      : activeSection === 'mapa'
        ? '<main id="mapa-panel"><h1>Мапа України</h1><p>Завантаження мапи…</p></main>'
      : activeSection === 'tekhnika'
        ? '<main id="section-panel" data-section="tekhnika" aria-busy="true"><h1>Техніка</h1><p>Завантаження…</p></main>'
      : activeSection === 'pratsivnyky'
        ? '<main id="section-panel" data-section="pratsivnyky" aria-busy="true"><h1>Працівники</h1><p>Завантаження…</p></main>'
      : activeSection === 'bazar'
        ? '<main id="section-panel" data-section="bazar" aria-busy="true"><h1>Базар</h1><p>Завантаження…</p></main>'
      : gameScreen;
  const dateTime = formatGameDateTime(state.calendarDate, state.gameMinute % 1440);

  return `
    <a class="skip-link" href="#main-content">Перейти до змісту</a>
    <div class="app-shell">
      <header class="app-hud" aria-label="Ігровий HUD">
        <div class="hud-topline">
          <a class="app-brand" href="#/dvir" aria-label="САДИБА — Двір"${activeSection === 'dvir' ? ' aria-current="page"' : ''}>${icon('house', 28)}<span>САДИБА</span></a>
          <div class="hud-date-time">
            ${icon('clock', 20)}
            <time data-hud-datetime>${dateTime}</time>
          </div>
          <button type="button" class="hud-pause" data-action="pause" aria-label="${resources.isPaused ? 'Продовжити час' : 'Поставити час на паузу'}">${icon(resources.isPaused ? 'play' : 'pause', 20)}<span>${resources.isPaused ? 'Продовжити' : 'Пауза'}</span></button>
          <button type="button" class="hud-settings" data-action="open-settings" data-focus-key="settings-open" aria-label="Налаштування">${icon('settings', 20)}</button>
        </div>
        <div class="hud-resource-row" aria-label="Ресурси господарства">
          <div class="hud-chip cash-chip" aria-label="Каса: ${formatMoney(resources.cashUah)}">${icon('coin', 20)}<span><strong data-hud-money>${formatMoney(resources.cashUah)}</strong><small>КАСА</small><small class="cash-delta" data-cash-delta aria-hidden="true"></small></span></div>
          <div class="hud-chip hud-fuel" aria-label="Пальне: ${formatLiters(resources.fuel.liters)} з ${formatLiters(resources.fuel.capacityLiters)}">${icon('fuel', 20)}<span><strong>${formatLiters(resources.fuel.liters)} / ${formatLiters(resources.fuel.capacityLiters)}</strong><small>ПАЛЬНЕ</small><i role="progressbar" aria-label="Запас пального" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(resources.fuel.fillPct)}"><b style="transform:scaleX(${resources.fuel.fillPct / 100})"></b></i></span></div>
          <div class="hud-chip" aria-label="Зерно: ${formatTons(resources.grainTons)}">${icon('wheat', 20)}<span><strong>${formatTons(resources.grainTons)}</strong><small>ЗЕРНО</small></span></div>
          <div class="hud-chip" aria-label="Погода: ${resources.weather.label}, ${formatTemperature(resources.weather.temperatureC)}">${icon(resources.weather.kind === 'CLEAR' ? 'sun' : 'rain', 20)}<span><strong>${resources.weather.label} · ${formatTemperature(resources.weather.temperatureC)}</strong><small>ПОГОДА</small></span></div>
        </div>
      </header>
      <div class="app-content" id="main-content" tabindex="-1">${gameContent}</div>
      <div class="news-ticker" role="group" aria-label="Остання подія">
        ${icon('news', 19)}
        <button type="button" class="ticker-message" data-action="open-journal" data-focus-key="ticker-message" aria-label="Відкрити журнал подій">${latestNews ? `<time>${latestNews.date} ${latestNews.time}</time> · ${latestNews.text}` : 'Господарство створено. Подій поки немає.'}</button>
        <button type="button" class="ticker-journal" data-action="open-journal" data-focus-key="ticker-journal">${icon('checks', 18)}<span>Журнал</span></button>
      </div>
      <nav class="bottom-nav" aria-label="Розділи гри">
        <div class="bottom-nav-track">
          ${navigationItems.map(({ id, label, kind, active, attention }) => `
            <button type="button" class="nav-button${active ? ' active' : ''}"
              ${kind === 'route' ? `data-route="${id}"` : `data-action="${id === 'journal' ? 'open-journal' : 'open-settings'}"`}
              data-focus-key="${kind === 'route' ? `route-${id}` : `${id}-open`}" aria-label="${label}"${active ? ' aria-current="page"' : ''}>${icon(sectionIcons[id], 22)}<span>${label}</span>${attention ? `<span data-nav-attention="${id}" aria-label="Потрібна увага: ${attention}">${renderBadge(String(attention), 'nav-attention')}</span>` : ''}</button>
          `).join('')}
        </div>
      </nav>
      ${overlays}
    </div>
  `;
}
