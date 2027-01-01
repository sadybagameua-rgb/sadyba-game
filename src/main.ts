import { executeCommand } from './core/engine';
import { createInitialStateV40 } from './core/initialStateV40';
import { readStoredSave, writeSaveAtomically, serializeSaveV41 } from './core/save';
import { loadSavedGame } from './core/loadState';
import { mountSaveTransfer } from './ui/panels/settings/lazySaveTransfer';
import { mergeV39IntoV41, mergeV40IntoV41, migrateToV41, projectV41ToV39, projectV41ForExecution } from './core/saveV41Migration';
import { executeWorkerHireV41 } from './core/workerRisks';
import type { Command, CommandV41, WorldState, WorldStateV40 } from './core/types';
import { renderAppShell } from './ui/AppShell';
import type { FieldCropId } from './ui/fieldConstants';
import { formatCompactMoney, formatHudDate, formatMoney } from './ui/format';
import { advanceElapsedTimeV41, advanceOfflineTimeV41Batched, gameMinutesForRealMilliseconds } from './ui/gameClock';
import { executeV40SetupCommand } from './core/engineV40';
import { dispatchV40 } from './core/dispatchV40';
import { executeV41Command, executeV41TimeCommand } from './core/engineV41';
import { isLogisticsCommand, migrateLogistics } from './core/logistics';
import { selectSites } from './ui/selectors/logisticsView';
import { renderSites, type SitesTab } from './ui/panels/sections/LogisticsViews';
import { executeOwnFieldOperationV41, isOwnFieldOperation } from './core/ownOperation';
import type { LogisticsRef } from './core/types';
import { addMachineFaultRisks, executeMachineServiceV41 } from './core/machineRisks';
import { renderSheet } from './ui/components/Sheet';
import { messageForCode } from './ui/messageForCode';
import { APP_SECTIONS, getSectionFromHash, navigateToSection, normalizeInitialRoute } from './ui/router';
import { parseMapRoute } from './ui/mapRoute';
import { backMapLevel, navigateMapRoute } from './ui/mapHistory';
import { formatEventMessage, selectNewsTicker } from './ui/selectors/newsTicker';
import { renderJournalSheet } from './ui/panels/journal/JournalSheet';
import { shouldShowStartScreen } from './ui/selectors/startOblasts';
import { renderStartOblastScreen } from './ui/panels/start/StartOblastScreen';
import { bindStartOblastScreen } from './ui/panels/start/bindStartOblastScreen';
import { bindPolyaPanel } from './ui/panels/polya/bindPolyaPanel';
import { bindHospodarstvoPanel } from './ui/panels/hospodarstvo/bindHospodarstvoPanel';
import { renderSettingsSheet } from './ui/panels/settings/SettingsDialog';
import { mountSectionPanels } from './ui/panels/lazySections';
import { mountRiskPanel } from './ui/panels/risk/lazyRisk';
import { mountFinancePanel } from './ui/panels/hospodarstvo/lazyFinance';
import { mountFarmCalendar } from './ui/panels/hospodarstvo/lazyFarmCalendar';
import { mountReports } from './ui/panels/weekly/lazyReports';
import { selectAutoReport } from './ui/selectors/weeklySummary';
import { goalFacts } from './core/goals';
import { selectLayoutMode, shouldPromptRotate } from './ui/selectors/layout';
import { renderToast } from './ui/components/Toast';
import { escapeHtml } from './ui/html';
import { countImportantUnread, enqueueUniqueToast, nextToasts, type ToastEntry, type ToastKind } from './ui/toasts';
import { lockLandscape } from './ui/orientationLock';
import { initSoundGestures } from './ui/sound/sfx';
import { getInstallState, initInstallPrompt, promptInstall } from './pwa/installPrompt';
import { registerServiceWorker } from './pwa/register';
import { selectLoopStep, type LoopAction } from './ui/selectors/loopStep';
import { selectTodo } from './ui/selectors/todo';
import { selectAdviserTip } from './ui/selectors/adviser';
import { selectCycleReport } from './ui/selectors/cycleReport';
import { selectNextExpansion } from './ui/selectors/nextExpansion';
import { selectGoalTodo } from './ui/selectors/todoSources';
import { createPanelController } from './ui/selectors/openPanel';
import { bindActionFeedback } from './ui/actionFeedback';
import './style.css';
import './ui/theme.css';
import './ui/layout.css';
import './ui/components/components.css';
import './ui/panels/polya/polya.css';
import './ui/panels/hospodarstvo/hospodarstvo.css';
import './ui/panels/settings/settings.css';

const SAVE_KEY = 'sadyba.save.v41';
const BACKUP_KEY = 'sadyba.save.v41.backup';
const LEGACY_SAVE_KEYS = ['sadyba.save.v40', 'sadyba.save.v39', 'sadyba.save.v38', 'sadyba.save.v37', 'sadyba.save.v36', 'sadyba.save.v35', 'sadyba.save.v34', 'sadyba.save.v33', 'sadyba.save.v32', 'sadyba.save.v31', 'sadyba.save.v30', 'sadyba.save.v29', 'sadyba.save.v28', 'sadyba.save.v27'];
const LEGACY_BACKUP_KEYS = LEGACY_SAVE_KEYS.map((key) => `${key}.backup`);
const SELECTED_FIELD_KEY = 'sadyba.ui.selectedFieldId';
const FOCUS_PARCEL_KEY = 'sadyba.ui.focusParcelId';
const PRELOAD_RECOVERY_KEY = 'sadyba.ui.preloadRecovery';
let preloadRecovery: Promise<void> | null = null;
function recoverStaleAssets(manual = false): Promise<void> {
  if (preloadRecovery) return preloadRecovery;
  try {
    if (!manual && sessionStorage.getItem(PRELOAD_RECOVERY_KEY)) return Promise.resolve();
    sessionStorage.setItem(PRELOAD_RECOVERY_KEY, '1');
  } catch (error: unknown) {
    console.error('Не вдалося зберегти стан відновлення:', error);
    if (!manual) return Promise.resolve();
  }
  preloadRecovery = (async () => {
    try {
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
        if (registration) await registration.unregister();
      }
      if ('caches' in window) {
        await Promise.all((await caches.keys()).filter((key) => key.startsWith('sadyba-')).map((key) => caches.delete(key)));
      }
    } catch (error: unknown) {
      console.error('Не вдалося очистити кеш застосунку:', error);
    }
    const url = new URL(window.location.href);
    url.searchParams.set('__sadyba_refresh', Date.now().toString());
    window.location.replace(url.href);
  })();
  return preloadRecovery;
}
function loadMapModule<T>(module: Promise<T>): Promise<T> {
  return module.catch((error: unknown) => {
    void recoverStaleAssets();
    throw error;
  });
}
window.addEventListener('vite:preloadError', (event) => {
  try {
    if (!sessionStorage.getItem(PRELOAD_RECOVERY_KEY)) {
      event.preventDefault();
      void recoverStaleAssets();
    }
  } catch (error: unknown) {
    console.error('Не вдалося перевірити стан відновлення:', error);
  }
});
function finishPreloadRecovery(): void {
  if (preloadRecovery) return;
  try {
    sessionStorage.removeItem(PRELOAD_RECOVERY_KEY);
  } catch (error: unknown) {
    console.error('Не вдалося очистити стан відновлення:', error);
  }
  const url = new URL(window.location.href);
  if (url.searchParams.has('__sadyba_refresh')) {
    url.searchParams.delete('__sadyba_refresh');
    window.history.replaceState(window.history.state, '', url.href);
  }
}
initInstallPrompt();
initSoundGestures();
normalizeInitialRoute();
window.addEventListener('load', registerServiceWorker);
const root = document.querySelector<HTMLDivElement>('#app');
if (!root) throw new Error('APP_ROOT_MISSING');

function getRoot(): HTMLDivElement {
  if (!root) throw new Error('APP_ROOT_MISSING');
  return root;
}

let stateV40: WorldStateV40 = createInitialStateV40();
let stateV41 = migrateToV41(stateV40);
let state: WorldState = projectV41ToV39(stateV41);

function updateV40(updated: WorldStateV40): void {
  stateV41 = addMachineFaultRisks(mergeV40IntoV41(stateV41, updated));
  stateV40 = projectV41ForExecution(stateV41);
}
let notice = '';
let reportOpen: 'weekly' | 'return' | null = null;
let saveError = '';
let saveQuotaExceeded = false;
let saveGeneration = 0;
let saveDisabled = false;
let startChoicePending = false;
let allowAutomaticOverlays = false;
let allowAutomaticWeeklyReports = false;
let allowAutomaticRisks = false;
let offlineProgress: { completed: number; total: number; error: string | null } | null = null;
let selectedCropId: FieldCropId = 'C-03';
let cropSelectionFieldId: string | null = null;
let farmSheetState: 'half' | 'full' = 'half';
let polyaSheetState: 'peek' | 'half' | 'full' = 'half';
const sectionSheetStates: Partial<Record<'zemlia' | 'tekhnika' | 'pratsivnyky' | 'bazar', 'peek' | 'half' | 'full'>> = {};
let selectedFieldId: string | null = sessionStorage.getItem(SELECTED_FIELD_KEY);
let fieldMachinesOpenId: string | null = null;
let fieldMachinesModule: typeof import('./ui/panels/polya/renderFieldMachinesDialog') | null = null;
let fieldMachinesLoadError = false;
let cropForecastFieldId: string | null = null;
let cropForecastModule: typeof import('./ui/panels/polya/renderCropForecast') | null = null;
let cropForecastLoadError = false;
let cycleSummaryOpen: { fieldId: string; cycleNo: number } | null = null;
let cycleSummaryModule: typeof import('./ui/panels/cycle/renderCycleSummary') | null = null;
let cycleSummaryLoadError = false;
let journalOpen = false;
let settingsOpen = false;
let hudDetailsOpen = false;
let moreOpen = false;
let attentionOpen = false;
let layersOpen = false;
let decisionsEmpty = false;
let sitesTab: SitesTab = 'mine';
let closeOpenMapPanel: (() => void) | null = null;
let changingPanel = false;
let farmReturnHash = '#/mapa';
let mapReturnFocus: { level: 'REGION' | 'COUNTRY'; id: string } | null = null;
function closeFarm(): void {
  if (window.location.hash !== farmReturnHash) window.location.hash = farmReturnHash;
}
let actionSuccessUntil = 0;
const actionFeedback = bindActionFeedback(getRoot());
const panelController = createPanelController((next) => {
  if (changingPanel) return;
  changingPanel = true;
  try {
    if (next !== 'region' && next !== 'field') closeOpenMapPanel?.();
    journalOpen = next === 'journal';
    settingsOpen = next === 'settings';
    moreOpen = next === 'more';
    if (next !== 'farm' && next !== 'more' && window.location.hash.startsWith('#/mapa/hospodarstvo')) {
      closeFarm();
    }
  } finally {
    changingPanel = false;
  }
});
let toastQueue: ToastEntry[] = [];
let toastTimer: number | null = null;
let toastSequence = 0;
let lastEventSignature: string | null = null;
const recentToastTimes = new Map<string, number>();
let lastToastSaveError = '';
let journalReturnFocusKey = 'journal-open';
let settingsReturnFocusKey = 'settings-open';
let lastRenderedCash = state.balance.UAH;
let lastAnimatedCycleSummaryKey: string | null = null;
let lastRenderedLoopStepId: string | null = null;
let lastDayCueAt = Number.NEGATIVE_INFINITY;
let saveQueue = Promise.resolve();
let focusAfterRenderKey: string | null = null;
let focusDeliveryAfterNavigation = false;
let todoExpanded = false;
let mapStepExpanded = false;
let mapStepBeforeFarm = false;
let mapModule: Promise<typeof import('./ui/panels/mapa/CountryMapScreen')> | null = null;
let regionMapModule: Promise<typeof import('./ui/panels/mapa/region/RegionMapScreen')> | null = null;
let plotMapModule: Promise<typeof import('./ui/panels/mapa/plot/PlotScreen')> | null = null;
let fieldCatalogModule: typeof import('./core/data/fieldCatalog/selectFieldCatalog') | null = null;
let fieldCatalogError: string | null = null;
let yardPinModule: typeof import('./ui/selectors/yardPin') | null = null;
const JOURNAL_SEEN_KEY = 'sadyba.ui.journalSeenMinute';
const storedSeenMinute = Number(sessionStorage.getItem(JOURNAL_SEEN_KEY));
let journalSeenMinute = Number.isFinite(storedSeenMinute) && sessionStorage.getItem(JOURNAL_SEEN_KEY) !== null
  ? storedSeenMinute : null;

