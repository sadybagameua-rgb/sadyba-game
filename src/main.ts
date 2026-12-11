import { executeCommand } from './core/engine';
import { assumptions } from './core/config';
import { marketPrice } from './core/market';
import { legacyWaterPrice } from './core/legacyPrices';
import { createInitialState } from './core/initialState';
import { deserializeSave, readStoredSave, serializeSave, writeSaveAtomically } from './core/save';
import type { Command, WorldState } from './core/types';
import type { SceneLayer } from './scene/SceneLayer';
import {
  getCrop, getDevelopmentStage, getInfrastructure, getMachine, getProcessedProduct, getProcessingRecipe,
  getRegion, getResource, getRoute, machineryCatalog, staffCatalog,
} from './data/catalog';
import { renderAppShell } from './ui/AppShell';
import type { FieldCropId } from './ui/fieldConstants';
import { formatCompactMoney, formatHudDate, formatMoney } from './ui/format';
import { advanceElapsedTime, advanceOfflineTime } from './ui/gameClock';
import { icon } from './ui/icons';
import { messageForCode } from './ui/messageForCode';
import { APP_SECTIONS, getSectionFromHash, navigateToSection, normalizeInitialRoute, resolveLegacyRoute } from './ui/router';
import { selectActiveQuests } from './ui/selectors/activeQuests';
import { selectFarmStatistics } from './ui/selectors/farmStatistics';
import { selectNextGoal } from './ui/selectors/nextGoal';
import { selectNewsTicker } from './ui/selectors/newsTicker';
import { shouldShowStartScreen } from './ui/selectors/startOblasts';
import { renderStartOblastScreen } from './ui/panels/start/StartOblastScreen';
import { bindStartOblastScreen } from './ui/panels/start/bindStartOblastScreen';
import { bindPolyaPanel } from './ui/panels/polya/bindPolyaPanel';
import { renderSettingsDialog } from './ui/panels/settings/SettingsDialog';
import { mountSectionPanels } from './ui/panels/lazySections';
import { selectLayoutMode, shouldPromptRotate } from './ui/selectors/layout';
import { renderToast } from './ui/components/Toast';
import { countUnread, nextToasts, type ToastEntry, type ToastKind } from './ui/toasts';
import { lockLandscape } from './ui/orientationLock';
import { getInstallState, initInstallPrompt, promptInstall } from './pwa/installPrompt';
import { registerServiceWorker } from './pwa/register';
import './style.css';
import './ui/theme.css';
import './ui/layout.css';
import './ui/yard.css';
import './ui/panels/polya/polya.css';

const SAVE_KEY = 'sadyba.save.v39';
const BACKUP_KEY = 'sadyba.save.v39.backup';
const LEGACY_SAVE_KEYS = ['sadyba.save.v38', 'sadyba.save.v37', 'sadyba.save.v36', 'sadyba.save.v35', 'sadyba.save.v34', 'sadyba.save.v33', 'sadyba.save.v32', 'sadyba.save.v31', 'sadyba.save.v30', 'sadyba.save.v29', 'sadyba.save.v28', 'sadyba.save.v27'];
const LEGACY_BACKUP_KEYS = LEGACY_SAVE_KEYS.map((key) => `${key}.backup`);
initInstallPrompt();
window.addEventListener('load', registerServiceWorker);
const root = document.querySelector<HTMLDivElement>('#app');
if (!root) throw new Error('APP_ROOT_MISSING');

function getRoot(): HTMLDivElement {
  if (!root) throw new Error('APP_ROOT_MISSING');
  return root;
}

let state = createInitialState();
let notice = '';
let offlineSummary = '';
let saveError = '';
let saveDisabled = false;
let startChoicePending = false;
let selectedCropId: FieldCropId = 'C-03';
let selectedFieldId: string | null = null;
let fieldMachinesOpenId: string | null = null;
let fieldMachinesModule: typeof import('./ui/panels/polya/renderFieldMachinesDialog') | null = null;
let fieldMachinesLoadError = false;
let estateDrawerOpen = false;
let journalOpen = false;
let settingsOpen = false;
let hudDetailsOpen = false;
let moreOpen = false;
let toastQueue: ToastEntry[] = [];
let toastTimer: number | null = null;
let toastSequence = 0;
let eventPillTimer: number | null = null;
let eventPillSignature = '';
let eventPillText = '';
let lastToastSaveError = '';
let journalReturnFocusKey = 'journal-open';
let settingsReturnFocusKey = 'settings-open';
let drawerReturnFocusKey = 'estate-open';
let tickerItems = [] as ReturnType<typeof selectNewsTicker>;
let tickerIndex = 0;
let tickerSignature = '';
let tickerPaused = false;
let lastRenderedCash = state.balance.UAH;
let pausedRemainderMilliseconds = 0;
let saveQueue = Promise.resolve();
let focusAfterRenderKey: string | null = null;
let sceneLayer: SceneLayer | null = null;
let sceneLoading: Promise<void> | null = null;
let sceneFailed = false;
let mapModule: Promise<typeof import('./ui/panels/mapa/MapPanel')> | null = null;
let fieldCatalogModule: typeof import('./core/data/fieldCatalog/selectFieldCatalog') | null = null;
const JOURNAL_SEEN_KEY = 'sadyba.ui.journalSeenMinute';
const storedSeenMinute = Number(sessionStorage.getItem(JOURNAL_SEEN_KEY));
let journalSeenMinute = Number.isFinite(storedSeenMinute) && sessionStorage.getItem(JOURNAL_SEEN_KEY) !== null
  ? storedSeenMinute : null;

function scheduleToastExpiry(): void {
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  const expiries = toastQueue
    .filter((toast) => toast.autoDismissMs > 0)
    .map((toast) => toast.createdAt + toast.autoDismissMs);
  const nextExpiry = Math.min(...expiries);
  if (!Number.isFinite(nextExpiry)) {
    toastTimer = null;
    return;
  }
  toastTimer = window.setTimeout(() => {
    toastTimer = null;
    toastQueue = nextToasts(toastQueue, Date.now());
    render();
  }, Math.max(0, nextExpiry - Date.now()));
}

function enqueueToast(input: {
  kind: ToastKind;
  text: string;
  autoDismissMs: number;
  action?: ToastEntry['action'];
}): void {
  const now = Date.now();
  toastQueue = nextToasts([...toastQueue, {
    id: `toast-${now}-${toastSequence++}`,
    ...input,
    createdAt: now,
  }], now);
  scheduleToastExpiry();
}

function currentAbsoluteGameMinute(): number {
  const midnight = Date.parse(`${state.calendarDate}T00:00:00Z`);
  return Math.floor(midnight / 60_000) + state.gameMinute % 1440;
}

function markJournalSeen(): void {
  journalSeenMinute = currentAbsoluteGameMinute();
  sessionStorage.setItem(JOURNAL_SEEN_KEY, String(journalSeenMinute));
}

function syncEventPill(): void {
  const latest = selectNewsTicker(state, 1)[0];
  const signature = latest ? JSON.stringify(latest) : '';
  if (signature === eventPillSignature) return;
  eventPillSignature = signature;
  eventPillText = latest
    ? `${latest.date && latest.time ? `${formatHudDate(latest.date, Number(latest.time.slice(0, 2)) * 60 + Number(latest.time.slice(3, 5)))} · ` : ''}${latest.text}`
    : '';
  if (eventPillTimer !== null) window.clearTimeout(eventPillTimer);
  eventPillTimer = latest
    ? window.setTimeout(() => { eventPillTimer = null; eventPillText = ''; render(); }, 5000)
    : null;
}

function updateLayout(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const rotate = shouldPromptRotate({
    width,
    height,
    pointerCoarse: window.matchMedia('(pointer: coarse)').matches,
    hoverHover: window.matchMedia('(hover: hover)').matches,
  });
  document.documentElement.dataset.layout = selectLayoutMode(width, height);
  document.documentElement.dataset.rotate = rotate ? 'needed' : 'no';
  const rotateOverlay = document.querySelector<HTMLElement>('[data-rotate-overlay]');
  if (rotateOverlay) rotateOverlay.hidden = !rotate;
}

let layoutFrame: number | null = null;
function scheduleLayoutUpdate(): void {
  if (layoutFrame !== null) window.cancelAnimationFrame(layoutFrame);
  layoutFrame = window.requestAnimationFrame(() => {
    layoutFrame = null;
    updateLayout();
  });
}

updateLayout();

function updateMap(): void {
  const panel = document.querySelector<HTMLElement>('#mapa-panel');
  if (!panel) return;
  mapModule ??= import('./ui/panels/mapa/MapPanel');
  void mapModule.then(({ mountMapPanel }) => {
    if (panel.isConnected && getSectionFromHash(window.location.hash) === 'mapa') {
      const focusedRoute = getRoot().querySelector<HTMLElement>('.app-nav-track [data-route]:focus');
      mountMapPanel(panel, {
        startOblastId: state.catalog.startOblastId,
        getState: () => state,
        issue,
      });
      focusedRoute?.focus({ preventScroll: true });
    }
  }).catch((error: unknown) => {
    console.error('Не вдалося завантажити мапу:', error);
    if (panel.isConnected) panel.textContent = 'Не вдалося завантажити мапу. Оновіть сторінку.';
    mapModule = null;
  });
}

