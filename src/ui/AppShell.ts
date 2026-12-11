import { migrateToV40 } from '../core/saveV40Migration';
import type { WorldState, WorldStateV40 } from '../core/types';
import { formatCompactLiters, formatGameDateTime, formatLiters, formatMoney, formatTons } from './format';
import { icon } from './icons';
import { selectHudResources } from './selectors/hudResources';
import { getSadybaTab, getSectionFromHash } from './router';
import { renderPolyaPanel, renderPolyaStage, type PolyaPanelOptions } from './panels/polya/PolyaPanel';
import { renderBadge } from './components/Badge';
import { renderHudChip } from './components/HudChip';
import { renderNavItem } from './components/NavItem';
import { renderSheet } from './components/Sheet';
import { renderStatTile } from './components/StatTile';
import { selectNavigation } from './selectors/navigation';
import { formatRain, formatTemperature } from './selectors/weather';
import { selectHomeWeather } from './selectors/weather';
import { escapeHtml } from './html';
import { renderSadybaPanel } from './panels/sadyba/SadybaPanel';
import { renderSadybaPeek } from './panels/sadyba/renderSadybaPeek';
import { selectSadybaOverview } from './selectors/sadyba';
import type { FieldCropId } from './fieldConstants';

export function renderAppShell(
  state: WorldState,
  overlays = '',
  selectedFieldId?: string | null,
  polyaOptions: PolyaPanelOptions = {},
  hudExpanded = false,
  notifications: {
    unreadJournal?: number;
    toasts?: string;
    eventPill?: string;
    moreOpen?: boolean;
    selectedCropId?: FieldCropId;
    adviserBubble?: string;
    stateV40?: WorldStateV40;
    loopStateV40?: WorldStateV40;
    cropChoiceConfirmed?: boolean;
    sadybaSheetState?: 'peek' | 'half' | 'full';
    polyaSheetState?: 'peek' | 'half' | 'full';
    sectionSheetStates?: Partial<Record<'tekhnika' | 'pratsivnyky' | 'bazar', 'peek' | 'half' | 'full'>>;
  } = {},
): string {
  const activeSection = getSectionFromHash(window.location.hash);
  const resources = selectHudResources(state);
  const stateV40 = notifications.stateV40 ?? migrateToV40(state);
  const loopStateV40 = notifications.loopStateV40 ?? stateV40;
  const selectedLoopFieldId = selectedFieldId && stateV40.fields.some((field) => field.fieldId === selectedFieldId)
    ? selectedFieldId : stateV40.fields[0]?.fieldId ?? 'FIELD-01';
  const navigation = selectNavigation(state, window.location.hash, { unreadJournal: notifications.unreadJournal ?? 0 });
  const isDesktop = document.documentElement.dataset.layout === 'desktop';
  const sectionName: Record<string, string> = {
    tekhnika: 'Техніка',
    pratsivnyky: 'Працівники',
    bazar: 'Базар',
  };
  let stageContent = '';
  let sheets = '';

  if (activeSection === 'dvir') {
    const tab = getSadybaTab(window.location.hash);
    const sheetState = notifications.sadybaSheetState ?? (tab === 'oglyad' ? 'peek' : 'half');
    sheets = renderSadybaPanel(state, tab, notifications.selectedCropId ?? 'C-03', sheetState, stateV40, notifications.cropChoiceConfirmed, selectedFieldId);
  } else if (activeSection === 'mapa') {
    stageContent = '<div id="mapa-panel" class="mapa-stage"><h1 class="sr-only">Мапа України</h1><p>Завантаження мапи…</p></div>';
    const cropId = notifications.selectedCropId ?? 'C-03';
    sheets = `<div class="map-next-step" data-map-next-step>${renderSadybaPeek(selectSadybaOverview(state, cropId, loopStateV40, notifications.cropChoiceConfirmed, selectedLoopFieldId).loopStep, cropId)}</div>`;
  } else if (activeSection === 'polya') {
    stageContent = renderPolyaStage(state, selectedFieldId, stateV40);
    sheets = renderPolyaPanel(state, window.location.hash, selectedFieldId, { ...polyaOptions, stateV40 }, notifications.polyaSheetState ?? 'half');
  } else if (activeSection in sectionName) {
    const title = sectionName[activeSection]!;
    const sectionPanel = `<div id="section-panel" data-section="${activeSection}" aria-busy="true"><p>Завантаження…</p></div>`;
    sheets = renderSheet({
      id: activeSection, title, titleId: `${activeSection}-title`,
      state: notifications.sectionSheetStates?.[activeSection as 'tekhnika' | 'pratsivnyky' | 'bazar'] ?? 'full',
      size: 'wide', tabs: '<div class="section-sheet-tabs" data-section-tabs></div>',
      content: sectionPanel, closable: false,
    });
  } else {
    const tab = getSadybaTab(window.location.hash);
    sheets = renderSadybaPanel(state, tab, notifications.selectedCropId ?? 'C-03', notifications.sadybaSheetState ?? 'peek', stateV40, notifications.cropChoiceConfirmed, selectedFieldId);
  }

  const dateTime = formatGameDateTime(state.calendarDate, state.gameMinute % 1440);
  const homeWeather = selectHomeWeather(state);
  const fullFuel = formatLiters(resources.fuel.capacityLiters);
  const moreTiles = navigation.more.map((item) => renderNavItem(item, 'tile')).join('');
  const moreSheet = `<div data-more-sheet${notifications.moreOpen ? '' : ' hidden'}><button type="button" class="sheet-scrim" data-sheet-close="more" aria-label="Закрити меню «Ще»"></button>${renderSheet({
    id: 'more', title: 'Ще', titleId: 'more-title', state: 'half', size: 'narrow',
    content: `<div class="more-grid">${moreTiles}</div>`, closable: true, modal: true,
  })}</div>`;
  const isFullscreen = Boolean(document.fullscreenElement);
  const fullScreenButton = `<button type="button" class="hud-fullscreen" data-action="toggle-fullscreen" aria-label="${isFullscreen ? 'Вийти з повного екрана' : 'На весь екран'}">${icon(isFullscreen ? 'compress' : 'expand', 20)}</button>`;
  const hud = `
    <header class="app-hud" data-ui-chrome aria-label="Ігровий HUD">
      ${isDesktop ? `<a class="app-brand" href="#/dvir" aria-label="САДИБА">${icon('house', 22)}<span>САДИБА</span></a>` : ''}
      <button type="button" class="hud-summary" data-action="toggle-hud" aria-expanded="${hudExpanded}" aria-controls="hud-details">
        <div class="hud-chip-row">
          ${renderHudChip({ icon: 'clock', value: resources.compact.date, label: 'Дата і час', ariaLabel: `Дата і час: ${dateTime}`, priority: 1, valueDataAttribute: 'data-hud-datetime' })}
          ${renderHudChip({ icon: 'coin', value: resources.compact.cash, label: 'Каса', ariaLabel: `Каса: ${formatMoney(resources.cashUah)}`, priority: 1, valueDataAttribute: 'data-hud-money', extra: '<small class="cash-delta" data-money-delta aria-hidden="true"></small>' })}
          ${renderHudChip({ icon: resources.weather.kind === 'CLEAR' ? 'sun' : 'rain', value: `${resources.weather.label} · ${formatTemperature(resources.weather.temperatureC)}`, label: 'Погода', ariaLabel: `Погода: ${resources.compact.weather}`, priority: 2 })}
          ${renderHudChip({ icon: 'fuel', value: `${resources.compact.fuel} / ${formatCompactLiters(resources.fuel.capacityLiters)}`, label: 'Пальне', ariaLabel: `Пальне: ${formatLiters(resources.fuel.liters)} з ${fullFuel}`, priority: 3, extra: `<i class="hud-fuel-meter${resources.fuel.low ? ' is-low' : ''}" role="progressbar" aria-label="${resources.fuel.low ? 'Мало пального' : 'Запас пального'}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(resources.fuel.fillPct)}"><b style="transform:scaleX(${resources.fuel.fillPct / 100})"></b></i>` })}
          ${renderHudChip({ icon: 'wheat', value: resources.compact.grain, label: 'Зерно', ariaLabel: `Зерно: ${formatTons(resources.grainTons)}`, priority: 4 })}
        </div>
      </button>
      <div id="hud-details" class="hud-details" data-ui-chrome role="region" aria-label="Деталі господарства"${hudExpanded ? '' : ' hidden'}>
        ${renderStatTile({ label: 'Дата', value: dateTime })}
        ${renderStatTile({ label: 'Каса', value: formatMoney(resources.cashUah), hint: state.payrollArrearsUah > 0 ? `Борг із зарплати: ${formatMoney(state.payrollArrearsUah)}` : undefined })}
        ${renderStatTile({ label: 'Пальне', value: `${formatLiters(resources.fuel.liters)} з ${fullFuel}` })}
        ${renderStatTile({ label: 'Зерно на складі', value: formatTons(resources.grainTons) })}
        ${renderStatTile({ label: 'Погода', value: `${homeWeather.label}, ${formatTemperature(homeWeather.tMaxC)} / ${formatTemperature(homeWeather.tMinC)}`, hint: `${formatRain(homeWeather.rainMm)} · ${homeWeather.normalLine}` })}
        ${renderStatTile({ label: 'Прибуток за 30 діб', value: formatMoney(resources.profitLast30DaysUah) })}
      </div>
      <div class="hud-actions">
        ${!isDesktop ? fullScreenButton : ''}
        <button type="button" class="hud-pause" data-action="pause" aria-label="${resources.isPaused ? 'Продовжити час' : 'Поставити час на паузу'}">${icon(resources.isPaused ? 'play' : 'pause', 20)}${isDesktop ? `<span>${resources.isPaused ? 'Продовжити' : 'Пауза'}</span>` : ''}</button>
        ${isDesktop ? '<button type="button" class="hud-journal" data-action="open-journal" data-focus-key="journal-open" aria-label="Журнал">Журнал</button>' : ''}
      </div>
    </header>`;

  const primaryItems = navigation.primary.map((item) => renderNavItem(item, 'rail')).join('');
  const desktopMoreItems = navigation.more.map((item) => renderNavItem(item, 'rail')).join('');
  const mobileMore = `<button type="button" class="nav-item nav-item-rail nav-more${navigation.moreActive ? ' is-active' : ''}" data-nav-more data-focus-key="nav-more" aria-expanded="${notifications.moreOpen === true}" aria-controls="more-sheet" aria-label="Ще"${navigation.moreActive ? ' aria-current="page"' : ''}>${icon('more', 22)}${navigation.moreAttention > 0 ? `<span data-nav-attention="more" aria-label="Потрібна увага: ${navigation.moreAttention}">${renderBadge(String(navigation.moreAttention), 'nav-attention')}</span>` : ''}</button>`;

  return `
    <a class="skip-link" href="#main-content">Перейти до змісту</a>
    <div class="app-shell" data-route-section="${activeSection}">
      ${hud}
      <main class="app-stage" id="main-content" tabindex="-1" data-stage="${activeSection}">${stageContent}</main>
      <div class="panel-host" data-panel-host>${sheets}${notifications.adviserBubble
        ? `<div class="adviser-anchor">${notifications.adviserBubble}</div>` : ''}${moreSheet}</div>
      <nav class="app-nav" data-ui-chrome aria-label="Розділи гри">
        <div class="app-nav-track" role="list">${primaryItems}<span class="nav-divider" aria-hidden="true"></span><div class="desktop-more">${desktopMoreItems}</div>${mobileMore}</div>
      </nav>
      <div class="toast-region" data-ui-chrome aria-live="polite">${notifications.toasts ?? ''}</div>
      <button type="button" class="event-pill" data-ui-chrome data-event-pill data-action="open-journal"${notifications.eventPill ? '' : ' hidden'}>${escapeHtml(notifications.eventPill ?? '')}</button>
      ${overlays}
    </div>`;
}