function openCropForecast(fieldId: string): void {
  cropForecastFieldId = fieldId;
  render();
  if (cropForecastModule) return;
  cropForecastLoadError = false;
  void import('./ui/panels/polya/renderCropForecast').then((module) => {
    cropForecastModule = module;
    if (cropForecastFieldId === fieldId) render();
  }).catch((error: unknown) => {
    console.error('Не вдалося завантажити прогноз культур:', error);
    cropForecastLoadError = true;
    if (cropForecastFieldId === fieldId) render();
  });
}

function cycleSummaryTipId(fieldId: string, cycleNo: number): string {
  return `cycle-summary:${fieldId}#${cycleNo}`;
}

function openCycleSummary(fieldId: string, cycleNo: number, refresh = true): void {
  if (!selectCycleReport(stateV40, fieldId, cycleNo)) return;
  cycleSummaryOpen = { fieldId, cycleNo };
  const tipId = cycleSummaryTipId(fieldId, cycleNo);
  if (!stateV40.adviser.seenTipIds.includes(tipId)) {
    issue({
      commandKey: `cycle-summary-seen-${fieldId}-${cycleNo}-${stateV40.gameMinute}`,
      commandType: 'ADVISER_TIP_SEEN',
      payload: { tipId },
      issuedAtGameMinute: stateV40.gameMinute,
    }, false);
  }
  if (!cycleSummaryModule) {
    cycleSummaryLoadError = false;
    void import('./ui/panels/cycle/renderCycleSummary').then((module) => {
      cycleSummaryModule = module;
      if (cycleSummaryOpen?.fieldId === fieldId && cycleSummaryOpen.cycleNo === cycleNo) render();
    }).catch((error: unknown) => {
      console.error('Не вдалося завантажити підсумок циклу:', error);
      cycleSummaryLoadError = true;
      if (cycleSummaryOpen?.fieldId === fieldId && cycleSummaryOpen.cycleNo === cycleNo) render();
    });
  }
  if (refresh) render();
}

function openLatestCycleSummary(fieldId: string): void {
  const report = [...stateV40.cycleHistory]
    .filter((item) => item.fieldId === fieldId)
    .sort((a, b) => b.cycleNo - a.cycleNo)[0];
  if (report) openCycleSummary(report.fieldId, report.cycleNo);
}

function maybeOpenCycleSummary(): void {
  if (cycleSummaryOpen) return;
  const report = [...stateV40.cycleHistory]
    .sort((a, b) => a.harvestedAtMinute - b.harvestedAtMinute)
    .find((item) => !stateV40.adviser.seenTipIds.includes(cycleSummaryTipId(item.fieldId, item.cycleNo))
      && (item.soldTons >= item.harvestedTons || stateV40.gameMinute - item.harvestedAtMinute >= 3 * 1440));
  if (report) openCycleSummary(report.fieldId, report.cycleNo, false);
}

function renderCycleSummaryOverlay(): string {
  if (!cycleSummaryOpen) return '';
  const report = selectCycleReport(stateV40, cycleSummaryOpen.fieldId, cycleSummaryOpen.cycleNo);
  if (!report) return '';
  if (cycleSummaryModule) return cycleSummaryModule.renderCycleSummary(report, selectNextExpansion(stateV40), stateV40);
  return `<div class="cycle-summary-overlay">
    ${renderSheet({
      id: 'cycle-summary', title: 'Підсумок циклу', titleId: 'cycle-summary-title',
      state: 'full', size: 'wide', content: cycleSummaryLoadError ? 'Не вдалося завантажити підсумок.' : 'Завантаження…',
      closable: true, modal: true, closeAction: 'close-cycle-summary',
    })}
    <button class="ui-button ui-button--secondary sheet-scrim" data-action="close-cycle-summary" aria-label="Закрити підсумок"></button>
  </div>`;
}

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
  toastQueue = enqueueUniqueToast(toastQueue, recentToastTimes, {
    id: `toast-${now}-${toastSequence++}`,
    ...input,
    text: formatEventMessage(input.text),
    autoDismissMs: input.kind === 'error' ? 0 : input.autoDismissMs,
    createdAt: now,
  });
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

function notifyLatestEvent(): void {
  const latest = selectNewsTicker(state, 1)[0];
  const signature = latest ? JSON.stringify(latest) : '';
  if (lastEventSignature !== null && signature !== lastEventSignature && latest) {
    enqueueToast({ kind: 'info', text: latest.text, autoDismissMs: 4000 });
  }
  lastEventSignature = signature;
}

function applyLoopAction(fieldId: string, action: LoopAction, cropId: FieldCropId, stayOnMap = false): void {
  selectedFieldId = fieldId;
  sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
  if (action.command || action.commands) {
    for (const command of action.commands ?? (action.command ? [action.command] : [])) {
      if (!issue(command)) break;
      if (command.commandType === 'RENT_PARCEL') {
        selectedFieldId = command.payload.parcelId;
        if (!stayOnMap) navigateToSection('polya');
      }
    }
  } else if (action.attr === 'data-loop-focus-crop') {
    issue({ commandKey: `crop-choice-${fieldId}-${stateV40.gameMinute}-${stateV40.processedCommandKeys.length}`,
      commandType: 'SELECT_CROP', payload: { fieldId, cropId }, issuedAtGameMinute: stateV40.gameMinute });
  } else if (action.attr === 'data-cycle-summary') {
    openLatestCycleSummary(fieldId);
  } else {
    enqueueToast({ kind: 'warning', text: 'Ця справа змінилася. Перевірте актуальний крок.', autoDismissMs: 4000 });
    render();
  }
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
    render();
  });
}

updateLayout();

function updateMap(): void {
  const panel = document.querySelector<HTMLElement>('#mapa-panel');
  if (!panel) return;
  const currentRoute = () => parseMapRoute(window.location.hash.startsWith('#/mapa/hospodarstvo')
    ? farmReturnHash : window.location.hash);
  const route = currentRoute();
  const options: Parameters<typeof import('./ui/panels/mapa/CountryMapScreen').mountMapPanel>[1] = {
        startOblastId: state.catalog.startOblastId,
        getState: () => state,
        getStateV40: () => stateV40,
        getStateV41: () => stateV41,
        farmOpen: window.location.hash.startsWith('#/mapa/hospodarstvo'),
        onMapSelect: () => {
          if (window.location.hash.startsWith('#/mapa/hospodarstvo')) closeFarm();
        },
        onPanelChange: (panel) => {
          if (changingPanel) return;
          if (panel) panelController.open(panel);
          else if (panelController.current === 'region' || panelController.current === 'field') {
            panelController.open(null);
          }
          queueMicrotask(render);
        },
        onOpenFarm: () => { window.location.hash = '#/mapa/hospodarstvo'; },
        focusParcelId: sessionStorage.getItem(FOCUS_PARCEL_KEY),
        openField: (fieldId) => {
          selectedFieldId = fieldId;
          sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
          navigateToSection('polya');
        },
        onMapPrimaryAction: applyLoopAction,
        onMapCue: (cue) => {
          void import('./ui/sound/sfx').then(({ playCue }) => playCue(cue)).catch(() => undefined);
        },
        issue,
  };
  const mounted = route.level === 'COUNTRY'
    ? (() => {
      mapModule ??= loadMapModule(import('./ui/panels/mapa/CountryMapScreen'));
      return mapModule.then(({ mountMapPanel, closeOpenMapPanel: closeMap }) => {
        if (!panel.isConnected || getSectionFromHash(window.location.hash) !== 'mapa' || currentRoute().level !== 'COUNTRY') return;
        closeOpenMapPanel = closeMap;
        mountMapPanel(panel, options);
        const layers = panel.querySelector<HTMLElement>('[data-layers-panel]');
        if (layers) layers.hidden = !layersOpen;
        finishPreloadRecovery();
        if (mapReturnFocus?.level === 'COUNTRY') {
          panel.querySelectorAll<SVGElement>('[data-region]').forEach((item) => {
            if (item.dataset.region === mapReturnFocus?.id) item.focus({ preventScroll: true });
          });
          mapReturnFocus = null;
        }
      });
    })()
    : route.level === 'PLOT' ? (() => {
      plotMapModule ??= loadMapModule(import('./ui/panels/mapa/plot/PlotScreen'));
      return plotMapModule.then(({ mountPlotScreen, closeOpenMapPanel: closeMap }) => {
        const latest = currentRoute();
        if (!panel.isConnected || getSectionFromHash(window.location.hash) !== 'mapa'
          || latest.level !== 'PLOT' || latest.oblastId !== route.oblastId
          || latest.parcelId !== route.parcelId || latest.tab !== route.tab) return;
        closeOpenMapPanel = closeMap;
        mountPlotScreen(panel, { ...options, route, onOpenCropForecast: openCropForecast, onOpenCycleSummary: openCycleSummary,
          onMapPrimaryAction: (fieldId, action, cropId) => applyLoopAction(fieldId, action, cropId, true) });
        finishPreloadRecovery();
      });
    })() : (() => {
      regionMapModule ??= loadMapModule(import('./ui/panels/mapa/region/RegionMapScreen'));
      return regionMapModule.then(({ mountRegionMapScreen, closeOpenMapPanel: closeMap }) => {
        const latest = currentRoute();
        if (!panel.isConnected || getSectionFromHash(window.location.hash) !== 'mapa'
          || latest.level !== 'REGION' || latest.oblastId !== route.oblastId) return;
        closeOpenMapPanel = closeMap;
        mountRegionMapScreen(panel, { ...options, oblastId: route.oblastId });
        finishPreloadRecovery();
        if (mapReturnFocus?.level === 'REGION') {
          const plot = [...panel.querySelectorAll<SVGElement>('[data-region-plot]')]
            .find((item) => item.dataset.regionPlot === mapReturnFocus?.id);
          (plot ?? panel.querySelector<SVGElement>('.region-map'))?.focus({ preventScroll: true });
          mapReturnFocus = null;
        }
      });
    })();
  void mounted.catch((error: unknown) => {
    console.error('Не вдалося завантажити мапу:', error);
    if (panel.isConnected) {
      panel.innerHTML = '<div class="map-load-status" role="alert"><span>Не вдалося завантажити мапу.</span><button type="button" class="ui-button ui-button--secondary" data-map-reload>Оновити</button></div>';
      panel.querySelector<HTMLButtonElement>('[data-map-reload]')?.addEventListener('click', () => { void recoverStaleAssets(true); });
    }
    if (route.level === 'COUNTRY') mapModule = null;
    else if (route.level === 'REGION') regionMapModule = null;
    else plotMapModule = null;
  });
}