function updateScene(): void {
  const isYard = getSectionFromHash(window.location.hash) === 'dvir';
  const layerElement = document.querySelector<HTMLElement>('#scene-layer');
  if (!layerElement) throw new Error('SCENE_LAYER_MISSING');
  layerElement.hidden = !isYard;
  if (!isYard) {
    sceneLayer?.pause();
    return;
  }
  if (sceneLayer) {
    sceneLayer.update({ field: state.field, weather: state.weather });
    sceneLayer.resume();
    return;
  }
  if (sceneLoading || sceneFailed) return;
  const canvas = document.querySelector<HTMLCanvasElement>('#scene-canvas');
  const unavailable = document.querySelector<HTMLElement>('#scene-unavailable');
  if (!canvas || !unavailable) throw new Error('SCENE_ELEMENTS_MISSING');
  sceneLoading = import('./scene/SceneLayer').then(({ SceneLayer: Layer }) => {
    const layer = new Layer();
    layer.setQuality(window.matchMedia('(max-width: 760px)').matches ? 'mobile' : 'desktop');
    layer.update({ field: state.field, weather: state.weather });
    if (!layer.mountOnce(canvas)) {
      layer.dispose();
      sceneFailed = true;
      unavailable.hidden = false;
      return;
    }
    sceneLayer = layer;
    layerElement.classList.add('scene-ready');
    if (getSectionFromHash(window.location.hash) !== 'dvir') layer.pause();
  }).catch((error: unknown) => {
    sceneFailed = true;
    unavailable.hidden = false;
    console.error('Не вдалося завантажити 3D-сцену:', error);
  }).finally(() => { sceneLoading = null; });
}

async function loadGame(): Promise<{ hasSave: boolean; hasBackup: boolean }> {
  const saved = readStoredSave(localStorage, SAVE_KEY, LEGACY_SAVE_KEYS);
  const backup = readStoredSave(localStorage, BACKUP_KEY, LEGACY_BACKUP_KEYS);
  const presence = { hasSave: saved !== null, hasBackup: backup !== null };
  if (saved === null && backup === null) return presence;
  try {
    if (saved === null) throw new Error('SAVE_MISSING');
    state = await deserializeSave(saved);
  } catch {
    if (backup === null) {
      saveError = 'Основне збереження пошкоджене; резервної копії немає.';
      saveDisabled = true;
      return presence;
    }
    try {
      state = await deserializeSave(backup);
      localStorage.setItem(SAVE_KEY, backup);
      saveError = 'Відновлено резервну копію збереження.';
    } catch {
      saveError = 'Основне й резервне збереження пошкоджені.';
      saveDisabled = true;
    }
  }
  return presence;
}

function persist(): Promise<void> {
  if (saveDisabled || startChoicePending) return Promise.resolve();
  const snapshot = structuredClone(state);
  saveQueue = saveQueue.then(async () => {
    if (saveDisabled) return;
    try {
      const serialized = await serializeSave(snapshot);
      if (saveDisabled) return;
      const current = readStoredSave(localStorage, SAVE_KEY, LEGACY_SAVE_KEYS);
      writeSaveAtomically(localStorage, SAVE_KEY, BACKUP_KEY, serialized, current);
      saveError = '';
      lastToastSaveError = '';
    } catch (error) {
      saveError = `Не вдалося зберегти гру: ${error instanceof Error ? error.message : 'невідома помилка'}`;
      render();
    }
  });
  return saveQueue;
}

function syncClock(now: number): boolean {
  const result = advanceElapsedTime(state, now);
  if (result.error) {
    notice = `Не вдалося просунути час: ${messageForCode(result.error)}`;
    enqueueToast({ kind: 'error', text: notice, autoDismissMs: 0 });
    return false;
  }
  state = result.state;
  return true;
}

function issue(command: Command, refresh = true, save = true): boolean {
  const now = Date.now();
  const previousMinute = state.gameMinute;
  offlineSummary = '';
  if (!syncClock(now)) {
    if (refresh) render();
    return false;
  }
  const result = executeCommand(state, command, {
    catalog: fieldCatalogModule?.selectFieldCatalog(state),
  });
  if (result.ok) {
    if (command.commandType === 'TOGGLE_PAUSE' && command.payload.isPaused) {
      pausedRemainderMilliseconds = Math.max(0, now - state.lastRealTimestamp);
    }
    state = result.state;
    if (command.commandType === 'TOGGLE_PAUSE') {
      state.lastRealTimestamp = command.payload.isPaused ? now : now - pausedRemainderMilliseconds;
      if (!command.payload.isPaused) pausedRemainderMilliseconds = 0;
    }
    const commandNotice = result.events.at(-1);
    if (commandNotice) {
      notice = commandNotice;
      enqueueToast({ kind: 'success', text: commandNotice, autoDismissMs: 5000 });
    }
    if (save) void persist();
  } else {
    notice = messageForCode(result.code);
    enqueueToast({ kind: 'warning', text: notice, autoDismissMs: 5000 });
    if (save && state.gameMinute !== previousMinute) void persist();
  }
  if (refresh) render();
  return result.ok;
}

function currency(amount: number): string {
  return formatMoney(amount);
}

function gradeMultiplier(grade: number): number {
  const multiplier = assumptions.salaryGradeMultipliers[grade - 1];
  if (multiplier === undefined) throw new Error(`INVALID_GRADE:${grade}`);
  return multiplier;
}

function machineFacts(machine: (typeof machineryCatalog)[number]): string {
  const facts: string[] = [];
  if (machine.workRateHaPerHour !== undefined) facts.push(`${machine.workRateHaPerHour} га/год`);
  if (machine.workRateTonsPerHour !== undefined) facts.push(`${machine.workRateTonsPerHour} т/год`);
  if (machine.workRateCubicMetersPerHour !== undefined) facts.push(`${machine.workRateCubicMetersPerHour} м³/год`);
  if (machine.fuelLitersPerHour !== undefined) facts.push(`${machine.fuelLitersPerHour} л/год`);
  if (machine.fuelLitersPer100Km !== undefined) facts.push(`${machine.fuelLitersPer100Km} л/100 км`);
  if (machine.payloadTons !== undefined) facts.push(`вантаж ${machine.payloadTons} т`);
  if (machine.tractorPowerHpMin !== undefined) facts.push(`тягач ≥ ${machine.tractorPowerHpMin} к.с.`);
  return facts.join(' · ') || 'Параметри в каталозі';
}

function formatDate(stateToFormat: WorldState): string {
  return formatCalendarDate(stateToFormat.calendarDate);
}

