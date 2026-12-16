import { migrateToV40 } from '../core/saveV40Migration';
import type { WorldState, WorldStateV40 } from '../core/types';
import { formatCompactMoney, formatGameDateTime, formatLiters, formatMoney, formatTons } from './format';
import { selectHudResources } from './selectors/hudResources';
import { getHospodarstvoTab, getSectionFromHash } from './router';
import { renderPolyaPanel, renderPolyaStage, type PolyaPanelOptions } from './panels/polya/PolyaPanel';
import { renderBadge } from './components/Badge';
import { renderNavItem } from './components/NavItem';
import { renderIconSlot } from './components/IconSlot';
import { renderSheet } from './components/Sheet';
import { renderStatTile } from './components/StatTile';
import { selectNavigation } from './selectors/navigation';
import { formatRain, formatTemperature } from './selectors/weather';
import { selectHomeWeather } from './selectors/weather';
import { renderHospodarstvoPanel } from './panels/hospodarstvo/HospodarstvoPanel';
import { renderSadybaPeek } from './panels/hospodarstvo/renderSadybaPeek';
import { selectSadybaOverview } from './selectors/sadyba';
import type { FieldCropId } from './fieldConstants';
import type { TodoItem } from './selectors/todo';
import { renderTodoNextStep } from './components/TodoList';
import { selectSeasonPhase } from './selectors/seasonPhase';
import { selectTodayProfit } from './selectors/todayProfit';
import { selectMarket } from './selectors/market';
import { escapeHtml } from './html';