async function loadGame(): Promise<{ hasSave: boolean; hasBackup: boolean }> {
  const saved = readStoredSave(localStorage, SAVE_KEY, LEGACY_SAVE_KEYS);
  const backup = readStoredSave(localStorage, BACKUP_KEY, LEGACY_BACKUP_KEYS);
  const presence = { hasSave: saved !== null, hasBackup: backup !== null };
  if (saved === null && backup === null) return presence;
  try {
    const loaded = await loadSavedGame(saved, backup);
    if (!loaded.ok) {
      saveError = messageForCode(loaded.code);
      saveDisabled = true;
      return presence;
    }
    stateV41 = loaded.state;
    stateV40 = projectV41ForExecution(stateV41);
    syncLogistics();
    stateV40 = projectV41ForExecution(stateV41);
    state = projectV41ToV39(stateV41);
    if (loaded.source === 'backup') {
      const written = writeSaveAtomically(localStorage, SAVE_KEY, BACKUP_KEY, await serializeSaveV41(stateV41), null);
      saveQuotaExceeded = !written.ok;
      saveError = written.ok ? 'Відновлено резервну копію збереження.' : messageForCode(written.code);
    }
  } catch (error: unknown) {
    console.error('Не вдалося перевірити збереження:', error);
    saveError = 'Не вдалося перевірити збереження. Оновіть сторінку або завантажте файл.';
    saveDisabled = true;
  }
  return presence;
}

function persist(): Promise<void> {
  if (saveDisabled || startChoicePending) return Promise.resolve();
  const snapshot = structuredClone(stateV41);
  const generation = saveGeneration;
  saveQueue = saveQueue.then(async () => {
    if (saveDisabled || generation !== saveGeneration) return;
    try {
      const serialized = await serializeSaveV41(snapshot);
      if (saveDisabled || generation !== saveGeneration) return;
      const current = readStoredSave(localStorage, SAVE_KEY, LEGACY_SAVE_KEYS);
      const written = writeSaveAtomically(localStorage, SAVE_KEY, BACKUP_KEY, serialized, current);
      if (!written.ok) {
        saveQuotaExceeded = true;
        saveError = messageForCode(written.code);
        render();
        return;
      }
      const hadQuotaError = saveQuotaExceeded;
      saveQuotaExceeded = false;
      saveError = '';
      lastToastSaveError = '';
      if (hadQuotaError) render();
    } catch (error) {
      console.error('Не вдалося зберегти гру:', error);
      saveError = 'Не вдалося зберегти гру. Збережіть її у файл і спробуйте знову.';
      render();
    }

  });
  return saveQueue;
}

function replaceImportedState(incoming: typeof stateV41): Promise<boolean> {
  const operation = saveQueue.then(async () => {
    try {
      const next = structuredClone(incoming);
      next.lastRealTimestamp = Date.now();
      const previous = await serializeSaveV41(structuredClone(stateV41));
      const serialized = await serializeSaveV41(next);
      const written = writeSaveAtomically(localStorage, SAVE_KEY, BACKUP_KEY, serialized, previous);
      if (!written.ok) {
        saveQuotaExceeded = true; saveError = messageForCode(written.code); render(); return false;
      }
      saveGeneration++;
      stateV41 = next;
      stateV40 = projectV41ForExecution(next);
      state = projectV41ToV39(next);
      saveDisabled = false; saveQuotaExceeded = false; saveError = '';
      reportOpen = null; cropSelectionFieldId = null;
      selectedFieldId = next.fields[0]!.fieldId;
      sessionStorage.setItem(SELECTED_FIELD_KEY, selectedFieldId);
      return true;
    } catch (error: unknown) {
      console.error('Не вдалося замінити збереження:', error);
      saveError = 'Не вдалося замінити збереження. Поточна гра не змінена.';
      render(); return false;
    }
  });
  saveQueue = operation.then(() => undefined);
  return operation;
}

function syncClock(now: number): boolean {
  if (offlineProgress || saveDisabled) return false;
  if (stateV41.lastRealTimestamp > 0
    && gameMinutesForRealMilliseconds(now - stateV41.lastRealTimestamp) >= 1440) {
    void catchUpOffline(now);
    return false;
  }
  const result = advanceElapsedTimeV41(stateV41, now);
  if (result.error) {
    notice = `Не вдалося просунути час: ${messageForCode(result.error)}`;
    enqueueToast({ kind: 'error', text: notice, autoDismissMs: 0 });
    return false;
  }
  if (result.state.gameMinute !== stateV41.gameMinute) {
    if (Math.floor(result.state.gameMinute / (7 * 1440)) > Math.floor(stateV41.gameMinute / (7 * 1440))) {
      allowAutomaticWeeklyReports = true;
    }
    const ids = new Set(stateV41.riskEvents.map((risk) => risk.eventId));
    const fresh = result.state.riskEvents.filter((risk) => !ids.has(risk.eventId) && risk.resolvedOptionId === null);
    if (fresh.length) allowAutomaticRisks = true;
    for (const risk of fresh) {
      const label = { HAIL: 'Град: потрібне рішення щодо посівів.', PEST: 'Можливі шкідники: огляньте поле.',
        MACHINE_FAULT: 'Поломка техніки: оберіть спосіб продовжити роботу.', WORKER_ILL: 'Працівник захворів: потрібне рішення.',
        MARKET_NEWS: 'Новина ринку: перегляньте графік ціни.' }[risk.kind];
      enqueueToast({ kind: 'warning', text: label, autoDismissMs: 4000 });
    }
    if (fresh.length) void import('./ui/sound/sfx').then(({ playCue }) => playCue('alert'))
      .catch((error: unknown) => console.warn('Не вдалося відтворити сигнал події:', error));
    const oldLines = new Set(stateV41.eventLog);
    for (const line of result.state.eventLog) {
      if (!oldLines.has(line) && line.includes('Ціновий сигнал:')) enqueueToast({ kind: 'success', text: line, autoDismissMs: 4000 });
    }
  }
  stateV41 = result.state;
  stateV40 = projectV41ForExecution(stateV41);
  state = projectV41ToV39(stateV41);
  return true;
}

/** Координати моїх полів (anchor ділянки каталогу) для логістики DEC-118. */
function logisticsFieldPoints(): Record<string, [number, number]> {
  const points: Record<string, [number, number]> = {};
  // stateV41 — авторитетний стан: проєкція stateV40 після команди оновлюється пізніше.
  for (const item of fieldCatalogModule?.selectFieldCatalog(stateV41) ?? []) {
    // Куплена ділянка стає полем з тим самим id; стартове поле прив'язане через fieldId.
    if (item.fieldId) points[item.fieldId] = [item.anchor[0], item.anchor[1]];
    if (item.mode !== 'free' && !points[item.id]) points[item.id] = [item.anchor[0], item.anchor[1]];
  }
  return points;
}

function syncLogistics(): void {
  migrateLogistics(stateV41, logisticsFieldPoints());
}

/** Куди повернути трактор після роботи: вибір у діалозі (null — лишитися на краю поля), інакше найближчий мій ангар. */
let workReturnChoice: { value: LogisticsRef | null } | null = null;
function setWorkReturnChoice(value: LogisticsRef | null): void { workReturnChoice = { value }; }

/** Робота власною технікою (DEC-118): трактор і знаряддя на краю поля, пальне — з бака трактора. */
function executeOwnFieldOperation(command: Command | CommandV41) {
  if (!stateV41.logistics || !isOwnFieldOperation(command)) return null;
  syncLogistics();
  const choice = workReturnChoice;
  workReturnChoice = null;
  return executeOwnFieldOperationV41(stateV41, command as Parameters<typeof executeOwnFieldOperationV41>[1],
    fieldCatalogModule?.selectFieldCatalog(stateV40), choice ? choice.value : undefined);
}