function formatCalendarDate(date: string): string {
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${date}T12:00:00Z`));
}

function render(): void {
  const appRoot = getRoot();
  toastQueue = nextToasts(toastQueue, Date.now());
  if (saveError && saveError !== lastToastSaveError) {
    lastToastSaveError = saveError;
    enqueueToast({ kind: 'error', text: saveError, autoDismissMs: 0 });
  }
  syncEventPill();
  scheduleToastExpiry();
  if (startChoicePending) {
    const scene = document.querySelector<HTMLElement>('#scene-layer');
    if (scene) scene.hidden = true;
    appRoot.innerHTML = renderStartOblastScreen();
    bindStartOblastScreen(appRoot, (id) => {
      state = createInitialState(state.seed, id);
      startChoicePending = false;
      startGame();
    });
    return;
  }
  if (window.location.hash !== '#/polya') fieldMachinesOpenId = null;
  const navScrollLeft = appRoot.querySelector<HTMLElement>('.app-nav-track')?.scrollLeft ?? 0;
  const contentScrollTop = appRoot.querySelector<HTMLElement>('.app-content')?.scrollTop ?? 0;
  const drawerScrollTop = appRoot.querySelector<HTMLElement>('.estate-content')?.scrollTop ?? 0;
  const journalScrollTop = appRoot.querySelector<HTMLElement>('.journal-list')?.scrollTop ?? 0;
  const previouslyFocused = appRoot.querySelector<HTMLElement>(':focus');
  const previousFocusKey = previouslyFocused?.dataset.focusKey ?? null;
  const goal = selectNextGoal(state, selectedCropId);
  const processingRecipe = getProcessingRecipe('PR-01');
  const processingCapacityLeft = Math.max(0,
    processingRecipe.capacityTonsPerGameDay - (state.processingDay === state.calendarDate ? state.processedTonsToday : 0));
  const processingOperatorHired = state.workers.some((worker) => worker.specialtyId === 'S-29');
  const route = getRoute('RT-01');
  const routeDestination = getRegion(route.destinationRegionId);
  const truckDefinition = getMachine('M-22');
  if (truckDefinition.fuelLitersPer100Km === undefined || truckDefinition.payloadTons === undefined) {
    throw new Error('M22_ROUTE_PARAMETERS_MISSING');
  }
  const truckPayloadTons = truckDefinition.payloadTons;
  const routeFuelLiters = Number((route.distanceKmOneWay * 2 * truckDefinition.fuelLitersPer100Km / 100).toFixed(3));
  const routeFuelCost = Math.ceil(
    routeFuelLiters * marketPrice(state, 'SKU-55'),
  );
  const fuelPurchaseLiters = Number(Math.min(
    assumptions.fuelPurchaseLotLiters,
    assumptions.fuelStoreCapacityLiters - state.fuelStockLiters,
  ).toFixed(3));
  const fuelPurchaseCost = Math.ceil(fuelPurchaseLiters * marketPrice(state, 'SKU-55'));
  const driverHired = state.workers.some((worker) => worker.specialtyId === 'S-04');
  const freightTruck = state.machines.find((machine) => machine.modelId === 'M-22' && machine.conditionPct > 10);
  const nextStageNumber: 2 | 3 | null = state.developmentStage === 1 ? 2 : state.developmentStage === 2 ? 3 : null;
  const nextStage = nextStageNumber === null ? null : getDevelopmentStage(nextStageNumber);
  const stageName = state.developmentStage === 1 ? 'Початкове господарство' : getDevelopmentStage(state.developmentStage).name;
  const fieldCrop = state.field.cropId ? getCrop(state.field.cropId).name : 'Не засіяно';
  const activeTaskProgressPct = state.activeTask
    ? Math.max(0, Math.min(100,
      ((state.activeTask.durationMinutes - state.activeTask.remainingMinutes) / state.activeTask.durationMinutes) * 100))
    : 0;
  const activeTaskText = state.activeTask
    ? `${state.activeTask.kind === 'SOIL_ANALYSIS' ? 'Аналіз ґрунту' : state.activeTask.kind === 'SOWING' ? 'Посів' : state.activeTask.kind === 'DELIVERY' ? 'Доставка' : 'Збирання'} · ${activeTaskProgressPct.toFixed(1)}% · ще ${Math.ceil(state.activeTask.remainingMinutes / 60)} ігрових год.`
    : state.field.stage === 'GROWING' ? `Ріст · ${state.field.progressPct.toFixed(1)}%` : 'Немає активних робіт';
  const farmStatistics = selectFarmStatistics(state);
  const quests = selectActiveQuests(state, selectedCropId);
  const updatedTickerItems = selectNewsTicker(state, 3);
  const nextTickerSignature = JSON.stringify(updatedTickerItems);
  if (nextTickerSignature !== tickerSignature) tickerIndex = 0;
  tickerSignature = nextTickerSignature;
  tickerItems = updatedTickerItems;
  const progressBar = (label: string, value: number): string => {
    const progress = Math.max(0, Math.min(100, value));
    return `<div class="quest-progress" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><span style="transform:scaleX(${progress / 100})"></span></div>`;
  };
  const unreadJournal = countUnread(selectNewsTicker(state, 50), journalSeenMinute);
  const activeSection = getSectionFromHash(window.location.hash);
  const canShowEventPill = ['dvir', 'polya', 'mapa'].includes(activeSection)
    && !journalOpen && !settingsOpen && !fieldMachinesOpenId
    && document.documentElement.dataset.rotate !== 'needed';
  const toastMarkup = toastQueue.map((toast) => renderToast({
    id: toast.id,
    kind: toast.kind,
    text: toast.text,
    actionLabel: toast.action?.label,
    actionAttr: toast.action?.attr,
    autoDismissMs: toast.autoDismissMs,
  })).join('');

  const legacyScreen = `
    <div class="yard-screen legacy-screen">
      <section class="welcome">
        <div><p class="eyebrow">ЛІСОСТЕП · НАВЧАЛЬНЕ ГОСПОДАРСТВО</p><h1>Ваша садиба починається тут.</h1><p class="welcome-copy">Крок за кроком виростіть перший урожай: від оренди землі до продажу врожаю.</p></div>
        <div class="date-card"><span>СЬОГОДНІ</span>                <strong>${formatDate(state)}</strong><small data-clock>${String(Math.floor((state.gameMinute % 1440) / 60)).padStart(2, '0')}:${String(state.gameMinute % 60).padStart(2, '0')} · ${state.isPaused ? 'час зупинено' : 'час іде природно'}</small></div>
      </section>
      <section class="panel farm-statistics" aria-labelledby="farm-statistics-title">
        <div class="panel-heading"><div><p class="eyebrow">СТАН ГОСПОДАРСТВА</p><h2 id="farm-statistics-title">Статистика господарства</h2></div></div>
        <div class="farm-statistics-grid">
          <article class="farm-stat"><span>Земельний банк</span><strong>${farmStatistics.landBankHa.toLocaleString('uk-UA')} га</strong></article>
          <article class="farm-stat"><span>Тварини</span><strong>${farmStatistics.animalHeads.toLocaleString('uk-UA')} гол.</strong></article>
          <article class="farm-stat"><span>Каса</span><strong>${currency(farmStatistics.cashUah)}</strong></article>
          <article class="farm-stat"><span>Прибуток · 30 ігрових діб</span><strong>${currency(farmStatistics.profitLast30DaysUah)}</strong></article>
          <article class="farm-stat unavailable" title="Потрібна окрема система симуляції"><span>Населення</span><strong>—</strong></article>
          <article class="farm-stat unavailable" title="Потрібна окрема система симуляції"><span>Задоволеність</span><strong>—</strong></article>
          <article class="farm-stat unavailable" title="Система досвіду ще не реалізована"><span>Досвід</span><strong>—</strong></article>
        </div>
      </section>
      <section class="metrics" aria-label="Стан господарства">
        <article class="metric-card"><span>КАСА</span><strong>${currency(state.balance.UAH)}</strong><small class="${state.payrollArrearsUah > 0 ? 'negative' : 'positive'}">${state.payrollArrearsUah > 0 ? `Борг зарплати ${currency(state.payrollArrearsUah)}` : 'UAH · без боргів'}</small></article>
        <article class="metric-card"><span>ПОЛЕ</span><strong>${state.field.areaHa} га</strong><small>${state.field.leased ? 'Орендоване на рік' : 'Ще не орендоване'}</small></article>
        <article class="metric-card"><span>КУЛЬТУРА</span><strong class="metric-crop">${fieldCrop}</strong><small>${state.field.stage === 'READY' ? 'Готова до збирання' : activeTaskText}</small></article>
        <article class="metric-card"><span>ПОГОДА</span><strong class="weather">${state.weather === 'RAIN' ? 'Дощ' : 'Ясно'}</strong><small>Вологість ґрунту ${state.field.moisturePct}%</small></article>
      </section>
      <div class="content-grid">
        <section class="panel goal-panel">
          <div class="panel-heading"><div><p class="eyebrow">ВАША ГОЛОВНА ЗАДАЧА</p><h2>${goal.title}</h2></div><span class="step-badge">${state.field.leased ? state.field.soilAnalyzed ? state.field.cropId ? '03' : '02' : '02' : '01'} / 04</span></div>
          <p class="panel-copy">${goal.description}</p>
          ${state.activeTask ? `<div class="progress-track"><span style="width:${activeTaskProgressPct}%"></span></div><div class="progress-meta"><span>Поточна операція</span><span>${activeTaskProgressPct.toFixed(1)}%</span></div>` : state.field.cropId && state.field.stage === 'GROWING' ? `<div class="progress-track"><span style="width:${state.field.progressPct}%"></span></div><div class="progress-meta"><span>Ріст культури</span><span>${state.field.progressPct.toFixed(1)}%</span></div>` : ''}
          ${!state.field.cropId && state.field.soilAnalyzed ? `<label class="crop-picker">Культура для посіву<select data-crop-choice aria-label="Культура для посіву"><option value="C-03" ${selectedCropId === 'C-03' ? 'selected' : ''}>Ярий ячмінь · SKU-02</option><option value="C-08" ${selectedCropId === 'C-08' ? 'selected' : ''}>Соя · SKU-05</option></select></label>` : ''}
          ${goal.command ? `<button class="primary-button" data-action="goal" ${goal.disabled ? 'disabled' : ''}>${goal.action}<span aria-hidden="true">→</span></button>` : `<button class="primary-button" disabled>${goal.action}</button>`}
          <div class="goal-hint"><span class="hint-icon">i</span><span>${state.field.leased ? 'Можна спостерігати за господарством: час рухається в реальному масштабі, як у специфікації.' : 'Почніть із невеликого орендованого поля. Земля, техніка та інші системи відкриються поступово.'}</span></div>
        </section>
      </div>
      <section class="panel plan-panel">
        <div class="panel-heading"><div><p class="eyebrow">ПЛАН ПЕРШОГО ВРОЖАЮ</p><h2>Чотири кроки до врожаю</h2></div><span class="plan-count">${state.field.cropId ? state.field.stage === 'READY' ? '4 з 4' : state.field.stage === 'GROWING' ? '3 з 4' : '2 з 4' : state.field.soilAnalyzed ? '2 з 4' : state.field.leased ? '1 з 4' : '0 з 4'}</span></div>
        <div class="steps">
          <div class="plan-step ${state.field.leased ? 'done' : 'current'}"><span class="step-number">${state.field.leased ? '✓' : '01'}</span><div><strong>Оренда поля</strong><small>${state.field.leased ? '20 гектарів у роботі' : 'Земля для першого врожаю'}</small></div></div>
          <div class="plan-step ${state.field.soilAnalyzed ? 'done' : state.field.leased ? 'current' : ''}"><span class="step-number">${state.field.soilAnalyzed ? '✓' : '02'}</span><div><strong>Аналіз ґрунту</strong><small>${state.field.soilAnalyzed ? 'Результати записані' : 'Перевірте поле перед посівом'}</small></div></div>
          <div class="plan-step ${state.field.cropId ? 'done' : state.field.soilAnalyzed ? 'current' : ''}"><span class="step-number">${state.field.cropId ? '✓' : '03'}</span><div><strong>Посів і догляд</strong><small>${state.field.cropId ? `${fieldCrop} · ${state.field.stage === 'READY' ? 'готова' : 'росте'}` : 'Ярий ячмінь або соя'}</small></div></div>
          <div class="plan-step ${state.batches.length ? 'done' : state.field.stage === 'READY' ? 'current' : ''}"><span class="step-number">${state.batches.length ? '✓' : '04'}</span><div><strong>Урожай і продаж</strong><small>${state.batches.length ? `${state.batches.reduce((sum, batch) => sum + batch.quantityTons, 0).toFixed(1)} т на складі` : 'Збут на місцевому ринку'}</small></div></div>
        </div>
      </section>
        <section class="panel assets-panel">
          <div class="panel-heading"><div><p class="eyebrow">НОВИЙ ЕТАП · ТЕХНІКА Й ПЕРСОНАЛ</p><h2>Керуйте власною командою</h2></div><span class="inventory-count">${state.machines.length} машин · ${state.workers.length} працівників</span></div>
          ${state.payrollArrearsUah > 0 ? `<p class="error">Заборгованість із зарплати: ${currency(state.payrollArrearsUah)}. Продаж продукції надалі спрямує кошти на її погашення.</p>` : ''}
          <div class="assets-grid">
            <div class="asset-list"><h3>Техніка</h3>${machineryCatalog.map((machine) => {
              const owned = state.machines.filter((item) => item.modelId === machine.id);
              return `<div class="asset-row"><div><strong>${machine.name}</strong><small>${machineFacts(machine)} · ${currency(machine.priceUah)}</small>${owned.map((item) => `<small class="owned-asset">${item.unitId} · стан ${item.conditionPct}% · ТО ${item.hoursSinceTo250.toFixed(1)}/250 м.г.</small>${item.conditionPct < 100 ? `<button class="service-button" data-service-machine="${item.unitId}" data-service-type="REPAIR" ${state.balance.UAH < assumptions.machineRepairCostUah ? 'disabled' : ''}>Ремонт · ${currency(assumptions.machineRepairCostUah)}</button>` : ''}${item.hoursSinceTo250 >= 250 ? `<button class="service-button" data-service-machine="${item.unitId}" data-service-type="TO250" ${state.balance.UAH < assumptions.to250ServiceCostUah ? 'disabled' : ''}>ТО-250 · ${currency(assumptions.to250ServiceCostUah)}</button>` : ''}`).join('')}</div><button class="sell-button" data-buy-machine="${machine.id}" ${state.balance.UAH < machine.priceUah ? 'disabled' : ''}>${owned.length ? 'Ще одна' : 'Придбати'}</button></div>`;
            }).join('')}</div>
            <div class="asset-list"><h3>Персонал · зарплата за місяць</h3>${staffCatalog.map((specialty) => {
              const worker = state.workers.find((item) => item.specialtyId === specialty.id);
              const salary = Math.round(specialty.baseMonthlySalaryUah * gradeMultiplier(3));
              return `<div class="asset-row"><div><strong>${specialty.name}</strong><small data-salary-preview="${specialty.id}">${worker ? `Розряд ${worker.grade} · ${currency(worker.monthlySalaryUah)}/міс.` : `Розряд 3 · ${currency(salary)}/міс.`}</small></div>${worker ? '' : `<select data-grade="${specialty.id}" aria-label="Розряд: ${specialty.name}">${[1, 2, 3, 4, 5].map((grade) => `<option value="${grade}" ${grade === 3 ? 'selected' : ''}>${grade} розряд</option>`).join('')}</select>`}<button class="sell-button" data-hire-worker="${specialty.id}" ${worker ? 'disabled' : ''}>${worker ? 'У штаті' : 'Найняти'}</button></div>`;
            }).join('')}</div>
          </div>
        </section>
        <section class="panel animal-panel">
          <div class="panel-heading"><div><p class="eyebrow">НОВИЙ НАПРЯМ · ПТАХІВНИЦТВО</p><h2>Кури-несучки</h2></div><span class="inventory-count">${state.animals.reduce((sum, herd) => sum + herd.heads, 0)} / ${getInfrastructure('INF-11').capacityHeads.toLocaleString('uk-UA')} голів</span></div>
          ${!state.poultryHouseOwned ? `<div class="animal-action"><div><strong>Збудуйте пташник</strong><small>INF-11 · місткість ${getInfrastructure('INF-11').capacityHeads.toLocaleString('uk-UA')} голів · ${currency(getInfrastructure('INF-11').priceUah)}</small></div><button class="sell-button" data-build-poultry ${state.balance.UAH < getInfrastructure('INF-11').priceUah ? 'disabled' : ''}>Збудувати</button></div>` : `
            <div class="animal-stocks"><span>Поголів’я <strong>${state.animals.reduce((sum, herd) => sum + herd.heads, 0)} гол.</strong></span><span>Корм <strong>${state.feedStockKg.toFixed(1)} кг</strong></span><span>Вода <strong>${state.waterStockCubicMeters.toFixed(2)} м³</strong></span><span>Здоров’я <strong>${state.animals.length ? `${Math.round(state.animals.reduce((sum, herd) => sum + herd.healthPct * herd.heads, 0) / state.animals.reduce((sum, herd) => sum + herd.heads, 0))}%` : '—'}</strong></span></div>
            <div class="animal-actions">
              <button class="sell-button" data-buy-layers="${Math.min(50, getInfrastructure('INF-11').capacityHeads - state.animals.reduce((sum, herd) => sum + herd.heads, 0))}" ${state.animals.reduce((sum, herd) => sum + herd.heads, 0) >= getInfrastructure('INF-11').capacityHeads || state.balance.UAH < assumptions.layerHenPriceUahEach * Math.min(50, getInfrastructure('INF-11').capacityHeads - state.animals.reduce((sum, herd) => sum + herd.heads, 0)) ? 'disabled' : ''}>Придбати несучок · до ${Math.min(50, getInfrastructure('INF-11').capacityHeads - state.animals.reduce((sum, herd) => sum + herd.heads, 0))} гол.</button>
              <button class="sell-button" data-buy-feed="${Math.min(1000, assumptions.feedStoreCapacityKg - state.feedStockKg)}" ${state.animals.length === 0 || state.feedStockKg >= assumptions.feedStoreCapacityKg || state.balance.UAH < Math.min(1000, assumptions.feedStoreCapacityKg - state.feedStockKg) / 1000 * marketPrice(state, 'SKU-60') ? 'disabled' : ''}>Купити корм · до ${Math.min(1000, assumptions.feedStoreCapacityKg - state.feedStockKg).toFixed(0)} кг · ${currency(marketPrice(state, 'SKU-60'))}/т</button>
              <button class="sell-button" data-buy-water="${Math.min(10, assumptions.waterStoreCapacityCubicMeters - state.waterStockCubicMeters)}" ${state.animals.length === 0 || state.waterStockCubicMeters >= assumptions.waterStoreCapacityCubicMeters || state.balance.UAH < Math.min(10, assumptions.waterStoreCapacityCubicMeters - state.waterStockCubicMeters) * legacyWaterPrice(state, getResource('SKU-59').priceUah) ? 'disabled' : ''}>Купити воду · до ${Math.min(10, assumptions.waterStoreCapacityCubicMeters - state.waterStockCubicMeters).toFixed(1)} м³</button>
            </div>
            <div class="egg-list"><h3>Яйця на складі · FIFO</h3>${state.eggBatches.length ? state.eggBatches.map((batch) => `<div class="batch-row"><div><strong>SKU-64 · харчові яйця</strong><small>Придатні до ${formatCalendarDate(new Date(Date.UTC(2026, 2, 1) + batch.expiresAtMinute * 60_000).toISOString().slice(0, 10))}</small></div><strong>${batch.quantityThousands.toFixed(3)} тис.</strong><button class="sell-button" data-sell-eggs="${batch.batchId}">Продати</button></div>`).join('') : '<p class="empty-state">Після щоденного годування придатні кури нестимуть яйця.</p>'}</div>`}
        </section>
        <section class="panel processing-panel">
          <div class="panel-heading"><div><p class="eyebrow">НОВИЙ НАПРЯМ · ПЕРЕРОБКА</p><h2>Соя → олія та шрот</h2></div><span class="inventory-count">${state.processingPlantOwned ? 'ЛІНІЮ ВСТАНОВЛЕНО' : 'ПОТРІБНО ІНВЕСТУВАТИ'}</span></div>
          ${!state.processingPlantOwned ? `<div class="animal-action"><div><strong>${processingRecipe.name}</strong><small>Потужність ${processingRecipe.capacityTonsPerGameDay} т/добу · ${currency(processingRecipe.plantPriceUah)}</small></div><button class="sell-button" data-build-processing ${state.balance.UAH < processingRecipe.plantPriceUah ? 'disabled' : ''}>Встановити лінію</button></div>` : `
            <p class="panel-copy">${processingOperatorHired ? `Оператор S-29 у штаті · сьогодні доступно ${processingCapacityLeft.toFixed(3)} т переробки.` : 'Для запуску лінії найміть оператора переробки S-29 у розділі «Персонал».'}</p>
            <div class="processing-grid">
              <div><h3>Сировина · соя</h3>${state.batches.filter((batch) => batch.skuCode === processingRecipe.inputSku && batch.quantityTons > 0).map((batch) => {
                const quantity = Math.floor(Math.min(batch.quantityTons, processingCapacityLeft) * 1000) / 1000;
                return `<div class="batch-row"><div><strong>${batch.batchId}</strong><small>SKU-26 · зерно сої</small></div><strong>${batch.quantityTons.toFixed(3)} т</strong><button class="sell-button" data-process-soy="${batch.batchId}" data-process-quantity="${quantity}" ${!processingOperatorHired || quantity <= 0 || state.balance.UAH < quantity * processingRecipe.processingCostUahPerInputTon ? 'disabled' : ''}>Переробити ${quantity.toFixed(3)} т</button></div>`;
              }).join('') || '<p class="empty-state">Партій сої для переробки поки немає.</p>'}</div>
              <div><h3>Готова продукція</h3>${state.processedBatches.map((batch) => {
                const product = getProcessedProduct(batch.skuCode);
                return `<div class="batch-row"><div><strong>${product.name}</strong><small>${product.skuCode} · ${currency(marketPrice(state, batch.skuCode))}/т</small></div><strong>${batch.quantityTons.toFixed(3)} т</strong><button class="sell-button" data-sell-processed="${batch.batchId}">Продати</button></div>`;
              }).join('') || '<p class="empty-state">Готова продукція з’явиться після переробки сої.</p>'}</div>
            </div>`}
        </section>
        <section class="panel development-panel">
          <div class="panel-heading"><div><p class="eyebrow">РОЗВИТОК ГОСПОДАРСТВА</p><h2>Рівень ${state.developmentStage} · ${stageName}</h2></div><span class="inventory-count">${state.deliveredTonsTotal.toFixed(1)} т доставлено</span></div>
          <p class="panel-copy">Відкриті регіони: ${state.unlockedRegions.map((regionId) => getRegion(regionId).name).join(' · ')}</p>
          ${nextStage ? `<div class="animal-action"><div><strong>Наступний рівень · ${nextStage.name}</strong><small>Потрібно доставити ${nextStage.requiredDeliveredTons} т · вартість ${currency(nextStage.upgradeCostUah)}</small></div><button class="sell-button" data-upgrade-stage="${nextStage.stage}" ${state.deliveredTonsTotal < nextStage.requiredDeliveredTons || state.balance.UAH < nextStage.upgradeCostUah ? 'disabled' : ''}>Розвинути</button></div>` : '<p class="panel-copy">Досягнуто найвищого рівня розвитку.</p>'}
          ${state.developmentStage < route.requiredDevelopmentStage
            ? `<p class="empty-state">Маршрут до ${routeDestination.name} відкриється на рівні ${route.requiredDevelopmentStage}.</p>`
            : `<div class="route-card"><div><strong>Маршрут до ${routeDestination.name}</strong><small>${route.distanceKmOneWay} км в один бік · ${routeFuelLiters.toFixed(1)} л дизеля (${currency(routeFuelCost)} за каталогом) · запас ${state.fuelStockLiters.toFixed(1)} л</small></div>${state.activeTask?.kind === 'DELIVERY' ? `<span class="inventory-count">У дорозі · ${state.activeTask.quantityTons.toFixed(3)} т</span>` : !freightTruck ? '<span class="panel-copy">Потрібна справна вантажівка M-22.</span>' : !driverHired ? '<span class="panel-copy">Потрібен водій S-04.</span>' : '<span class="panel-copy">Готовий до відправлення.</span>'}</div>
            ${state.batches.filter((batch) => batch.quantityTons > batch.reservedTons).map((batch) => {
              const availableTons = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
              const quantity = Math.min(availableTons, truckPayloadTons);
              const crop = getCrop(batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08');
              const price = marketPrice(state, crop.id);
              return `<div class="batch-row"><div><strong>${crop.name}</strong><small>${availableTons.toFixed(3)} т вільно · до ${truckPayloadTons} т за рейс</small></div><strong>${currency(price * route.marketPriceMultiplier)}/т у пункті призначення</strong><button class="sell-button" data-deliver="${batch.batchId}" data-deliver-quantity="${quantity}" ${!freightTruck || !driverHired || state.activeTask || state.fuelStockLiters < routeFuelLiters ? 'disabled' : ''}>Відправити ${quantity.toFixed(3)} т</button></div>`;
            }).join('') || '<p class="empty-state">Немає вільного зерна для доставки.</p>'}`}
        </section>
      <section class="bottom-grid">
        <section class="panel inventory-panel"><div class="panel-heading"><div><p class="eyebrow">СКЛАД FIFO</p><h2>Врожай і запаси</h2></div><span class="inventory-count">${state.batches.filter((batch) => batch.quantityTons > 0).length} партій</span></div>
          <div class="asset-row"><div><strong>Дизельне пальне · SKU-55</strong><small>${state.fuelStockLiters.toFixed(1)} / ${assumptions.fuelStoreCapacityLiters} л · ${marketPrice(state, 'SKU-55').toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴/л</small><small>Попит гравця підіймає ціну (див. «Базар»).</small></div><button class="sell-button" data-buy-fuel="${fuelPurchaseLiters}" ${fuelPurchaseLiters <= 0 || state.balance.UAH < fuelPurchaseCost ? 'disabled' : ''}>${fuelPurchaseLiters > 0 ? `Закупити ${fuelPurchaseLiters.toFixed(3)} л · ${currency(fuelPurchaseCost)}` : 'Бак заповнений'}</button></div>
          ${state.batches.some((batch) => batch.quantityTons > 0) ? state.batches.filter((batch) => batch.quantityTons > 0).map((batch) => {
            const cropId = batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08';
            const crop = getCrop(cropId);
            const availableTons = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
            return `<div class="batch-row"><div><strong>${crop.name}</strong><small>${batch.skuCode} · ${batch.qualityPct}% якості${batch.reservedTons > 0 ? ` · ${batch.reservedTons.toFixed(3)} т у рейсі` : ''}</small></div><strong>${availableTons.toFixed(2)} т вільно</strong><button class="sell-button" data-sell="${batch.batchId}" ${availableTons <= 0 ? 'disabled' : ''}>Продати</button></div>`;
          }).join('') : '<p class="empty-state">Поки що порожньо. Перша партія з’явиться після жнив.</p>'}
        </section>
        <section class="panel log-panel"><div class="panel-heading"><div><p class="eyebrow">ГОСПОДАРСЬКИЙ ЖУРНАЛ</p><h2>Останні події</h2></div></div><div class="event-list">${[...state.eventLog].slice(-4).reverse().map((event) => `<p><span class="event-dot"></span>${event}</p>`).join('')}</div></section>
      </section>
      <footer class="controls"><div><span class="control-indicator ${state.isPaused ? 'paused' : ''}"></span><span>${state.isPaused ? 'На паузі' : 'Час іде природно'}</span></div><div class="control-actions"><button class="secondary-button" data-action="pause">${state.isPaused ? 'Продовжити' : 'Пауза'}</button><button class="secondary-button" data-action="save">Зберегти</button></div></footer>
    </div>
  `;
  const harvestTons = state.batches.reduce((total, batch) => total + batch.quantityTons, 0);
  const activeTask = quests.find((quest) => quest.kind === 'task');
  const growthQuest = quests.find((quest) => quest.kind === 'growth');
  const emptyQuest = quests.find((quest) => quest.kind === 'empty');
  const gameScreen = `
    <main class="premium-yard" id="yard-dashboard">
      <div class="premium-layout">
        <aside class="yard-glass yard-side-left" aria-labelledby="farm-statistics-title">
          <div class="yard-panel-title"><div><p class="yard-kicker">ГОСПОДАРСТВО</p><h2 id="farm-statistics-title">Статистика господарства</h2></div></div>
          <dl class="farm-stat-list">
            <div class="farm-stat-line"><dt>Земельний банк</dt><dd><strong>${farmStatistics.landBankHa.toLocaleString('uk-UA')} га</strong></dd></div>
            <div class="farm-stat-line"><dt>Зерно на складі</dt><dd><strong>${harvestTons.toLocaleString('uk-UA', { maximumFractionDigits: 1 })} т</strong></dd></div>
            <div class="farm-stat-line"><dt>Тварини</dt><dd><strong>${farmStatistics.animalHeads.toLocaleString('uk-UA')} гол.</strong></dd></div>
            <div class="farm-stat-line"><dt>Прибуток · 30 діб</dt><dd><strong>${currency(farmStatistics.profitLast30DaysUah)}</strong></dd></div>
            <div class="farm-stat-line"><dt>Населення</dt><dd><strong title="Буде доступно після системи населення">—</strong></dd></div>
            <div class="farm-stat-line"><dt>Задоволеність</dt><dd><strong title="Буде доступно після системи населення">—</strong></dd></div>
            <div class="farm-stat-line"><dt>Досвід</dt><dd><strong title="Система досвіду ще не реалізована">—</strong></dd></div>
          </dl>
        </aside>
        <div class="premium-center" aria-hidden="true"></div>
        <aside class="yard-glass yard-side-right" aria-labelledby="active-quests-title">
          <div class="yard-panel-title"><div><p class="yard-kicker">СИМУЛЯЦІЯ</p><h2 id="active-quests-title">Активні завдання</h2></div>${state.isPaused ? '<span class="pause-badge">ПАУЗА</span>' : ''}</div>
          ${activeTask?.kind === 'task' ? `<div class="quest-card"><strong>${activeTask.title}</strong>${progressBar('Прогрес задачі', activeTask.progressPct)}<span>${activeTask.progressPct.toLocaleString('uk-UA', { maximumFractionDigits: 1 })} %${activeTask.unitId ? ` · ${activeTask.unitId}` : ''}</span><time>${activeTask.etaDateTime}</time></div>` : growthQuest?.kind === 'growth' ? `<div class="quest-card"><strong>${growthQuest.cropName} · ріст</strong>${progressBar('Ріст культури', growthQuest.progressPct)}<span>${growthQuest.progressPct.toLocaleString('uk-UA', { maximumFractionDigits: 1 })} %</span></div>` : `<p class="empty-state">${emptyQuest?.kind === 'empty' ? emptyQuest.title : 'Немає активних робіт'}</p>`}
          <article class="goal-card" aria-labelledby="goal-title">
            <p class="yard-kicker">ВАШ НАСТУПНИЙ КРОК</p><h3 id="goal-title">${goal.title}</h3>
            <p>${goal.description}</p>
            ${!state.field.cropId && state.field.soilAnalyzed ? `<label class="premium-crop-picker">Культура для посіву<select data-crop-choice aria-label="Культура для посіву"><option value="C-03" ${selectedCropId === 'C-03' ? 'selected' : ''}>Ярий ячмінь</option><option value="C-08" ${selectedCropId === 'C-08' ? 'selected' : ''}>Соя</option></select></label>` : ''}
            <button type="button" class="primary-button goal-action" data-action="goal" data-focus-key="goal-action" ${goal.disabled || !goal.command ? 'disabled aria-disabled="true"' : ''}>${goal.action}<span aria-hidden="true">→</span></button>
            ${goal.disabled ? '<p class="goal-unavailable">Дія зараз недоступна: перевірте умови, кошти, погоду та поточні роботи.</p>' : ''}
          </article>
          <div class="yard-panel-title event-heading"><div><p class="yard-kicker">ГОСПОДАРСЬКИЙ ЖУРНАЛ</p><h2>Останні події</h2></div><button type="button" class="icon-button" data-action="open-journal" data-focus-key="journal-open" aria-label="Відкрити журнал подій">${icon('news', 19)}</button></div>
          <div class="premium-events">${tickerItems.map((event) => `<p>${event.date && event.time ? `<time>${formatHudDate(event.date, Number(event.time.slice(0, 2)) * 60 + Number(event.time.slice(3, 5)))}</time> · ` : ''}${event.text}</p>`).join('') || '<p>Подій поки немає.</p>'}</div>
        </aside>
      </div>
      <div class="yard-actions" aria-label="Дії господарства">
        <button type="button" class="estate-open" data-action="open-estate" data-focus-key="estate-open">${icon('warehouse', 19)}<span>Господарство</span></button>
      </div>
    </main>
  `;
  const overlays = `
    <section class="estate-drawer" ${estateDrawerOpen ? '' : 'hidden'} aria-hidden="${!estateDrawerOpen}">
      <button type="button" class="drawer-backdrop" data-action="close-estate" aria-label="Закрити панель господарства"></button>
      <div class="estate-dialog" role="dialog" aria-modal="true" aria-labelledby="estate-title">
        <header class="estate-dialog-header"><h2 id="estate-title">Господарство</h2><button type="button" class="dialog-close" data-action="close-estate" data-focus-key="estate-close" aria-label="Закрити панель">${icon('close', 20)}</button></header>
        <div class="estate-content">${legacyScreen}</div>
      </div>
    </section>
    <section class="journal-overlay" ${journalOpen ? '' : 'hidden'} aria-hidden="${!journalOpen}">
      <button type="button" class="journal-backdrop" data-action="close-journal" aria-label="Закрити журнал подій"></button>
      <div class="journal-dialog" role="dialog" aria-modal="true" aria-labelledby="journal-title">
        <header class="journal-dialog-header"><h2 id="journal-title">Журнал подій</h2><button type="button" class="dialog-close" data-action="close-journal" data-focus-key="journal-close" aria-label="Закрити журнал">${icon('close', 20)}</button></header>
        <div class="journal-list">${selectNewsTicker(state, 50).map((event) => `<article class="journal-entry">${event.date && event.time ? `<time>${formatHudDate(event.date, Number(event.time.slice(0, 2)) * 60 + Number(event.time.slice(3, 5)))}</time>` : ''}<p>${event.text}</p></article>`).join('') || '<p class="empty-state">Подій поки немає.</p>'}</div>
      </div>
    </section>
  `;
  appRoot.innerHTML = renderAppShell(state, gameScreen, overlays
    + (fieldMachinesOpenId ? fieldMachinesModule
      ? fieldMachinesModule.renderFieldMachinesDialog(state, fieldMachinesOpenId)
      : `<div class="field-machines-overlay"><div class="field-machines-dialog" role="dialog" aria-modal="true" aria-label="Техніка на полі"><header class="field-machines-header"><h2>Техніка на полі</h2><button type="button" class="field-machines-close" data-action="close-field-machines" data-focus-key="field-machines-close" aria-label="Закрити вікно">${icon('close', 24)}</button></header><div class="field-machines-content">${fieldMachinesLoadError ? 'Не вдалося завантажити дані техніки.' : 'Завантаження…'}</div></div></div>`
      : '')
    + (settingsOpen ? renderSettingsDialog(undefined, getInstallState()) : ''), selectedFieldId,
  { selectedCropId, notice, saveError }, hudDetailsOpen, {
    unreadJournal,
    toasts: toastMarkup,
    eventPill: canShowEventPill ? eventPillText : '',
    moreOpen,
  });
  updateMap();
  mountSectionPanels({ root: appRoot, getState: () => state, issue, notice, rerender: render });
  if (fieldMachinesOpenId || settingsOpen || journalOpen || moreOpen) {
    appRoot.querySelectorAll<HTMLElement>('.app-hud, .app-stage, .app-nav, .panel-host > .panel-sheet')
      .forEach((element) => { element.inert = true; });
  }
  const focusableElements = appRoot.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],select,input,[tabindex="0"]');
  focusableElements.forEach((element, index) => {
    if (!element.dataset.focusKey) {
      const signature = Object.entries(element.dataset).sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}-${value ?? ''}`).join('-');
      element.dataset.focusKey = signature || `focus-${index}`;
    }
  });
  const focusKeyToRestore = focusAfterRenderKey ?? previousFocusKey;
  const nextFocus = focusKeyToRestore
    ? [...focusableElements].find((element) => element.dataset.focusKey === focusKeyToRestore)
    : undefined;
  const fallbackFocus = focusKeyToRestore === 'field-machines-open'
    ? appRoot.querySelector<HTMLElement>('.polya-field-area[aria-selected="true"]')
    : null;
  const focusTarget = nextFocus ?? fallbackFocus;
  focusTarget?.focus({ preventScroll: true });
  if (!focusKeyToRestore?.startsWith('route-') && focusTarget && document.activeElement === focusTarget) {
    focusAfterRenderKey = null;
  }
  const content = appRoot.querySelector<HTMLElement>('.app-content');
  if (content) content.scrollTop = contentScrollTop;
  const drawerContent = appRoot.querySelector<HTMLElement>('.estate-content');
  if (drawerContent) drawerContent.scrollTop = drawerScrollTop;
  const journalContent = appRoot.querySelector<HTMLElement>('.journal-list');
  if (journalContent) journalContent.scrollTop = journalScrollTop;
  const cashValue = appRoot.querySelector<HTMLElement>('[data-hud-money]');
  const cashDelta = appRoot.querySelector<HTMLElement>('[data-cash-delta]');
  if (cashValue && state.balance.UAH !== lastRenderedCash) {
    const oldCash = lastRenderedCash;
    const newCash = state.balance.UAH;
    const change = newCash - oldCash;
    cashValue.textContent = formatCompactMoney(oldCash);
    if (cashDelta) {
      cashDelta.textContent = `${change > 0 ? '+' : '−'}${formatMoney(Math.abs(change))}`;
      cashDelta.classList.toggle('cash-increase', change > 0);
      cashDelta.classList.toggle('cash-decrease', change < 0);
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cashValue.textContent = formatCompactMoney(newCash);
    } else {
      const start = performance.now();
      const animate = (now: number): void => {
        const progress = Math.min(1, (now - start) / 400);
        cashValue.textContent = formatCompactMoney(oldCash + (newCash - oldCash) * progress);
        if (progress < 1) window.requestAnimationFrame(animate);
      };
      window.requestAnimationFrame(animate);
    }
    window.setTimeout(() => {
      if (cashDelta?.isConnected) cashDelta.textContent = '';
    }, 800);
    lastRenderedCash = newCash;
  }
  const tickerMessage = appRoot.querySelector<HTMLButtonElement>('.ticker-message');
  if (tickerMessage) {
    tickerMessage.replaceChildren();
    const item = tickerItems[tickerIndex];
    if (item) {
      const timestamp = document.createElement('time');
      timestamp.textContent = `${item.date} ${item.time}`;
      tickerMessage.append(timestamp, document.createTextNode(` · ${item.text}`));
    } else {
      tickerMessage.textContent = 'Господарство створено. Подій поки немає.';
    }
    tickerMessage.addEventListener('mouseenter', () => { tickerPaused = true; });
    tickerMessage.addEventListener('mouseleave', () => { tickerPaused = false; });
    tickerMessage.addEventListener('focus', () => { tickerPaused = true; });
    tickerMessage.addEventListener('blur', () => { tickerPaused = false; });
  }
  const navTrack = appRoot.querySelector<HTMLElement>('.app-nav-track');
  const activeNavButton = navTrack?.querySelector<HTMLElement>('[aria-current="page"]');
  if (navTrack && activeNavButton) {
    navTrack.scrollLeft = navScrollLeft;
    const trackBounds = navTrack.getBoundingClientRect();
    const buttonBounds = activeNavButton.getBoundingClientRect();
    if (buttonBounds.left < trackBounds.left) {
      navTrack.scrollLeft += buttonBounds.left - trackBounds.left;
    } else if (buttonBounds.right > trackBounds.right) {
      navTrack.scrollLeft += buttonBounds.right - trackBounds.right;
    }
  }

  appRoot.querySelectorAll<HTMLButtonElement>('[data-route]').forEach((button) => {
    button.addEventListener('click', () => {
      moreOpen = false;
      const section = APP_SECTIONS.find((item) => item.id === button.dataset.route);
      if (section) navigateToSection(section.id);
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-nav-more]')?.addEventListener('click', () => {
    moreOpen = true;
    render();
    appRoot.querySelector<HTMLElement>('#more-sheet [data-nav-item]')?.focus({ preventScroll: true });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-sheet-close="more"]').forEach((button) => {
    button.addEventListener('click', () => {
      moreOpen = false;
      focusAfterRenderKey = 'nav-more';
      render();
    });
  });

  bindPolyaPanel({
    root: appRoot,
    state,
    selectedCropId,
    selectedFieldId,
    onCropChange: (cropId) => { selectedCropId = cropId; render(); },
    onFieldSelect: (fieldId, focusKey) => {
      selectedFieldId = fieldId;
      focusAfterRenderKey = focusKey;
      render();
    },
    onMachineDialog: (fieldId) => {
      fieldMachinesOpenId = fieldId;
      focusAfterRenderKey = fieldId ? 'field-machines-close' : 'field-machines-open';
      render();
      if (fieldId && !fieldMachinesModule) {
        fieldMachinesLoadError = false;
        void import('./ui/panels/polya/renderFieldMachinesDialog').then((module) => {
          fieldMachinesModule = module;
          if (fieldMachinesOpenId === fieldId) render();
        }).catch((error: unknown) => {
          console.error('Не вдалося завантажити техніку на полі:', error);
          fieldMachinesLoadError = true;
          if (fieldMachinesOpenId === fieldId) render();
        });
      }
    },
    onTabFocus: (focusKey) => { focusAfterRenderKey = focusKey; },
    issue,
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-action="goal"]').forEach((button) => {
    button.addEventListener('click', () => {
    if (goal.command) issue(goal.command);
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-action="pause"]').forEach((button) => {
    button.addEventListener('click', () => {
      issue({ commandKey: `pause-${state.gameMinute}-${state.processedCommandKeys.length}`, commandType: 'TOGGLE_PAUSE', payload: { isPaused: !state.isPaused }, issuedAtGameMinute: state.gameMinute });
    });
    appRoot.querySelector<HTMLButtonElement>('[data-action="toggle-hud"]')?.addEventListener('click', () => {
      hudDetailsOpen = !hudDetailsOpen;
      render();
    });
    appRoot.querySelector<HTMLButtonElement>('[data-action="toggle-fullscreen"]')?.addEventListener('click', () => {
      void (async () => {
        try {
          if (document.fullscreenElement) {
            await document.exitFullscreen();
          } else {
            await document.documentElement.requestFullscreen();
            await lockLandscape();
          }
        } catch {
          // Fullscreen and orientation lock are unavailable on some browsers.
        }
        render();
      })();
    });
    appRoot.querySelectorAll<HTMLButtonElement>('[data-action="open-settings"]').forEach((settingsButton) => {
      settingsButton.addEventListener('click', () => {
      settingsReturnFocusKey = settingsButton?.closest('[data-more-sheet]') ? 'nav-more' : 'settings-open';
      moreOpen = false;
      settingsOpen = true;
      focusAfterRenderKey = 'settings-close';
      render();
      });
    });
    appRoot.querySelector<HTMLButtonElement>('[data-action="close-settings"]')?.addEventListener('click', () => {
      settingsOpen = false;
      focusAfterRenderKey = settingsReturnFocusKey;
      render();
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-install-button]')?.addEventListener('click', () => {
    void promptInstall().catch((error: unknown) => {
      console.warn('Не вдалося встановити застосунок:', error);
    }).finally(() => { if (settingsOpen) render(); });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-action="open-estate"]')?.addEventListener('click', () => {
    drawerReturnFocusKey = 'estate-open';
    estateDrawerOpen = true;
    focusAfterRenderKey = 'estate-close';
    render();
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-action="close-estate"]').forEach((button) => {
    button.addEventListener('click', () => {
      estateDrawerOpen = false;
      focusAfterRenderKey = drawerReturnFocusKey;
      render();
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-action="open-journal"]').forEach((button) => {
    button.addEventListener('click', () => {
      moreOpen = false;
      journalReturnFocusKey = button.closest('[data-more-sheet]') ? 'nav-more' : button.dataset.focusKey ?? 'journal-open';
      markJournalSeen();
      journalOpen = true;
      focusAfterRenderKey = 'journal-close';
      render();
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-action="close-journal"]').forEach((button) => {
    button.addEventListener('click', () => {
      journalOpen = false;
      focusAfterRenderKey = journalReturnFocusKey;
      render();
    });
    appRoot.querySelectorAll<HTMLButtonElement>('.toast-close').forEach((button) => {
      button.addEventListener('click', () => {
        const toastId = button.closest<HTMLElement>('[data-toast]')?.dataset.toast;
        if (!toastId) return;
        toastQueue = toastQueue.filter((toast) => toast.id !== toastId);
        scheduleToastExpiry();
        render();
      });
    });
  });
  navTrack?.addEventListener('keydown', (event) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const buttons = [...navTrack.querySelectorAll<HTMLButtonElement>('[data-nav-item], [data-nav-more]')]
      .filter((button) => button.getClientRects().length > 0 && !button.disabled);
    const currentIndex = buttons.indexOf(event.target);
    const destinationIndex = event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? (currentIndex + 1) % buttons.length
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? (currentIndex - 1 + buttons.length) % buttons.length
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? buttons.length - 1
            : -1;
    if (destinationIndex < 0) return;
    event.preventDefault();
    const destination = buttons[destinationIndex];
    if (!destination) return;
    destination.focus();
  });
  appRoot.querySelector<HTMLButtonElement>('[data-action="save"]')?.addEventListener('click', () => {
    issue({
      commandKey: `save-${state.gameMinute}-${state.processedCommandKeys.length}`,
      commandType: 'SAVE_STATE',
      payload: { slotId: 'main' },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-sell]').forEach((button) => {
    button.addEventListener('click', () => {
      const batch = state.batches.find((item) => item.batchId === button.dataset.sell);
      if (!batch) return;
      const quantityTons = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
      if (quantityTons <= 0) return;
      issue({ commandKey: `sell-${batch.batchId}-${state.gameMinute}`, commandType: 'SELL_BATCH', payload: { batchId: batch.batchId, quantityTons }, issuedAtGameMinute: state.gameMinute });
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-sell-eggs]').forEach((button) => {
    button.addEventListener('click', () => {
      const batch = state.eggBatches.find((item) => item.batchId === button.dataset.sellEggs);
      if (!batch) return;
      issue({
        commandKey: `sell-eggs-${batch.batchId}-${state.gameMinute}`,
        commandType: 'SELL_EGGS',
        payload: { batchId: batch.batchId, quantityThousands: batch.quantityThousands },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-build-poultry]')?.addEventListener('click', () => {
    issue({
      commandKey: 'build-poultry-house',
      commandType: 'BUILD_POULTRY_HOUSE',
      payload: { infrastructureId: 'INF-11' },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-buy-layers]')?.addEventListener('click', (event) => {
    const heads = Number((event.currentTarget as HTMLButtonElement).dataset.buyLayers);
    if (!Number.isInteger(heads) || heads <= 0) return;
    issue({
      commandKey: `buy-layers-${state.gameMinute}-${state.animals.length}`,
      commandType: 'BUY_LAYERS',
      payload: { heads },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-buy-feed]')?.addEventListener('click', (event) => {
    const quantity = Number((event.currentTarget as HTMLButtonElement).dataset.buyFeed);
    if (!Number.isFinite(quantity) || quantity <= 0) return;
    issue({
      commandKey: `buy-feed-${state.gameMinute}-${state.feedStockKg}`,
      commandType: 'BUY_ANIMAL_RESOURCE',
      payload: { skuCode: 'SKU-60', quantity },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-buy-water]')?.addEventListener('click', (event) => {
    const quantity = Number((event.currentTarget as HTMLButtonElement).dataset.buyWater);
    if (!Number.isFinite(quantity) || quantity <= 0) return;
    issue({
      commandKey: `buy-water-${state.gameMinute}-${state.waterStockCubicMeters}`,
      commandType: 'BUY_ANIMAL_RESOURCE',
      payload: { skuCode: 'SKU-59', quantity },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-buy-fuel]')?.addEventListener('click', (event) => {
    const liters = Number((event.currentTarget as HTMLButtonElement).dataset.buyFuel);
    if (!Number.isFinite(liters) || liters <= 0) return;
    issue({
      commandKey: `buy-fuel-${state.gameMinute}-${state.fuelMovements.length}-${liters}`,
      commandType: 'BUY_FUEL',
      payload: { liters },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-build-processing]')?.addEventListener('click', () => {
    issue({
      commandKey: 'build-processing-plant',
      commandType: 'BUILD_PROCESSING_PLANT',
      payload: { recipeId: 'PR-01' },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-upgrade-stage]')?.addEventListener('click', (event) => {
    const stage = Number((event.currentTarget as HTMLButtonElement).dataset.upgradeStage);
    if (stage !== 2 && stage !== 3) return;
    issue({
      commandKey: `upgrade-stage-${stage}`,
      commandType: 'UPGRADE_DEVELOPMENT_STAGE',
      payload: { stage },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-deliver]').forEach((button) => {
    button.addEventListener('click', () => {
      const quantityTons = Number(button.dataset.deliverQuantity);
      if (!Number.isFinite(quantityTons) || quantityTons <= 0) return;
      issue({
        commandKey: `deliver-${button.dataset.deliver}-${state.gameMinute}`,
        commandType: 'DELIVER_BATCH',
        payload: { batchId: button.dataset.deliver ?? '', quantityTons, routeId: 'RT-01' },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-process-soy]').forEach((button) => {
    button.addEventListener('click', () => {
      const quantityTons = Number(button.dataset.processQuantity);
      if (!Number.isFinite(quantityTons) || quantityTons <= 0) return;
      issue({
        commandKey: `process-soy-${button.dataset.processSoy}-${state.gameMinute}-${quantityTons}`,
        commandType: 'PROCESS_SOYBEANS',
        payload: { batchId: button.dataset.processSoy ?? '', quantityTons },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-sell-processed]').forEach((button) => {
    button.addEventListener('click', () => {
      const batch = state.processedBatches.find((item) => item.batchId === button.dataset.sellProcessed);
      if (!batch) return;
      issue({
        commandKey: `sell-processed-${batch.batchId}-${state.gameMinute}`,
        commandType: 'SELL_PROCESSED_PRODUCT',
        payload: { batchId: batch.batchId, quantityTons: batch.quantityTons },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-buy-machine]').forEach((button) => {
    button.addEventListener('click', () => {
      const machine = machineryCatalog.find((item) => item.id === button.dataset.buyMachine);
      if (!machine) return;
      issue({
        commandKey: `buy-${machine.id}-${state.machines.filter((item) => item.modelId === machine.id).length + 1}`,
        commandType: 'BUY_MACHINE',
        payload: { machineId: machine.id },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-service-machine]').forEach((button) => {
    button.addEventListener('click', () => {
      const machine = state.machines.find((item) => item.unitId === button.dataset.serviceMachine);
      const serviceType = button.dataset.serviceType;
      if (!machine || (serviceType !== 'TO250' && serviceType !== 'REPAIR')) return;
      issue({
        commandKey: `service-${machine.unitId}-${serviceType}-${state.gameMinute}`,
        commandType: 'SERVICE_MACHINE',
        payload: { unitId: machine.unitId, serviceType },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-hire-worker]').forEach((button) => {
    const specialty = staffCatalog.find((item) => item.id === button.dataset.hireWorker);
    const gradeSelect = specialty
      ? appRoot.querySelector<HTMLSelectElement>(`[data-grade="${specialty.id}"]`)
      : null;
    gradeSelect?.addEventListener('change', () => {
      if (!specialty || !gradeSelect) return;
      const grade = Number(gradeSelect.value);
      if (![1, 2, 3, 4, 5].includes(grade)) return;
      const preview = appRoot.querySelector<HTMLElement>(`[data-salary-preview="${specialty.id}"]`);
      if (preview) preview.textContent = `Розряд ${grade} · ${currency(Math.round(specialty.baseMonthlySalaryUah * gradeMultiplier(grade)))}/міс.`;
    });
    button.addEventListener('click', () => {
      if (!specialty) return;
      const selectedGrade = Number(gradeSelect?.value ?? 3);
      const grade = ([1, 2, 3, 4, 5] as const).find((value) => value === selectedGrade);
      if (!grade) {
        notice = 'Оберіть коректний розряд працівника.';
        render();
        return;
      }
      issue({
        commandKey: `hire-${specialty.id}-${state.gameMinute}`,
        commandType: 'HIRE_WORKER',
        payload: { specialtyId: specialty.id, grade },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });

  updateScene();
  const renderedShell = appRoot.querySelector('.app-shell');
  queueMicrotask(() => {
    if (!renderedShell?.isConnected || !focusKeyToRestore?.startsWith('route-')
      || (focusAfterRenderKey && focusAfterRenderKey !== focusKeyToRestore)) return;
    const nextFocus = [...appRoot.querySelectorAll<HTMLElement>('[data-focus-key]')]
      .find((element) => element.dataset.focusKey === focusKeyToRestore);
    nextFocus?.focus({ preventScroll: true });
    if (nextFocus && document.activeElement === nextFocus && focusAfterRenderKey === focusKeyToRestore) {
      focusAfterRenderKey = null;
    }
  });
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (moreOpen) {
      moreOpen = false;
      focusAfterRenderKey = 'nav-more';
      render();
      return;
    }
    if (hudDetailsOpen) {
      hudDetailsOpen = false;
      render();
      return;
    }
    if (settingsOpen) {
      settingsOpen = false;
      focusAfterRenderKey = 'settings-open';
      render();
      return;
    }
    if (journalOpen) {
      journalOpen = false;
      focusAfterRenderKey = journalReturnFocusKey;
      render();
      return;
    }
    if (estateDrawerOpen) {
      estateDrawerOpen = false;
      focusAfterRenderKey = drawerReturnFocusKey;
      render();
      return;
    }
  }

  if (event.key !== 'Tab' || (!settingsOpen && !journalOpen && !estateDrawerOpen && !moreOpen)) return;
  const dialog = getRoot().querySelector<HTMLElement>(
    moreOpen ? '#more-sheet' : settingsOpen ? '.settings-dialog' : journalOpen ? '.journal-dialog' : '.estate-dialog',
  );
  const controls = dialog
    ? [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],select,input,[tabindex="0"]')]
    : [];
  const first = controls[0];
  const last = controls.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

document.addEventListener('click', (event) => {
  if (!hudDetailsOpen || !(event.target instanceof Element)) return;
  if (event.target.closest('[data-action="toggle-hud"], #hud-details')) return;
  hudDetailsOpen = false;
  render();
});

document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) void lockLandscape();
  render();
});

function startGame(): void {
  normalizeInitialRoute();
  const offline = advanceOfflineTime(state, Date.now());
  if (offline.error) {
    saveError = `Не вдалося виконати офлайн-розрахунок: ${messageForCode(offline.error)}`;
  } else {
    state = offline.state;
    offlineSummary = offline.summary ?? '';
    if (offlineSummary) {
      enqueueToast({
        kind: 'info',
        text: `Поки вас не було: ${offlineSummary}`,
        autoDismissMs: 8000,
        action: { label: 'Журнал', attr: 'data-action="open-journal"' },
      });
      offlineSummary = '';
    }
  }
  render();
  if (!saveDisabled) void persist();
  startGameTimer();
}

const savePresence = await loadGame();
startChoicePending = shouldShowStartScreen({ ...savePresence, saveDisabled });
window.addEventListener('resize', scheduleLayoutUpdate);
window.addEventListener('orientationchange', scheduleLayoutUpdate);
window.addEventListener('resize', render);
window.addEventListener('orientationchange', render);
const isStandalone = window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;
if (isStandalone) void lockLandscape();
const mobileQuality = window.matchMedia('(max-width: 760px)');
mobileQuality.addEventListener('change', (event) => {
  sceneLayer?.setQuality(event.matches ? 'mobile' : 'desktop');
});
window.addEventListener('hashchange', () => {
  hudDetailsOpen = false;
  moreOpen = false;
  const legacyRoute = resolveLegacyRoute(window.location.hash);
  if (legacyRoute) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${legacyRoute}`);
  }
  render();
});
window.addEventListener('sadyba-install-change', () => { if (settingsOpen) render(); });
if (startChoicePending) render();
else startGame();
void (async () => {
  try {
    fieldCatalogModule = await import('./core/data/fieldCatalog/selectFieldCatalog');
  } catch {
    try {
      fieldCatalogModule = await import('./core/data/fieldCatalog/selectFieldCatalog?retry');
    } catch (error) {
      console.warn('Не вдалося завантажити каталог полів після повторної спроби:', error);
      return;
    }
  }
  try {
    const loadedCatalogModule = fieldCatalogModule;
    if (!loadedCatalogModule) throw new Error('FIELD_CATALOG_MODULE_MISSING');
    loadedCatalogModule.selectFieldCatalog(state);
  } catch (error) {
    console.error('Не вдалося відтворити каталог полів:', error);
    saveError = 'Не вдалося відтворити каталог полів; збереження вимкнено.';
    saveDisabled = true;
    render();
  }
})();
window.setInterval(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || tickerPaused || tickerItems.length < 2) return;
  tickerIndex = (tickerIndex + 1) % tickerItems.length;
  const message = getRoot().querySelector<HTMLButtonElement>('.ticker-message');
  const item = tickerItems[tickerIndex];
  if (message && item) {
    message.style.opacity = '0';
    window.setTimeout(() => {
      if (!message.isConnected) return;
      message.replaceChildren();
      const timestamp = document.createElement('time');
      timestamp.textContent = `${item.date} ${item.time}`;
      message.append(timestamp, document.createTextNode(` · ${item.text}`));
      message.style.opacity = '1';
    }, 200);
  }
}, 6_000);

function startGameTimer(): void {
  window.setInterval(() => {
    if (state.isPaused) return;
    const previousDate = state.calendarDate;
    const previousStage = state.field.stage;
    const previousTaskId = state.activeTask?.taskId ?? null;
    const previousTaskRemaining = state.activeTask?.remainingMinutes ?? null;
    const previousMinute = state.gameMinute;
    if (!syncClock(Date.now())) {
      render();
      return;
    }
    if (state.gameMinute === previousMinute) return;
    void persist();
    const clock = getRoot().querySelector<HTMLElement>('[data-clock]');
    const hudDateTime = getRoot().querySelector<HTMLElement>('[data-hud-datetime]');
    const gameClock = `${String(Math.floor((state.gameMinute % 1440) / 60)).padStart(2, '0')}:${String(state.gameMinute % 60).padStart(2, '0')}`;
    if (clock) {
      clock.textContent = `${gameClock} · ${state.isPaused ? 'час зупинено' : 'час іде природно'}`;
    }
    if (hudDateTime) hudDateTime.textContent = formatHudDate(state.calendarDate, state.gameMinute % 1440);
    const taskChanged = (state.activeTask?.taskId ?? null) !== previousTaskId
      || (state.activeTask?.remainingMinutes ?? null) !== previousTaskRemaining;
    if (state.calendarDate !== previousDate || state.field.stage !== previousStage || taskChanged) render();
  }, 1_000);
}