export function renderAppShell(
  state: WorldState,
  overlays = '',
  selectedFieldId?: string | null,
  polyaOptions: PolyaPanelOptions = {},
  hudExpanded = false,
  notifications: {
    unreadJournal?: number;
    toasts?: string;
    moreOpen?: boolean;
    selectedCropId?: FieldCropId;
    adviserBubble?: string;
    hasAdviserTip?: boolean;
    mapStepExpanded?: boolean;
    todos?: TodoItem[];
    todoExpanded?: boolean;
    stateV40?: WorldStateV40;
    loopStateV40?: WorldStateV40;
    cropChoiceConfirmed?: boolean;
    farmSheetState?: 'half' | 'full';
    polyaSheetState?: 'peek' | 'half' | 'full';
    sectionSheetStates?: Partial<Record<'zemlia' | 'tekhnika' | 'pratsivnyky' | 'bazar', 'peek' | 'half' | 'full'>>;
    yardAttention?: { attention: number; hints: string[] };
    attentionOpen?: boolean;
    layersOpen?: boolean;
    decisionsEmpty?: boolean;
    /** Склади й ангари (DEC-118), уже відрендерені; замінюють блок «Пальне» у вкладці «Склад». */
    sitesHtml?: string;
  } = {},
): string {
  const activeSection = getSectionFromHash(window.location.hash);
  const resources = selectHudResources(state);
  const stateV40 = notifications.stateV40 ?? migrateToV40(state);
  const loopStateV40 = notifications.loopStateV40 ?? stateV40;
  const selectedLoopFieldId = selectedFieldId && stateV40.fields.some((field) => field.fieldId === selectedFieldId)
    ? selectedFieldId : stateV40.fields[0]?.fieldId ?? 'FIELD-01';
  const isDesktop = document.documentElement.dataset.layout === 'desktop';
  const navigation = selectNavigation(state, window.location.hash, { unreadJournal: notifications.unreadJournal ?? 0, layout: isDesktop ? 'desktop' : 'phone' });
  const sectionName: Record<string, string> = {
    zemlia: 'Земля',
    tekhnika: 'Техніка',
    pratsivnyky: 'Працівники',
    bazar: 'Базар',
  };
  let stageContent = '';
  let sheets = '';
  let step = '';

  if (activeSection === 'mapa') {
    stageContent = '<div id="mapa-panel" class="mapa-stage"><h1 class="sr-only">Мапа України</h1><div class="map-load-status" role="status">Завантаження мапи…</div></div>';
    const cropId = notifications.selectedCropId ?? 'C-03';
    const fallback = renderSadybaPeek(selectSadybaOverview(state, cropId, loopStateV40, notifications.cropChoiceConfirmed, selectedLoopFieldId).loopStep, cropId);
    step = notifications.mapStepExpanded ? `<div class="map-next-step" data-map-next-step data-ui-chrome>
      ${renderTodoNextStep(notifications.todos ?? [], fallback, notifications.todoExpanded ?? false, !isDesktop)}
    </div>` : '';
    if (window.location.hash === '#/mapa/hospodarstvo' || window.location.hash.startsWith('#/mapa/hospodarstvo/')) {
      sheets += renderHospodarstvoPanel(state, getHospodarstvoTab(window.location.hash), cropId, notifications.farmSheetState ?? 'half', stateV40, notifications.cropChoiceConfirmed, selectedFieldId, notifications.todos, notifications.sitesHtml);
    }
  } else if (activeSection === 'polya') {
    stageContent = renderPolyaStage(state, selectedFieldId, stateV40);
    sheets = renderPolyaPanel(state, window.location.hash, selectedFieldId, { ...polyaOptions, stateV40 }, notifications.polyaSheetState ?? 'half');
  } else if (activeSection in sectionName) {
    const title = sectionName[activeSection]!;
    const sectionPanel = `<div id="section-panel" data-section="${activeSection}" aria-busy="true"><p>Завантаження…</p></div>`;
    sheets = renderSheet({
      id: activeSection, title, titleId: `${activeSection}-title`,
      state: notifications.sectionSheetStates?.[activeSection as 'zemlia' | 'tekhnika' | 'pratsivnyky' | 'bazar'] ?? 'full',
      size: 'wide', tabs: '<div class="section-sheet-tabs" data-section-tabs></div>',
      content: sectionPanel, closable: false,
    });
  }

  const dateTime = formatGameDateTime(state.calendarDate, state.gameMinute % 1440);
  const homeWeather = selectHomeWeather(state);
  const fullFuel = formatLiters(resources.fuel.capacityLiters);
  const moreTiles = navigation.sections.map((item) => renderNavItem(item, 'tile')).join('');
  const moreSheet = notifications.moreOpen ? `<div data-more-sheet><button type="button" class="ui-button ui-button--secondary sheet-scrim" data-sheet-close="more" aria-label="Закрити меню «Ще»"></button>${renderSheet({
    id: 'more', title: 'Усі розділи', titleId: 'more-title', state: 'half', size: 'wide',
    content: `<p>12 розділів господарства</p><div class="more-grid">${moreTiles}</div>`, closable: true, modal: true,
  })}</div>` : '';
  const season = selectSeasonPhase(state.calendarDate);
  const today = selectTodayProfit(state);
  const market = isDesktop ? selectMarket(state).groups[0]?.rows[0] : null;
  const yard = notifications.yardAttention;
  const hints = yard?.hints.map((hint) => {
    const href = /технік|поломк|ТО/.test(hint) ? '#/tekhnika' : /лікарнян|Працівники/.test(hint) ? '#/pratsivnyky'
      : /урожай|ціновий/i.test(hint) ? '#/bazar' : /розвиток/i.test(hint) ? '#/mapa/hospodarstvo/rozvytok' : '#/mapa/hospodarstvo/sklad';
    return `<a href="${href}">${escapeHtml(hint)}</a>`;
  }).join('') || '<p>Усе спокійно</p>';
  const country = window.location.hash.split('?')[0] === '#/mapa';
  const pending = stateV40.riskEvents?.filter((risk) => risk.resolvedOptionId === null).length ?? 0;
  const hud = `
    <header class="app-hud" data-ui-chrome aria-label="Ігровий HUD">
      <div class="hud-date">${renderIconSlot({ id: 'date', size: 'hud' })}<span><span class="sr-only">Дата і час</span><strong data-hud-datetime>${escapeHtml(resources.compact.date)}</strong><small class="hud-seasons">${(['Посів', 'Догляд', 'Жнива', 'Зима'] as const).map((phase) => `<span${phase === season ? ' class="is-current"' : ''}>${phase}</span>`).join(' · ')}</small></span></div>
      <a class="hud-money" href="#/mapa/hospodarstvo/groshi">${renderIconSlot({ id: 'money', size: 'hud' })}<span><span class="sr-only">Гроші</span><strong data-hud-money>${escapeHtml(resources.compact.cash)}</strong><small class="${today < 0 ? 'cash-decrease' : 'cash-increase'}">${today < 0 ? '−' : '+'}${formatCompactMoney(Math.abs(today))} сьогодні</small></span></a>
      ${isDesktop && market ? `<a class="hud-extra" href="#/bazar">${escapeHtml(market.name)} · ${escapeHtml(market.priceText)} · ${market.change1dPct === null ? '—' : `${market.change1dPct > 0 ? '+' : ''}${market.change1dPct} %`}</a><a class="hud-extra" href="#/zemlia">${stateV40.fields.filter((field) => field.tenure !== 'NONE').reduce((total, field) => total + field.areaHa, 0).toLocaleString('uk-UA')} га · ${state.machines.length} машин · ${state.workers.length} людей</a>` : ''}
      <button type="button" class="hud-weather ui-button ui-button--secondary" data-action="toggle-hud" data-focus-key="hud-weather" aria-label="Погода: ${escapeHtml(resources.weather.label)}, ${formatTemperature(resources.weather.temperatureC)}" aria-expanded="${hudExpanded}" aria-controls="hud-details">${renderIconSlot({ id: 'weather', size: 'hud' })}<span><span class="sr-only">Погода</span>${formatTemperature(resources.weather.temperatureC)}${isDesktop ? `<small>${escapeHtml(resources.weather.label)}</small>` : ''}</span></button>
      <div id="hud-details" class="hud-details" data-ui-chrome role="region" aria-label="Деталі господарства"${hudExpanded ? '' : ' hidden'}>
        ${renderStatTile({ label: 'Дата', value: dateTime })}
        ${renderStatTile({ label: 'Каса', value: formatMoney(resources.cashUah), hint: state.payrollArrearsUah > 0 ? `Борг із зарплати: ${formatMoney(state.payrollArrearsUah)}` : undefined })}
        <a class="hud-storage-link" href="#/mapa/hospodarstvo/sklad" data-focus-key="hud-fuel-storage">${renderStatTile({ label: 'Пальне', value: `${formatLiters(resources.fuel.liters)} з ${fullFuel}` })}</a>
        <a class="hud-storage-link" href="#/mapa/hospodarstvo/sklad" data-focus-key="hud-grain-storage">${renderStatTile({ label: 'Зерно на складі', value: formatTons(resources.grainTons) })}</a>
        ${renderStatTile({ label: 'Погода', value: `${homeWeather.label}, ${formatTemperature(homeWeather.tMaxC)} / ${formatTemperature(homeWeather.tMinC)}`, hint: `${formatRain(homeWeather.rainMm)} · ${homeWeather.normalLine}` })}
        ${renderStatTile({ label: 'Прибуток за 30 діб', value: formatMoney(resources.profitLast30DaysUah) })}
      </div>
      <div class="hud-actions">
        <button type="button" data-hud-attention aria-label="Увага" title="Увага" aria-expanded="${notifications.attentionOpen === true}">${renderIconSlot({ id: 'attention', size: 'hud' })}<span class="hud-action-label" aria-hidden="true">Увага</span>${yard?.attention ? `<span class="hud-badge">${yard.attention}</span>` : ''}</button>
        <button type="button" data-hud-layers aria-label="Шари" title="Шари" aria-expanded="${notifications.layersOpen === true}"${country ? '' : ' disabled aria-describedby="layers-unavailable"'}>${renderIconSlot({ id: 'layers', size: 'hud' })}<span class="hud-action-label" aria-hidden="true">Шари</span></button>${country ? '' : '<span id="layers-unavailable" class="sr-only">Шари є лише на мапі</span>'}
        <button type="button" data-action="open-journal" data-focus-key="journal-open" aria-label="Журнал" title="Журнал">${renderIconSlot({ id: 'journal', size: 'hud' })}<span class="hud-action-label" aria-hidden="true">Журнал</span>${notifications.unreadJournal ? `<span class="hud-badge">${notifications.unreadJournal}</span>` : ''}</button>
        <button type="button" data-action="open-settings" data-focus-key="settings-open" aria-label="Налаштування" title="Налаштування">${renderIconSlot({ id: 'settings', size: 'hud' })}<span class="hud-action-label" aria-hidden="true">Налаштування</span></button>
      </div>
      ${notifications.attentionOpen ? `<section class="hud-popover" data-attention-popover><h2>Увага</h2>${hints}</section>` : ''}
    </header>`;

  const primaryItems = navigation.dock.map((item) => renderNavItem(item, 'rail')).join('');
  const otherAttention = navigation.sections.filter((item) => !navigation.dock.some((dock) => dock.id === item.id)).reduce((sum, item) => sum + item.attention, 0);
  const mobileMore = `<button type="button" class="ui-button ui-button--secondary nav-item nav-item-rail nav-more" data-nav-more data-focus-key="nav-more" aria-expanded="${notifications.moreOpen === true}" aria-controls="more-sheet" aria-label="Ще">${renderIconSlot({ id: 'more', size: 'dock' })}<span class="nav-label">Ще</span>${otherAttention ? `<span data-nav-attention="more" aria-label="Потрібна увага: ${otherAttention}">${renderBadge(String(otherAttention), 'nav-attention')}</span>` : ''}</button>`;
  const stepButton = `<button type="button" class="ui-button ui-button--secondary dock-step" data-map-step-toggle aria-expanded="${notifications.mapStepExpanded === true}">${renderIconSlot({ id: 'next-step', size: 'dock' })}<span>Наступний крок</span>${notifications.hasAdviserTip ? '<span class="dock-tip" aria-label="Є порада">💡</span>' : ''}</button>`;
  const decisions = `<button type="button" class="ui-button ui-button--secondary nav-item nav-item-rail" data-decisions>${renderIconSlot({ id: 'decisions', size: 'dock' })}<span class="nav-label">Рішення</span>${pending ? `<span class="hud-badge">${pending}</span>` : ''}</button>${notifications.decisionsEmpty ? '<div class="decisions-popover" role="status">Рішень, що чекають на тебе, немає</div>' : ''}`;

  return `
    <a class="skip-link" href="#main-content">Перейти до змісту</a>
    <div class="app-shell" data-route-section="${activeSection}">
      ${hud}
      <main class="app-stage" id="main-content" tabindex="-1" data-stage="${activeSection}">${stageContent}</main>
      ${step}
      <div class="panel-host" data-panel-host>${sheets}${notifications.adviserBubble
        ? `<div class="adviser-anchor">${notifications.adviserBubble}</div>` : ''}${moreSheet}</div>
      <nav class="app-nav" data-ui-chrome aria-label="Розділи гри">
        <div class="app-nav-track" role="list">${stepButton}${decisions}<span class="nav-divider" aria-hidden="true"></span>${primaryItems}${mobileMore}</div>
      </nav>
      <div class="toast-region" data-ui-chrome aria-live="polite">${notifications.toasts ?? ''}</div>
      ${overlays}
    </div>`;
}