function executeAppCommand(command: Command | CommandV41) {
  if (isLogisticsCommand(command)) {
    syncLogistics();
    return executeV41Command(stateV41, command);
  }
  if (command.commandType === 'BUY_FUEL' && stateV41.logistics) return { ok: false, code: 'FUEL_ONLY_AT_STATION', state: stateV41, events: [] as string[] };
  const own = executeOwnFieldOperation(command);
  if (own) return own;
  if (command.commandType === 'HIRE_WORKER') return executeWorkerHireV41(stateV41, command);
  if (command.commandType === 'ADVANCE_TIME') return executeV41TimeCommand(stateV41, command);
  if (command.commandType === 'SERVICE_MACHINE') return executeMachineServiceV41(stateV41, command);
  if (command.commandType === 'RESOLVE_RISK' || command.commandType === 'SET_PRICE_ALERT'
    || command.commandType === 'CLEAR_PRICE_ALERT' || command.commandType === 'WEEKLY_SUMMARY_SEEN'
    || command.commandType === 'RETURN_REPORT_SEEN') {
    return executeV41Command(stateV41, command);
  }
  if (command.commandType === 'RENT_PARCEL' || command.commandType === 'BUY_PARCEL'
    || command.commandType === 'RENT_FIELD' || command.commandType === 'ANALYZE_SOIL'
    || command.commandType === 'SELL_BATCH'
    || command.commandType === 'TILL_FIELD' || command.commandType === 'DISC_FIELD' || command.commandType === 'FERTILIZE_FIELD'
    || command.commandType === 'SPRAY_FIELD'
    || command.commandType === 'BUY_INPUT' || command.commandType === 'SKIP_SOIL_ANALYSIS'
    || command.commandType === 'SELECT_CROP'
    || command.commandType === 'ADVISER_SET'
    || command.commandType === 'ADVISER_TIP_SEEN') {
    return dispatchV40(stateV40, command, fieldCatalogModule?.selectFieldCatalog(stateV40));
  }
  if (command.commandType === 'SOW_CROP') {
    return dispatchV40(stateV40, {
      commandKey: command.commandKey,
      commandType: 'SOW_CROP',
      payload: {
        fieldId: command.payload.fieldId,
        cropId: command.payload.cropId,
        executor: 'executor' in command.payload ? command.payload.executor : 'CONTRACTOR',
        ...('executor' in command.payload ? {
          tractorUnitId: command.payload.tractorUnitId,
          implementUnitId: command.payload.implementUnitId,
        } : {}),
      },
      issuedAtGameMinute: command.issuedAtGameMinute,
    });
  }
  if (command.commandType === 'HARVEST_FIELD') {
    return dispatchV40(stateV40, {
      commandKey: command.commandKey,
      commandType: 'HARVEST_FIELD',
      payload: {
        fieldId: command.payload.fieldId,
        executor: 'executor' in command.payload ? command.payload.executor : 'CONTRACTOR',
      },
      issuedAtGameMinute: command.issuedAtGameMinute,
    });
  }
  return executeCommand(state, command, {
    catalog: fieldCatalogModule?.selectFieldCatalog(state),
  });
}

function issue(command: Command | CommandV41, refresh = true, save = true): boolean {
  const now = Date.now();
  const previousMinute = state.gameMinute;
  if (!syncClock(now)) {
    if (refresh) render();
    return false;
  }
  const previousGoals = goalFacts(stateV41);
  const result = executeAppCommand(command);
  actionFeedback.finish(result.ok);
  if (result.ok) {
    notice = '';
    if (result.events.length > 0) actionSuccessUntil = Date.now() + 250;
    if (result.state.schemaVersion === 41) {
      stateV41 = result.state;
      stateV40 = projectV41ForExecution(stateV41);
      state = projectV41ToV39(stateV41);
    } else if (result.state.schemaVersion === 40) {
      updateV40(result.state);
      state = projectV41ToV39(stateV41);
    } else {
      state = result.state;
      stateV41 = mergeV39IntoV41(stateV41, state);
      stateV40 = projectV41ForExecution(stateV41);
      state = projectV41ToV39(stateV41);
    }
    if (stateV41.logistics) syncLogistics();
    for (const goal of goalFacts(stateV41)) {
      if (goal.complete && !previousGoals.find((previous) => previous.id === goal.id)?.complete) {
        stateV41.eventLog.push(`${stateV41.calendarDate} — Ціль виконана: ${goal.title}.`);
      }
    }
    stateV40 = projectV41ForExecution(stateV41);
    state = projectV41ToV39(stateV41);
    if (command.commandType === 'RESOLVE_RISK' && command.payload.optionId === 'hire') {
      const risk = stateV41.riskEvents.find((risk) => risk.eventId === command.payload.eventId);
      const worker = risk?.kind === 'WORKER_ILL' ? stateV41.workers.find((worker) => worker.workerId === risk.targetId) : null;
      if (worker) {
        focusAfterRenderKey = `hire-${worker.specialtyId}`;
        window.location.hash = '#/pratsivnyky/naimannia';
      }
    }
    if (command.commandType === 'RESOLVE_RISK' && ['sell', 'alert'].includes(command.payload.optionId)) {
      const risk = stateV41.riskEvents.find((risk) => risk.eventId === command.payload.eventId);
      if (risk?.kind === 'MARKET_NEWS') window.location.hash = `#/bazar?item=${risk.targetId}`;
    }
    const commandNotice = result.events.at(-1);
    if (commandNotice && command.commandType !== 'ADVISER_SET') {
      notice = formatEventMessage(commandNotice);
      enqueueToast({ kind: 'success', text: commandNotice, autoDismissMs: 4000 });
    }
    const cue = command.commandType === 'SELL_BATCH' ? 'cash'
      : result.events.some((event) => event.includes('Зібрано')) ? 'harvest' : 'success';
    void import('./ui/sound/sfx').then(({ playCue }) => playCue(cue)).catch(() => undefined);
    if (save) void persist();
  } else {
    notice = messageForCode(result.code);
    enqueueToast({ kind: 'warning', text: notice, autoDismissMs: 0 });
    void import('./ui/sound/sfx').then(({ playCue }) => playCue('error')).catch(() => undefined);
    if (save && state.gameMinute !== previousMinute) void persist();
  }
  if (refresh) render();
  return result.ok;
}

function render(): void {
  const appRoot = getRoot();
  if (offlineProgress) {
    const { completed, total, error } = offlineProgress;
    appRoot.innerHTML = `<main class="offline-progress" role="status">
      <h1>Поки вас не було</h1>
      ${error ? `<p role="alert">${escapeHtml(error)}</p><button type="button" data-offline-retry>Спробувати знову</button>`
    : `<p>Розраховуємо події: ${completed} із ${total} хв.</p><progress max="${Math.max(1, total)}" value="${completed}"></progress>`}
    </main>`;
    appRoot.querySelector<HTMLButtonElement>('[data-offline-retry]')?.addEventListener('click', () => location.reload());
    return;
  }
  toastQueue = nextToasts(toastQueue, Date.now());
  if (saveError && !saveQuotaExceeded && saveError !== lastToastSaveError) {
    lastToastSaveError = saveError;
    enqueueToast({ kind: 'error', text: saveError, autoDismissMs: 0 });
  }
  notifyLatestEvent();
  if (allowAutomaticOverlays) maybeOpenCycleSummary();
  scheduleToastExpiry();
  if (startChoicePending) {
    appRoot.innerHTML = renderStartOblastScreen();
    bindStartOblastScreen(appRoot, (id, adviserEnabled) => {
      stateV40 = createInitialStateV40(state.seed, id);
      const adviserResult = executeV40SetupCommand(stateV40, {
        commandKey: `start-adviser-${state.seed}-${id}`,
        commandType: 'ADVISER_SET',
        payload: { enabled: adviserEnabled },
        issuedAtGameMinute: 0,
      });
      if (!adviserResult.ok) throw new Error(`START_ADVISER_SETUP_FAILED:${adviserResult.code}`);
      stateV40 = adviserResult.state;
      stateV41 = migrateToV41(stateV40);
      syncLogistics();
      state = projectV41ToV39(stateV41);
      startChoicePending = false;
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/mapa`);
      panelController.open(null);
      startGame();
    });
    return;
  }
  if (window.location.hash !== '#/polya') fieldMachinesOpenId = null;
  const navScrollLeft = appRoot.querySelector<HTMLElement>('.app-nav-track')?.scrollLeft ?? 0;
  const journalScrollTop = appRoot.querySelector<HTMLElement>('.journal-list')?.scrollTop ?? 0;
  const previouslyFocused = appRoot.querySelector<HTMLElement>(':focus');
  const previousFocusKey = previouslyFocused?.dataset.focusKey ?? null;
  const unreadJournal = countImportantUnread(selectNewsTicker(state, 50), journalSeenMinute);
  const activeSection = getSectionFromHash(window.location.hash);
  const onMap = activeSection === 'mapa' && !window.location.hash.startsWith('#/mapa/hospodarstvo');
  const hasOpenSheet = Boolean(journalOpen || settingsOpen || moreOpen || hudDetailsOpen || fieldMachinesOpenId
    || cropForecastFieldId || cycleSummaryOpen || (panelController.current !== null && panelController.current !== 'adviser'));
  if (!onMap) reportOpen = null;
  if (allowAutomaticOverlays || allowAutomaticWeeklyReports || stateV41.pendingReturnReport) {
    reportOpen ??= selectAutoReport(stateV41, onMap, hasOpenSheet);
  }
  const toastMarkup = toastQueue.map((toast) => renderToast({
    id: toast.id,
    kind: toast.kind,
    text: toast.text,
    actionLabel: toast.action?.label,
    actionAttr: toast.action?.attr,
    autoDismissMs: toast.autoDismissMs,
  })).join('');
  const loopFieldId = stateV40.fields.some((field) => field.fieldId === selectedFieldId)
    ? selectedFieldId ?? stateV40.fields[0]?.fieldId ?? 'FIELD-01'
    : stateV40.fields[0]?.fieldId ?? 'FIELD-01';
  const loopField = stateV40.fields.find((field) => field.fieldId === loopFieldId);
  if (!loopField) throw new Error('FIELD_NOT_FOUND');
  if (cropSelectionFieldId !== loopFieldId) {
    const crop = loopField.plannedCropId ?? loopField.cropId ?? loopField.previousCropId;
    selectedCropId = crop === 'C-08' ? 'C-08' : 'C-03';
    cropSelectionFieldId = loopFieldId;
  } else if (loopField.plannedCropId && !loopField.cropId) {
    selectedCropId = loopField.plannedCropId;
  }
  const cropChoiceConfirmed = Boolean(loopField.plannedCropId);
  const selectCrop = (cropId: FieldCropId): void => {
    if (loopField.cropId) {
      selectedCropId = cropId;
      render();
      return;
    }
    issue({
      commandKey: `crop-choice-${loopFieldId}-${stateV40.gameMinute}-${stateV40.processedCommandKeys.length}`,
      commandType: 'SELECT_CROP',
      payload: { fieldId: loopFieldId, cropId },
      issuedAtGameMinute: stateV40.gameMinute,
    });
  };
  const loopStateV40 = stateV40;
  const adviserTip = !reportOpen && activeSection === 'mapa' && !window.location.hash.startsWith('#/mapa/hospodarstvo')
    && !stateV41.riskEvents.some((risk) => risk.resolvedOptionId === null)
    && (panelController.current === null || panelController.current === 'adviser')
    ? selectAdviserTip(
      loopStateV40,
      selectLoopStep(loopStateV40, selectedCropId, loopFieldId, cropChoiceConfirmed).id,
      selectedCropId,
    )
    : null;
  panelController.close('adviser');

  const overlays = journalOpen ? renderJournalSheet(state) : '';
  const preservedMapPanel = activeSection === 'mapa'
    ? appRoot.querySelector<HTMLElement>('#mapa-panel') : null;
  const mapFocus = previouslyFocused && preservedMapPanel?.contains(previouslyFocused) ? previouslyFocused : null;
  const searchDropdown = preservedMapPanel?.querySelector<HTMLElement>('[data-region-search-dropdown]');
  const searchScrollTop = searchDropdown?.scrollTop ?? 0;
  appRoot.innerHTML = renderAppShell(state, overlays
    + (saveQuotaExceeded ? `<aside class="save-quota-banner" role="alert"><span>${escapeHtml(messageForCode('SAVE_QUOTA_EXCEEDED'))}</span><button type="button" class="ui-button ui-button--secondary" data-save-export>Зберегти у файл</button></aside>` : '')
    + (fieldMachinesOpenId ? fieldMachinesModule
      ? fieldMachinesModule.renderFieldMachinesDialog(state, fieldMachinesOpenId)
      : `<div class="field-machines-overlay"><button type="button" class="ui-button ui-button--secondary sheet-scrim" data-action="close-field-machines" aria-label="Закрити вікно техніки"></button>${renderSheet({
        id: 'field-machines', title: 'Техніка на полі', titleId: 'field-machines-title',
        state: 'full', size: 'narrow',
        content: `<div class="field-machines-content">${fieldMachinesLoadError ? 'Не вдалося завантажити дані техніки.' : 'Завантаження…'}</div>`,
        closable: true, modal: true, closeAction: 'close-field-machines', closeLabel: 'Закрити вікно',
      })}</div>`
      : '')
    + (settingsOpen ? renderSettingsSheet(
      undefined,
      getInstallState(),
      document.documentElement.dataset.layout === 'desktop' ? 'desktop' : 'phone',
      stateV40.adviser.enabled,
    ) : '')
    + (cropForecastFieldId
      ? cropForecastModule
        ? cropForecastModule.renderCropForecast(stateV40, cropForecastFieldId)
        : `<div class="crop-forecast-overlay"><button type="button" class="ui-button ui-button--secondary sheet-scrim" data-close-crop-forecast aria-label="Закрити прогноз культур"></button>${renderSheet({
          id: 'crop-forecast', title: 'Прогноз культур', titleId: 'crop-forecast-title',
          state: 'full', size: 'wide',
          content: cropForecastLoadError ? 'Не вдалося завантажити прогноз культур.' : 'Завантаження…',
          closable: true, modal: true, closeAction: 'close-crop-forecast',
        })}</div>`
      : '')
    + renderCycleSummaryOverlay(), selectedFieldId,
  { selectedCropId, notice, saveError }, hudDetailsOpen, {
    unreadJournal,
    toasts: toastMarkup,
    moreOpen,
    selectedCropId,
    hasAdviserTip: Boolean(adviserTip),
    mapStepExpanded,
    yardAttention: yardPinModule?.selectYardPin(stateV40),
    attentionOpen,
    layersOpen,
    decisionsEmpty,
    sitesHtml: stateV41.logistics && window.location.hash.startsWith('#/mapa/hospodarstvo/sklad') ? renderSites(selectSites(stateV41)!, sitesTab) : undefined,
    todos: selectTodo(stateV41, selectedFieldId),
    todoExpanded,
    stateV40,
    loopStateV40,
    cropChoiceConfirmed,
    farmSheetState,
    polyaSheetState,
    sectionSheetStates,
  });
  if (preservedMapPanel) {
    const placeholder = appRoot.querySelector<HTMLElement>('#mapa-panel');
    if (!placeholder) throw new Error('MAP_PANEL_PLACEHOLDER_MISSING');
    placeholder.replaceWith(preservedMapPanel);
    if (searchDropdown) searchDropdown.scrollTop = searchScrollTop;
    if (!focusAfterRenderKey && mapFocus && !reportOpen && !settingsOpen && !journalOpen && !moreOpen) {
      mapFocus.focus({ preventScroll: true });
    }
  }
  const renderedStep = appRoot.querySelector<HTMLElement>('[data-loop-step]');
  actionFeedback.restore();
  if (Date.now() < actionSuccessUntil) {
    renderedStep?.classList.add('is-action-success');
    window.setTimeout(() => renderedStep?.classList.remove('is-action-success'), 250);
  }
  const renderedStepId = renderedStep?.dataset.loopStep ?? null;
  if (renderedStep && renderedStepId && lastRenderedLoopStepId !== null
    && renderedStepId !== lastRenderedLoopStepId) {
    renderedStep.classList.add('is-step-changed');
    window.setTimeout(() => renderedStep.classList.remove('is-step-changed'), 300);
  }
  lastRenderedLoopStepId = renderedStepId;
  const profitCounter = appRoot.querySelector<HTMLElement>('[data-profit-counter]');
  const summaryKey = cycleSummaryOpen
    ? `${cycleSummaryOpen.fieldId}#${cycleSummaryOpen.cycleNo}`
    : null;
  if (profitCounter && summaryKey && lastAnimatedCycleSummaryKey !== summaryKey) {
    lastAnimatedCycleSummaryKey = summaryKey;
    const target = Number(profitCounter.dataset.profitCounter);
    if (Number.isFinite(target)) {
      const formatProfit = formatMoney;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        profitCounter.textContent = formatProfit(target);
      } else {
        const start = performance.now();
        profitCounter.textContent = formatProfit(0);
        const animate = (now: number): void => {
          if (!profitCounter.isConnected) return;
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            profitCounter.textContent = formatProfit(target);
            return;
          }
          const progress = Math.min(1, (now - start) / 800);
          profitCounter.textContent = formatProfit(target * progress);
          if (progress < 1) window.requestAnimationFrame(animate);
        };
        window.requestAnimationFrame(animate);
      }
    }
  }
  updateMap();
  mountSectionPanels({ root: appRoot, getState: () => state, getStateV41: () => stateV41,
    getFieldCatalog: () => fieldCatalogModule?.selectFieldCatalog(stateV40),
    getFieldCatalogError: () => fieldCatalogError,
    openField: (fieldId) => { selectedFieldId = fieldId; sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId); navigateToSection('polya'); },
    selectField: (fieldId) => { selectedFieldId = fieldId; sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId); },
    setWorkReturn: setWorkReturnChoice,
    issue, notice, rerender: render });
  mountFinancePanel(appRoot, stateV41);
  mountSaveTransfer({ root: appRoot, getState: () => stateV41,
    getBackup: () => readStoredSave(localStorage, BACKUP_KEY, LEGACY_BACKUP_KEYS),
    replace: replaceImportedState, rerender: render,
    reportError: (text) => { enqueueToast({ kind: 'error', text, autoDismissMs: 0 }); render(); } });
  mountFarmCalendar(appRoot, stateV41, (fieldId) => {
    selectedFieldId = fieldId;
    sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
    sessionStorage.setItem(FOCUS_PARCEL_KEY, fieldId);
    void Promise.all([
      import('./core/data/fieldCatalog/catalogSelection'),
      import('./ui/selectors/regionPlots'),
    ]).then(([catalogModule, plotsModule]) => {
      const field = stateV40.fields.find((item) => item.fieldId === fieldId);
      if (!field) throw new Error('FIELD_NOT_FOUND');
      const catalog = catalogModule.selectFieldCatalog(state);
      const parcelId = plotsModule.parcelIdForField(fieldId, catalog, state.catalog.startOblastId);
      if (!catalog.some((parcel) => parcel.id === parcelId)) throw new Error('MAP_FIELD_PARCEL_MISSING');
      navigateMapRoute({ level: 'PLOT', oblastId: field.oblastId, parcelId, tab: 'oglyad' });
    }).catch((error: unknown) => {
      console.error('Не вдалося показати поле з календаря:', error);
      enqueueToast({ kind: 'error', text: 'Не вдалося показати поле на мапі.', autoDismissMs: 0 });
      render();
    });
  });
  mountRiskPanel({ root: appRoot, getState: () => stateV41, issue, rerender: render, focusKey: previousFocusKey,
    visible: (allowAutomaticOverlays || allowAutomaticRisks) && !reportOpen && !journalOpen && !settingsOpen && !moreOpen && !hudDetailsOpen
      && !fieldMachinesOpenId && !cropForecastFieldId && !cycleSummaryOpen
      && (activeSection !== 'mapa' || (!window.location.hash.startsWith('#/mapa/hospodarstvo')
        && (panelController.current === null || panelController.current === 'adviser'))) });
  mountReports({ root: appRoot, getState: () => stateV41, kind: reportOpen, focusKey: previousFocusKey, onRetry: render,
    onShown: () => {
      const weekIndex = Math.floor(stateV41.gameMinute / (7 * 1440));
      if (reportOpen === 'weekly' && stateV41.weeklySummary.lastWeekIndex < weekIndex) {
        issue({ commandKey: `weekly-seen:${weekIndex}`, commandType: 'WEEKLY_SUMMARY_SEEN',
          payload: { weekIndex }, issuedAtGameMinute: stateV41.gameMinute }, false);
      }
    },
    onClose: () => {
      const period = stateV41.pendingReturnReport;
      if (reportOpen === 'return' && period && period.toMinute - period.fromMinute >= 7 * 1440) {
        const weekIndex = Math.floor(stateV41.gameMinute / (7 * 1440));
        issue({ commandKey: `return-week-seen:${period.toMinute}`, commandType: 'WEEKLY_SUMMARY_SEEN',
          payload: { weekIndex }, issuedAtGameMinute: stateV41.gameMinute }, false);
      }
      const wasReturn = reportOpen === 'return';
      reportOpen = null;
      if (wasReturn) issue({ commandKey: `return-seen:${period?.toMinute}`, commandType: 'RETURN_REPORT_SEEN',
        payload: {}, issuedAtGameMinute: stateV41.gameMinute });
      else render();
      appRoot.querySelector<HTMLElement>('[data-route="mapa"]')?.focus();
    },
  });
  appRoot.querySelectorAll<HTMLElement>('[data-adviser-risk]').forEach((button) => button.addEventListener('click', () => {
    window.location.hash = `#/mapa?risk=${encodeURIComponent(button.dataset.adviserRisk!)}`;
  }));
  if (reportOpen || fieldMachinesOpenId || cropForecastFieldId || cycleSummaryOpen || settingsOpen || journalOpen || moreOpen) {
    appRoot.querySelectorAll<HTMLElement>('.app-hud, .app-stage, .app-nav, .panel-host > .panel-sheet')
      .forEach((element) => { element.inert = true; });
  }
  const focusableElements = appRoot.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],select,input,[tabindex="0"]');
  focusableElements.forEach((element, index) => {
    if (element.closest('.desktop-more') && element.dataset.action) {
      element.dataset.focusKey = `nav-${element.dataset.action}`;
    }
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
  if (focusDeliveryAfterNavigation && window.location.hash === '#/mapa/hospodarstvo/rozvytok') {
    const delivery = appRoot.querySelector<HTMLElement>('[data-deliver]:not(:disabled)')
      ?? appRoot.querySelector<HTMLElement>('[data-delivery-card]');
    if (delivery) {
      delivery.focus();
      focusDeliveryAfterNavigation = false;
    }
  }
  const journalContent = appRoot.querySelector<HTMLElement>('.journal-list');
  if (journalContent) journalContent.scrollTop = journalScrollTop;
  const cashValue = appRoot.querySelector<HTMLElement>('[data-hud-money]');
  const cashDelta = appRoot.querySelector<HTMLElement>('[data-money-delta]');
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
    }, 1200);
    lastRenderedCash = newCash;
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

  appRoot.querySelectorAll<HTMLElement>('#hospodarstvo-sheet .segmented').forEach((track) => {
    const active = track.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
    if (!active || track.scrollWidth <= track.clientWidth) return;
    const trackBounds = track.getBoundingClientRect();
    const activeBounds = active.getBoundingClientRect();
    if (activeBounds.left < trackBounds.left) {
      track.scrollLeft += activeBounds.left - trackBounds.left;
    } else if (activeBounds.right > trackBounds.right) {
      track.scrollLeft += activeBounds.right - trackBounds.right + 2;
    }
  });

  appRoot.querySelectorAll<HTMLButtonElement>('[data-route]').forEach((button) => {
    button.addEventListener('click', () => {
      panelController.open(null);
      const section = APP_SECTIONS.find((item) => item.id === button.dataset.route);
      if (!section) return;
      if (window.location.hash === `#/${section.id}`) render();
      else if (section.id === 'mapa') window.location.hash = '#/mapa';
      else navigateToSection(section.id);
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-nav-href]').forEach((button) => {
    button.addEventListener('click', () => {
      const href = button.dataset.navHref;
      if (!href) throw new Error('NAV_HREF_MISSING');
      focusDeliveryAfterNavigation = button.dataset.navItem === 'lohistyka';
      panelController.open(null);
      if (window.location.hash === href) {
        panelController.open('farm');
        render();
      } else window.location.hash = href;
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-hud-attention]')?.addEventListener('click', () => {
    attentionOpen = !attentionOpen;
    layersOpen = false;
    render();
  });
  appRoot.querySelector<HTMLButtonElement>('[data-hud-layers]')?.addEventListener('click', () => {
    layersOpen = !layersOpen;
    attentionOpen = false;
    render();
  });
  appRoot.querySelector<HTMLButtonElement>('[data-decisions]')?.addEventListener('click', () => {
    const pending = stateV41.riskEvents.find((risk) => risk.resolvedOptionId === null);
    if (!pending) { decisionsEmpty = !decisionsEmpty; render(); return; }
    decisionsEmpty = false;
    window.location.hash = `#/mapa?risk=${encodeURIComponent(pending.eventId)}`;
    render();
  });
  appRoot.querySelector<HTMLButtonElement>('[data-nav-more]')?.addEventListener('click', () => {
    panelController.open('more');
    render();
    appRoot.querySelector<HTMLElement>('#more-sheet [data-nav-item]')?.focus({ preventScroll: true });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-sheet-close="more"]').forEach((button) => {
    button.addEventListener('click', () => {
      panelController.close('more');
      focusAfterRenderKey = 'nav-more';
      render();
    });
  });

  if (activeSection === 'polya') bindPolyaPanel({
    root: appRoot,
    state,
    stateV40,
    selectedCropId,
    selectedFieldId,
    onCropChange: selectCrop,
    onFieldSelect: (fieldId, focusKey) => {
      selectedFieldId = fieldId;
      sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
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
    onOpenCropForecast: openCropForecast,
    onOpenCycleSummary: openLatestCycleSummary,
    issue,
  });

  bindHospodarstvoPanel({
    root: appRoot.querySelector<HTMLElement>('.app-shell') ?? appRoot,
    state,
    stateV40,
    selectedFieldId,
    loopStep: selectLoopStep(loopStateV40, selectedCropId, loopFieldId, cropChoiceConfirmed),
    selectedCropId,
    issue,
    onConfirmCrop: () => selectCrop(selectedCropId),
    onCropChange: selectCrop,
    onOpenCropForecast: openCropForecast,
    onOpenCycleSummary: openLatestCycleSummary,
    onExpansionRented: (fieldId) => {
      selectedFieldId = fieldId;
      sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
      navigateToSection('polya');
    },
  });
  appRoot.querySelector<HTMLElement>('[data-sites]')?.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const tab = target?.closest<HTMLElement>('[data-sites-tab]')?.dataset.sitesTab;
    if (tab === 'mine' || tab === 'buy' || tab === 'build') {
      sitesTab = tab;
      focusAfterRenderKey = null;
      render();
      appRoot.querySelector<HTMLElement>(`[data-sites-tab="${tab}"]`)?.focus({ preventScroll: true });
      return;
    }
    const buy = target?.closest<HTMLButtonElement>('[data-site-buy]');
    if (buy && !buy.disabled) {
      if (issue({ commandKey: `buy-site-${buy.dataset.siteBuy}-${stateV41.gameMinute}`, commandType: 'BUY_SITE', payload: { siteId: buy.dataset.siteBuy! }, issuedAtGameMinute: stateV41.gameMinute })) sitesTab = 'mine';
      render();
      return;
    }
    const build = target?.closest<HTMLButtonElement>('[data-site-build]');
    if (build && !build.disabled) {
      if (issue({ commandKey: `build-site-${build.dataset.siteField}-${build.dataset.siteBuild}-${stateV41.gameMinute}`, commandType: 'BUILD_SITE', payload: { fieldId: build.dataset.siteField!, buildingTypeId: build.dataset.siteBuild! }, issuedAtGameMinute: stateV41.gameMinute })) sitesTab = 'mine';
      render();
    }
  });
  appRoot.querySelector<HTMLButtonElement>('[data-map-step-toggle]')?.addEventListener('click', () => {
    if (getSectionFromHash(window.location.hash) !== 'mapa' || window.location.hash.startsWith('#/mapa/hospodarstvo')) {
      mapStepExpanded = true;
      mapStepBeforeFarm = true;
      window.location.hash = '#/mapa';
    } else mapStepExpanded = !mapStepExpanded;
    render();
    appRoot.querySelector<HTMLButtonElement>('[data-map-step-toggle]')?.focus({ preventScroll: true });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-todo-expand]')?.addEventListener('click', () => {
    todoExpanded = !todoExpanded;
    render();
    const target = todoExpanded ? appRoot.querySelector<HTMLButtonElement>('#todo-more-list button:not(:disabled)')
      : appRoot.querySelector<HTMLButtonElement>('[data-todo-expand]');
    target?.focus({ preventScroll: true });
  });
  appRoot.querySelector<HTMLElement>('#todo-more-list')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault(); event.stopPropagation(); todoExpanded = false; render();
    appRoot.querySelector<HTMLButtonElement>('[data-todo-expand]')?.focus();
  });
  appRoot.querySelector<HTMLSelectElement>('[data-todo-crop]')?.addEventListener('change', (event) => {
    const select = event.currentTarget;
    if (!(select instanceof HTMLSelectElement)) return;
    const fieldId = select.dataset.todoField;
    const cropId = select.value;
    if (!fieldId || (cropId !== 'C-03' && cropId !== 'C-08')) throw new Error('INVALID_CROP_CHOICE');
    selectedFieldId = fieldId;
    sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
    issue({ commandKey: `todo-crop-${fieldId}-${stateV40.gameMinute}-${stateV40.processedCommandKeys.length}`,
      commandType: 'SELECT_CROP', payload: { fieldId, cropId }, issuedAtGameMinute: stateV40.gameMinute });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-goal-snooze]').forEach((button) => button.addEventListener('click', () => {
    const id = button.dataset.goalSnooze!;
    issue({ commandKey: `goal-snooze:${id}:${stateV41.gameMinute}:${stateV41.processedCommandKeys.length}`,
      commandType: 'ADVISER_TIP_SEEN', payload: { tipId: `goal-snooze:${id}:${stateV41.gameMinute / (7 * 1440)}` },
      issuedAtGameMinute: stateV41.gameMinute });
  }));
  appRoot.querySelectorAll<HTMLButtonElement>('[data-todo-action], [data-todo-target]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.todoAction ?? button.dataset.todoTarget;
      const item = selectTodo(stateV41, selectedFieldId).find((todo) => todo.id === id)
        ?? selectGoalTodo(stateV41).find((todo) => todo.id === id);
      if (!item) {
        enqueueToast({ kind: 'warning', text: 'Ця справа вже не актуальна. Чергу оновлено.', autoDismissMs: 4000 });
        render();
        return;
      }
      if ((button.dataset.todoTarget || item.primary.attr === 'data-goal-map') && item.mapTarget) {
        if (!mapModule) {
          enqueueToast({ kind: 'warning', text: 'Мапа ще завантажується. Спробуйте після завантаження.', autoDismissMs: 4000 });
          render();
          return;
        }
        const target = item.mapTarget;
        void mapModule.then(({ focusTodoTarget }) => focusTodoTarget(target)).catch((error: unknown) => {
          console.error('Не вдалося показати ціль справи:', error);
          enqueueToast({ kind: 'error', text: 'Не вдалося показати ціль на мапі.', autoDismissMs: 4000 });
          render();
        });
      } else if (item.kind === 'FIELD' && item.mapTarget?.fieldId) {
        const field = stateV40.fields.find((entry) => entry.fieldId === item.mapTarget?.fieldId);
        if (!field) throw new Error('FIELD_NOT_FOUND');
        const cropId = field.plannedCropId ?? field.cropId ?? 'C-03';
        const step = selectLoopStep(stateV40, cropId, field.fieldId, Boolean(field.plannedCropId));
        applyLoopAction(field.fieldId, step.primary, cropId);
      } else if (item.primary.commands?.length) {
        for (const command of item.primary.commands) if (!issue(command, false)) return;
        const rent = item.primary.commands.find((command) => command.commandType === 'RENT_PARCEL');
        if (rent?.commandType === 'RENT_PARCEL') {
          selectedFieldId = rent.payload.parcelId;
          sessionStorage.setItem(SELECTED_FIELD_KEY, selectedFieldId);
        }
        if (item.primary.route) window.location.hash = item.primary.route;
        render();
      } else if (item.primary.attr === 'data-action="open-journal"') {
        panelController.open('journal');
        render();
      } else if (item.primary.route) {
        window.location.hash = item.primary.route;
      }
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-crop-choice], [data-crop-comparison-choice]').forEach((button) => {
    if (button.closest('[data-map-screen="plot"]')) return;
    button.addEventListener('click', () => {
      const cropId = button.dataset.cropChoice ?? button.dataset.cropComparisonChoice;
      if (cropId !== 'C-03' && cropId !== 'C-08') return;
      cropForecastFieldId = null;
      const fieldId = button.dataset.forecastField;
      if (fieldId) {
        const stayOnPlot = parseMapRoute(window.location.hash).level === 'PLOT';
        if (!issue({ commandKey: `forecast-choice-${fieldId}-${cropId}-${stateV40.gameMinute}-${stateV40.processedCommandKeys.length}`,
          commandType: 'SELECT_CROP', payload: { fieldId, cropId }, issuedAtGameMinute: stateV40.gameMinute }, false)) return;
        selectedFieldId = fieldId;
        sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
        cycleSummaryOpen = null;
        if (!stayOnPlot) navigateToSection('polya');
        render();
      } else selectCrop(cropId);
    });
    appRoot.querySelectorAll<HTMLButtonElement>('[data-field-open-map]').forEach((button) => {
      button.addEventListener('click', () => {
        const field = stateV40.fields.find((item) => item.fieldId === button.dataset.fieldOpenMap);
        if (!field) throw new Error('FIELD_NOT_FOUND');
        void Promise.all([
          import('./core/data/fieldCatalog/catalogSelection'),
          import('./ui/selectors/regionPlots'),
        ]).then(([catalogModule, plotsModule]) => {
          const catalog = catalogModule.selectFieldCatalog(state);
          const parcelId = plotsModule.parcelIdForField(field.fieldId, catalog, state.catalog.startOblastId);
          navigateMapRoute({ level: 'PLOT', oblastId: field.oblastId, parcelId, tab: 'oglyad' });
        }).catch((error: unknown) => {
          console.error('Не вдалося відкрити поле на мапі:', error);
          enqueueToast({ kind: 'error', text: 'Не вдалося відкрити поле на мапі.', autoDismissMs: 0 });
          render();
        });
      });
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-close-crop-forecast], [data-sheet-close="crop-forecast"]').forEach((button) => {
    button.addEventListener('click', () => {
      cropForecastFieldId = null;
      render();
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-action="close-cycle-summary"]').forEach((button) => {
    button.addEventListener('click', () => {
      cycleSummaryOpen = null;
      render();
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-expansion-map]').forEach((button) => {
    button.addEventListener('click', () => {
      const parcelId = button.dataset.expansionMap;
      if (!parcelId) return;
      sessionStorage.setItem(FOCUS_PARCEL_KEY, parcelId);
      cycleSummaryOpen = null;
      navigateToSection('mapa');
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-expansion]').forEach((button) => {
    button.addEventListener('click', () => {
      const option = selectNextExpansion(stateV40).find((item) => item.id === button.dataset.expansion);
      if (!option) return;
      if (option.action === 'RENT_PARCEL' && option.parcelId) {
        if (!issue({
          commandKey: `cycle-expansion-rent-${option.parcelId}-${stateV40.gameMinute}`,
          commandType: 'RENT_PARCEL',
          payload: { parcelId: option.parcelId },
          issuedAtGameMinute: stateV40.gameMinute,
        }, false)) return;
        if (option.cropId && !issue({ commandKey: `cycle-expansion-plan-${option.parcelId}-${stateV40.gameMinute}`,
          commandType: 'SELECT_CROP', payload: { fieldId: option.parcelId, cropId: option.cropId },
          issuedAtGameMinute: stateV40.gameMinute }, false)) return;
        selectedFieldId = option.parcelId;
        sessionStorage.setItem(SELECTED_FIELD_KEY, option.parcelId);
        cycleSummaryOpen = null;
        navigateToSection('polya');
      } else if (option.action === 'RENT_FIELD') {
        const fieldId = stateV40.fields[0]?.fieldId;
        if (!fieldId || !issue({
          commandKey: `cycle-expansion-renew-${fieldId}-${stateV40.gameMinute}`,
          commandType: 'RENT_FIELD',
          payload: { fieldId },
          issuedAtGameMinute: stateV40.gameMinute,
        }, false)) return;
        selectedFieldId = fieldId;
        sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
        cycleSummaryOpen = null;
        navigateToSection('polya');
      } else {
        cycleSummaryOpen = null;
        navigateToSection(option.id === 'OWN_EQUIPMENT' ? 'tekhnika' : 'polya');
      }
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-adviser-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const commandKey = `adviser-action-${state.gameMinute}-${state.processedCommandKeys.length}`;
      const issuedAtGameMinute = state.gameMinute;
      const fieldId = 'FIELD-01';
      switch (button.dataset.adviserAction) {
        case 'RENT':
          issue({ commandKey, commandType: 'RENT_FIELD', payload: { fieldId }, issuedAtGameMinute });
          break;
        case 'SOIL':
          issue({ commandKey, commandType: 'ANALYZE_SOIL', payload: { fieldId }, issuedAtGameMinute });
          break;
        case 'TILL':
          issue({ commandKey, commandType: 'TILL_FIELD', payload: { fieldId, executor: 'CONTRACTOR' }, issuedAtGameMinute });
          break;
        case 'SPRAY':
          issue({ commandKey, commandType: 'SPRAY_FIELD', payload: { fieldId, executor: 'CONTRACTOR' }, issuedAtGameMinute });
          break;
        case 'HARVEST':
          issue({ commandKey, commandType: 'HARVEST_FIELD', payload: { fieldId, executor: 'CONTRACTOR' }, issuedAtGameMinute });
          break;
      }
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-adviser-seen]').forEach((button) => {
    button.addEventListener('click', () => {
      const tipId = button.dataset.adviserSeen;
      if (!tipId) return;
      issue({
        commandKey: `adviser-seen-${state.gameMinute}-${state.processedCommandKeys.length}-${tipId}`,
        commandType: 'ADVISER_TIP_SEEN',
        payload: { tipId },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-adviser-off]').forEach((button) => {
    button.addEventListener('click', () => {
      issue({
        commandKey: `adviser-off-${state.gameMinute}-${state.processedCommandKeys.length}`,
        commandType: 'ADVISER_SET',
        payload: { enabled: false },
        issuedAtGameMinute: state.gameMinute,
      });
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-adviser-setting]')?.addEventListener('click', (event) => {
    const input = event.currentTarget as HTMLButtonElement;
    const enabled = input.getAttribute('aria-checked') !== 'true';
    issue({
      commandKey: `adviser-setting-${state.gameMinute}-${state.processedCommandKeys.length}-${enabled}`,
      commandType: 'ADVISER_SET',
      payload: { enabled },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-adviser-reset]')?.addEventListener('click', () => {
    issue({
      commandKey: `adviser-reset-${state.gameMinute}-${state.processedCommandKeys.length}`,
      commandType: 'ADVISER_SET',
      payload: { enabled: true, resetSeen: true },
      issuedAtGameMinute: state.gameMinute,
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-sheet-toggle]').forEach((button) => {
    const sheetId = button.closest<HTMLElement>('[data-sheet]')?.dataset.sheet;
    if (sheetId !== 'hospodarstvo' && sheetId !== 'polya'
      && sheetId !== 'zemlia' && sheetId !== 'tekhnika' && sheetId !== 'pratsivnyky' && sheetId !== 'bazar') return;
    button.addEventListener('click', () => {
      if (sheetId === 'polya') {
        polyaSheetState = polyaSheetState === 'peek' ? 'half' : polyaSheetState === 'half' ? 'full' : 'half';
      } else if (sheetId === 'zemlia' || sheetId === 'tekhnika' || sheetId === 'pratsivnyky' || sheetId === 'bazar') {
        const current = sectionSheetStates[sheetId] ?? 'full';
        sectionSheetStates[sheetId] = current === 'full' ? 'half' : current === 'half' ? 'peek' : 'half';
      } else {
        farmSheetState = farmSheetState === 'half' ? 'full' : 'half';
      }
      render();
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-sheet-close="hospodarstvo"]')?.addEventListener('click', () => {
    closeFarm();
  });

    appRoot.querySelector<HTMLButtonElement>('[data-action="toggle-hud"]')?.addEventListener('click', () => {
      hudDetailsOpen = !hudDetailsOpen;
      focusAfterRenderKey = 'hud-weather';
      render();
    });
    appRoot.querySelectorAll<HTMLButtonElement>('[data-action="toggle-fullscreen"]').forEach((fullscreenButton) => {
      fullscreenButton.addEventListener('click', () => {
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
    });
    appRoot.querySelectorAll<HTMLButtonElement>('[data-action="open-settings"]').forEach((settingsButton) => {
      settingsButton.addEventListener('click', () => {
      settingsReturnFocusKey = settingsButton.closest('[data-more-sheet]') ? 'nav-more' : settingsButton.dataset.focusKey ?? 'settings-open';
      panelController.open('settings');
      focusAfterRenderKey = 'settings-close';
      render();
      });
    });
    appRoot.querySelectorAll<HTMLButtonElement>('[data-action="close-settings"]').forEach((closeButton) => {
      closeButton.addEventListener('click', () => {
      panelController.close('settings');
      focusAfterRenderKey = settingsReturnFocusKey;
      render();
      });
    });
    appRoot.querySelector<HTMLButtonElement>('[data-sfx-toggle]')?.addEventListener('click', (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      const enabled = button.getAttribute('aria-checked') !== 'true';
      button.disabled = true;
      void import('./ui/sound/sfx').then(({ setSoundEnabled, playCue }) => {
        setSoundEnabled(enabled);
        if (enabled) playCue('success');
        render();
      }).catch((error: unknown) => {
        console.error('Не вдалося змінити звукові ефекти:', error);
        enqueueToast({ kind: 'error', text: 'Не вдалося змінити звукові ефекти.', autoDismissMs: 4000 });
        render();
      });
    });
  appRoot.querySelector<HTMLButtonElement>('[data-install-button]')?.addEventListener('click', () => {
    void promptInstall().catch((error: unknown) => {
      console.warn('Не вдалося встановити застосунок:', error);
    }).finally(() => { if (settingsOpen) render(); });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-action="open-journal"]').forEach((button) => {
    button.addEventListener('click', () => {
      journalReturnFocusKey = button.closest('[data-more-sheet]') ? 'nav-more' : button.dataset.focusKey ?? 'journal-open';
      markJournalSeen();
      panelController.open('journal');
      focusAfterRenderKey = 'journal-close';
      render();
    });
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-action="close-journal"]').forEach((button) => {
    button.addEventListener('click', () => {
      panelController.close('journal');
      focusAfterRenderKey = journalReturnFocusKey;
      render();
    });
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
  navTrack?.addEventListener('keydown', (event) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    const buttons = [...navTrack.querySelectorAll<HTMLButtonElement>('[data-map-step-toggle], [data-decisions], [data-nav-item], [data-nav-more]')]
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
    appRoot.querySelector<HTMLButtonElement>('[data-new-game]')?.addEventListener('click', () => {
      if (!window.confirm('Почати нову гру? Поточне збереження буде замінено після вибору області.')) return;
      settingsOpen = false; reportOpen = null; saveDisabled = false; saveError = ''; saveQuotaExceeded = false;
      saveGeneration++; startChoicePending = true; panelController.open(null); render();
    });
  });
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
  if (event.defaultPrevented) return;
  if (event.key === 'Escape') {
    if (attentionOpen || layersOpen || decisionsEmpty) {
      const focus = attentionOpen ? '[data-hud-attention]' : layersOpen ? '[data-hud-layers]' : '[data-decisions]';
      attentionOpen = false; layersOpen = false; decisionsEmpty = false;
      render();
      getRoot().querySelector<HTMLElement>(focus)?.focus();
      return;
    }
    if (moreOpen) {
      panelController.close('more');
      focusAfterRenderKey = 'nav-more';
      render();
      return;
    }
    if (hudDetailsOpen) {
      hudDetailsOpen = false;
      focusAfterRenderKey = 'hud-weather';
      render();
      return;
    }
    if (settingsOpen) {
      panelController.close('settings');
      focusAfterRenderKey = settingsReturnFocusKey;
      render();
      return;
    }
    if (journalOpen) {
      panelController.close('journal');
      focusAfterRenderKey = journalReturnFocusKey;
      render();
      return;
    }
    if (cropForecastFieldId || cycleSummaryOpen) {
      cropForecastFieldId = null;
      cycleSummaryOpen = null;
      render();
      return;
    }
    const mapSearch = getRoot().querySelector<HTMLInputElement>('.region-search[aria-expanded="true"]');
    if (mapSearch) {
      event.preventDefault();
      mapSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      return;
    }
    const closeRegionDetails = getRoot().querySelector<HTMLButtonElement>('[data-region-details] [data-sheet-close="region-details"]');
    if (closeRegionDetails) {
      event.preventDefault();
      closeRegionDetails.click();
      return;
    }
    const cancelParcel = getRoot().querySelector<HTMLButtonElement>('[data-plot-confirm] [data-parcel-cancel]');
    if (cancelParcel) {
      event.preventDefault();
      cancelParcel.click();
      return;
    }
    if (window.location.hash === '#/mapa/hospodarstvo' || window.location.hash.startsWith('#/mapa/hospodarstvo/')) {
      closeFarm();
      return;
    }
    if (panelController.current === 'region' || panelController.current === 'field') {
      panelController.open(null);
      render();
      return;
    }
    if (getSectionFromHash(window.location.hash) === 'mapa' && parseMapRoute(window.location.hash).level !== 'COUNTRY') {
      event.preventDefault();
      backMapLevel();
      return;
    }
  }

  if ((event.key === 'h' || event.key === 'H') && !event.ctrlKey && !event.metaKey && !event.altKey
    && getSectionFromHash(window.location.hash) === 'mapa'
    && !window.location.hash.startsWith('#/mapa/hospodarstvo')
    && !(event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea, select')))
    && !moreOpen && !settingsOpen && !journalOpen && !cropForecastFieldId && !cycleSummaryOpen
    && !getRoot().querySelector('[role="dialog"]')) {
    event.preventDefault();
    window.location.hash = '#/mapa/hospodarstvo';
    return;
  }

  if (event.key !== 'Tab' || (!settingsOpen && !journalOpen && !moreOpen)) return;
  const dialog = getRoot().querySelector<HTMLElement>(
    moreOpen ? '#more-sheet' : settingsOpen ? '#settings-sheet' : '#journal-sheet',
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

async function catchUpOffline(now: number): Promise<boolean> {
  const fromMinute = stateV41.gameMinute;
  const previousRisks = new Set(stateV41.riskEvents.map((risk) => risk.eventId));
  offlineProgress = { completed: 0, total: 0, error: null };
  render();
  try {
    const offline = await advanceOfflineTimeV41Batched(stateV41, now, (completed, total) => {
      offlineProgress = { completed, total, error: null };
      render();
    });
    if (offline.error) throw new Error(offline.error);
    stateV41 = offline.state;
    if (stateV41.riskEvents.some((risk) => risk.resolvedOptionId === null && !previousRisks.has(risk.eventId))) {
      allowAutomaticRisks = true;
    }
    if (offline.minutes >= 1440) stateV41.pendingReturnReport = {
      fromMinute: stateV41.pendingReturnReport?.fromMinute ?? fromMinute, toMinute: stateV41.gameMinute,
    };
    stateV40 = projectV41ForExecution(stateV41);
    state = projectV41ToV39(stateV41);
    if (!saveDisabled) await persist();
    offlineProgress = null;
    render();
    return true;
  } catch (error) {
    console.error('Не вдалося повернутися до гри після офлайн-розрахунку:', error);
    offlineProgress = { completed: 0, total: 0, error: 'Не вдалося повернутися до гри. Перезавантажте сторінку та спробуйте ще раз.' };
    render();
    return false;
  }
}

async function startGame(): Promise<void> {
  allowAutomaticOverlays = false;
  allowAutomaticWeeklyReports = false;
  allowAutomaticRisks = false;
  cropSelectionFieldId = null;
  normalizeInitialRoute();
  farmSheetState = 'half';
  if (await catchUpOffline(Date.now())) startGameTimer();
}

const savePresence = await loadGame();
startChoicePending = shouldShowStartScreen({ ...savePresence, saveDisabled });
for (const event of ['pointerdown', 'keydown'] as const) {
  window.addEventListener(event, () => { if (!startChoicePending) allowAutomaticOverlays = true; });
}
window.addEventListener('resize', scheduleLayoutUpdate);
window.addEventListener('orientationchange', scheduleLayoutUpdate);
const isStandalone = window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;
if (isStandalone) void lockLandscape();
window.addEventListener('hashchange', (event) => {
  const previousHash = event.oldURL ? new URL(event.oldURL).hash : '';
  const nextHash = window.location.hash;
  attentionOpen = false;
  layersOpen = false;
  decisionsEmpty = false;
  const previousMap = parseMapRoute(previousHash);
  const nextMap = parseMapRoute(nextHash);
  if (previousMap.level === 'PLOT' && nextMap.level === 'REGION' && previousMap.oblastId === nextMap.oblastId) {
    mapReturnFocus = { level: 'REGION', id: previousMap.parcelId };
  } else if (previousMap.level === 'REGION' && nextHash === '#/mapa') {
    mapReturnFocus = { level: 'COUNTRY', id: previousMap.oblastId };
  } else {
    mapReturnFocus = null;
  }
  hudDetailsOpen = false;
  normalizeInitialRoute();
  if (window.location.hash.startsWith('#/mapa/hospodarstvo')) {
    if ((previousHash === '#/mapa' || previousHash.startsWith('#/mapa/oblast/'))
      && !previousHash.startsWith('#/mapa/hospodarstvo')) {
      farmReturnHash = previousHash;
      mapStepBeforeFarm = mapStepExpanded;
      mapStepExpanded = false;
    }
    if (!previousHash.startsWith('#/mapa/hospodarstvo')) farmSheetState = 'half';
    panelController.open('farm');
  } else {
    if (previousHash.startsWith('#/mapa/hospodarstvo') && getSectionFromHash(window.location.hash) === 'mapa') {
      mapStepExpanded = mapStepBeforeFarm;
    }
    if (panelController.current === 'farm' || panelController.current === 'more'
      || getSectionFromHash(window.location.hash) !== 'mapa') panelController.open(null);
  }
  render();
});
window.addEventListener('sadyba-install-change', () => { if (settingsOpen) render(); });
if (window.location.hash.startsWith('#/mapa/hospodarstvo')) panelController.open('farm');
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
      fieldCatalogError = 'Не вдалося завантажити каталог ділянок. Оновіть сторінку.';
      if (getSectionFromHash(window.location.hash) === 'zemlia') render();
      return;
    }
  }
  try {
    const loadedCatalogModule = fieldCatalogModule;
    if (!loadedCatalogModule) throw new Error('FIELD_CATALOG_MODULE_MISSING');
    loadedCatalogModule.selectFieldCatalog(state);
    if (!startChoicePending) {
      // Точки моїх полів відомі лише після каталогу: зберігаємо їх одразу, щоб експорт і повторне завантаження давали той самий сейв.
      const fieldPointsBefore = JSON.stringify(stateV41.logistics?.fieldPoints ?? {});
      syncLogistics();
      if (JSON.stringify(stateV41.logistics?.fieldPoints ?? {}) !== fieldPointsBefore) void persist();
    }
    if (getSectionFromHash(window.location.hash) === 'zemlia') render();
  } catch (error) {
    console.error('Не вдалося відтворити каталог полів:', error);
    fieldCatalogModule = null;
    fieldCatalogError = 'Не вдалося відтворити каталог ділянок.';
    saveError = 'Не вдалося відтворити каталог полів; збереження вимкнено.';
    saveDisabled = true;
    render();
  }
})();
void import('./ui/selectors/yardPin').then((module) => {
  yardPinModule = module;
  render();
}).catch((error: unknown) => {
  console.error('Не вдалося завантажити увагу господарства:', error);
});
function startGameTimer(): void {
  window.setInterval(() => {
    if (saveDisabled || startChoicePending) return;
    const previousDate = state.calendarDate;
    const previousField = stateV40.fields[0];
    const previousStage = previousField?.stage;
    const previousTask = stateV40.activeTasks.find((task) =>
      'targetFieldId' in task && task.targetFieldId === previousField?.fieldId);
    const previousTaskId = previousTask?.taskId;
    const previousRemaining = previousTask?.remainingMinutes;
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
      clock.textContent = `${gameClock} · час іде природно`;
    }
    if (hudDateTime) hudDateTime.textContent = formatHudDate(state.calendarDate, state.gameMinute % 1440);
    if (state.calendarDate !== previousDate) {
      hudDateTime?.classList.add('is-new-day');
      window.setTimeout(() => hudDateTime?.classList.remove('is-new-day'), 400);
      if (Date.now() - lastDayCueAt >= 60_000) {
        lastDayCueAt = Date.now();
        void import('./ui/sound/sfx').then(({ playCue }) => playCue('day')).catch(() => undefined);
      }
    }
    const field = stateV40.fields[0];
    const task = stateV40.activeTasks.find((candidate) =>
      'targetFieldId' in candidate && candidate.targetFieldId === field?.fieldId);
    if (state.calendarDate !== previousDate || field?.stage !== previousStage
      || task?.taskId !== previousTaskId || task?.remainingMinutes !== previousRemaining) render();
  }, 1_000);
}
