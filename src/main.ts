import { executeCommand } from './core/engine';
import { createInitialStateV40 } from './core/initialStateV40';
import { readStoredSave, writeSaveAtomically, deserializeSaveV40, serializeSaveV40 } from './core/save';
import { mergeV39IntoV40, projectV40ToV39 } from './core/saveV40Migration';
import type { Command, CommandV40, WorldState, WorldStateV40 } from './core/types';
import type { SceneLayer } from './scene/SceneLayer';
import type { SceneViewInsets } from './scene/viewOffset';
import { selectSceneActivity, selectSceneModel } from './scene/sceneModel';
import { renderAppShell } from './ui/AppShell';
import type { FieldCropId } from './ui/fieldConstants';
import { formatCompactMoney, formatGameDate, formatHudDate, formatMoney } from './ui/format';
import { advanceElapsedTime, advanceOfflineTime } from './ui/gameClock';
import {
  advanceNonHomeFields, executeV40FieldOperation, executeV40Sale, executeV40SetupCommand,
} from './core/engineV40';
import { icon } from './ui/icons';
import { renderSheet } from './ui/components/Sheet';
import { messageForCode } from './ui/messageForCode';
import { APP_SECTIONS, getSadybaTab, getSectionFromHash, navigateToSection, normalizeInitialRoute, resolveLegacyRoute } from './ui/router';
import { selectNewsTicker } from './ui/selectors/newsTicker';
import { shouldShowStartScreen } from './ui/selectors/startOblasts';
import { renderStartOblastScreen } from './ui/panels/start/StartOblastScreen';
import { bindStartOblastScreen } from './ui/panels/start/bindStartOblastScreen';
import { bindPolyaPanel } from './ui/panels/polya/bindPolyaPanel';
import { bindSadybaPanel } from './ui/panels/sadyba/bindSadybaPanel';
import { renderSettingsSheet } from './ui/panels/settings/SettingsDialog';
import { mountSectionPanels } from './ui/panels/lazySections';
import { selectLayoutMode, shouldPromptRotate } from './ui/selectors/layout';
import { renderToast } from './ui/components/Toast';
import { renderAdviserBubble } from './ui/components/AdviserBubble';
import { escapeHtml } from './ui/html';
import { countUnread, nextToasts, type ToastEntry, type ToastKind } from './ui/toasts';
import { lockLandscape } from './ui/orientationLock';
import { initSoundGestures } from './ui/sound/sfx';
import { getInstallState, initInstallPrompt, promptInstall } from './pwa/installPrompt';
import { registerServiceWorker } from './pwa/register';
import { selectLoopStep } from './ui/selectors/loopStep';
import { selectAdviserTip } from './ui/selectors/adviser';
import { selectCycleReport } from './ui/selectors/cycleReport';
import { selectNextExpansion } from './ui/selectors/nextExpansion';
import './style.css';
import './ui/theme.css';
import './ui/layout.css';
import './ui/panels/polya/polya.css';
import './ui/panels/sadyba/sadyba.css';
import './ui/panels/settings/settings.css';

const SAVE_KEY = 'sadyba.save.v40';
const BACKUP_KEY = 'sadyba.save.v40.backup';
const LEGACY_SAVE_KEYS = ['sadyba.save.v39', 'sadyba.save.v38', 'sadyba.save.v37', 'sadyba.save.v36', 'sadyba.save.v35', 'sadyba.save.v34', 'sadyba.save.v33', 'sadyba.save.v32', 'sadyba.save.v31', 'sadyba.save.v30', 'sadyba.save.v29', 'sadyba.save.v28', 'sadyba.save.v27'];
const LEGACY_BACKUP_KEYS = LEGACY_SAVE_KEYS.map((key) => `${key}.backup`);
const SELECTED_FIELD_KEY = 'sadyba.ui.selectedFieldId';
const FOCUS_PARCEL_KEY = 'sadyba.ui.focusParcelId';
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
let state: WorldState = projectV40ToV39(stateV40);
let notice = '';
let offlineSummary = '';
let saveError = '';
let saveDisabled = false;
let startChoicePending = false;
let selectedCropId: FieldCropId = 'C-03';
let cropChoiceConfirmed = false;
let soilAnalysisSkipped = false;
let sadybaSheetState: 'peek' | 'half' | 'full' = getSectionFromHash(window.location.hash) === 'dvir'
  && getSadybaTab(window.location.hash) !== 'oglyad' ? 'half' : 'peek';
let polyaSheetState: 'peek' | 'half' | 'full' = 'half';
let sectionSheetStates: Partial<Record<'tekhnika' | 'pratsivnyky' | 'bazar', 'peek' | 'half' | 'full'>> = {};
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
let toastQueue: ToastEntry[] = [];
let toastTimer: number | null = null;
let toastSequence = 0;
let eventPillTimer: number | null = null;
let eventPillSignature = '';
let eventPillText = '';
let lastToastSaveError = '';
let journalReturnFocusKey = 'journal-open';
let settingsReturnFocusKey = 'settings-open';
let lastRenderedCash = state.balance.UAH;
let lastAnimatedCycleSummaryKey: string | null = null;
let lastRenderedLoopStepId: string | null = null;
let lastVisibleAdviserTipId: string | null = null;
let lastDayCueAt = Number.NEGATIVE_INFINITY;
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
  if (cycleSummaryModule) return cycleSummaryModule.renderCycleSummary(report, selectNextExpansion(stateV40));
  return `<div class="cycle-summary-overlay">
    <button class="sheet-scrim" data-action="close-cycle-summary" aria-label="Закрити підсумок"></button>
    ${renderSheet({
      id: 'cycle-summary', title: 'Підсумок циклу', titleId: 'cycle-summary-title',
      state: 'full', size: 'wide', content: cycleSummaryLoadError ? 'Не вдалося завантажити підсумок.' : 'Завантаження…',
      closable: true, modal: true, closeAction: 'close-cycle-summary',
    })}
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

function renderJournalSheet(currentState: WorldState): string {
  const events = selectNewsTicker(currentState, 50);
  const days = new Map<string, { title: string; events: typeof events }>();
  for (const event of events) {
    const key = event.date || 'undated';
    const day = days.get(key) ?? {
      title: event.date ? formatGameDate(event.date) : 'Інші події',
      events: [],
    };
    day.events.push(event);
    days.set(key, day);
  }
  const content = [...days.values()].map((day) => `
    <section class="journal-day">
      <h3>${escapeHtml(day.title)}</h3>
      ${day.events.map((event) => `<article class="journal-entry">
        ${event.time ? `<time datetime="${event.date}T${event.time}:00Z">${event.time}</time>` : ''}
        <p>${escapeHtml(event.text)}</p>
      </article>`).join('')}
    </section>
  `).join('') || '<p class="empty-state">Подій поки немає.</p>';
  return `<div class="journal-sheet-overlay">
    <button type="button" class="sheet-scrim" data-action="close-journal" aria-label="Закрити журнал подій"></button>
    ${renderSheet({
      id: 'journal',
      title: 'Журнал подій',
      titleId: 'journal-title',
      state: 'full',
      size: 'narrow',
      modal: true,
      closable: true,
      closeAction: 'close-journal',
      closeLabel: 'Закрити журнал',
      content: `<div class="journal-list">${content}</div>`,
    })}
  </div>`;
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
    render();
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
        getStateV40: () => stateV40,
        focusParcelId: sessionStorage.getItem(FOCUS_PARCEL_KEY),
        openField: (fieldId) => {
          selectedFieldId = fieldId;
          sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
          navigateToSection('polya');
        },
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
  const section = getSectionFromHash(window.location.hash);
  const isYard = section === 'dvir';
  const isVisible = isYard || section === 'tekhnika' || section === 'pratsivnyky' || section === 'bazar';
  const layerElement = document.querySelector<HTMLElement>('#scene-layer');
  if (!layerElement) throw new Error('SCENE_LAYER_MISSING');
  layerElement.hidden = !isVisible;
  layerElement.classList.toggle('scene-dimmed', isVisible && !isYard);
  const quality = selectLayoutMode(window.innerWidth, window.innerHeight) === 'desktop' ? 'desktop' : 'mobile';
  const insets = isYard ? getSceneViewInsets(layerElement) : null;
  if (sceneLayer) {
    sceneLayer.update(selectSceneModel(stateV40));
    sceneLayer.setQuality(quality);
    if (insets) sceneLayer.setViewInsets(insets);
    if (isYard && sadybaSheetState !== 'full') sceneLayer.resume();
    else sceneLayer.pause();
    return;
  }
  if (!isVisible || sceneLoading || sceneFailed) return;
  const canvas = document.querySelector<HTMLCanvasElement>('#scene-canvas');
  const unavailable = document.querySelector<HTMLElement>('#scene-unavailable');
  if (!canvas || !unavailable) throw new Error('SCENE_ELEMENTS_MISSING');
  sceneLoading = import('./scene/SceneLayer').then(({ SceneLayer: Layer }) => {
    const layer = new Layer();
    layer.setQuality(quality);
    if (insets) layer.setViewInsets(insets);
    layer.update(selectSceneModel(stateV40));
    if (!layer.mountOnce(canvas)) {
      layer.dispose();
      sceneFailed = true;
      unavailable.hidden = false;
      return;
    }
    sceneLayer = layer;
    layerElement.classList.add('scene-ready');
    updateScene();
  }).catch((error: unknown) => {
    sceneFailed = true;
    unavailable.hidden = false;
    console.error('Не вдалося завантажити 3D-сцену:', error);
  }).finally(() => { sceneLoading = null; });
}

function getSceneViewInsets(layerElement: HTMLElement): SceneViewInsets {
  const sceneRect = layerElement.getBoundingClientRect();
  const insets: SceneViewInsets = { top: 0, bottom: 0, left: 0, right: 0 };
  const appRoot = getRoot();
  const hud = appRoot.querySelector<HTMLElement>('.app-hud');
  if (hud) insets.top = Math.max(0, hud.getBoundingClientRect().bottom - sceneRect.top);
  const hudDetails = appRoot.querySelector<HTMLElement>('#hud-details:not([hidden])');
  if (hudDetails) insets.top = Math.max(insets.top, hudDetails.getBoundingClientRect().bottom - sceneRect.top);
  const navigation = appRoot.querySelector<HTMLElement>('.app-nav');
  if (navigation) insets.left = Math.max(0, navigation.getBoundingClientRect().right - sceneRect.left);
  const sheet = appRoot.querySelector<HTMLElement>('#sadyba-sheet');
  if (sheet) {
    const rect = sheet.getBoundingClientRect();
    if (sheet.dataset.sheetState === 'peek') {
      insets.bottom = Math.max(0, sceneRect.bottom - rect.top);
    } else {
      insets.right = Math.max(0, sceneRect.right - rect.left);
    }
  }
  return insets;
}

async function loadGame(): Promise<{ hasSave: boolean; hasBackup: boolean }> {
  const saved = readStoredSave(localStorage, SAVE_KEY, LEGACY_SAVE_KEYS);
  const backup = readStoredSave(localStorage, BACKUP_KEY, LEGACY_BACKUP_KEYS);
  const presence = { hasSave: saved !== null, hasBackup: backup !== null };
  if (saved === null && backup === null) return presence;
  try {
    if (saved === null) throw new Error('SAVE_MISSING');
    stateV40 = await deserializeSaveV40(saved);
    state = projectV40ToV39(stateV40);
  } catch {
    if (backup === null) {
      saveError = 'Основне збереження пошкоджене; резервної копії немає.';
      saveDisabled = true;
      return presence;
    }
    try {
      stateV40 = await deserializeSaveV40(backup);
      state = projectV40ToV39(stateV40);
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
  const snapshot = structuredClone(stateV40);
  saveQueue = saveQueue.then(async () => {
    if (saveDisabled) return;
    try {
      const serialized = await serializeSaveV40(snapshot);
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
  const previousMinute = state.gameMinute;
  const previousV40 = stateV40;
  const projectedTaskId = projectV40ToV39(previousV40).activeTask?.taskId;
  let result = advanceElapsedTime(state, now);
  if (!result.error) {
    const protectedFields = previousV40.fields.slice(1).filter((field) =>
      field.tenure === 'LEASED' && field.leaseUntilMinute !== null
      && field.leaseUntilMinute <= result.state.gameMinute
      && (field.cropId !== null || previousV40.activeTasks.some((task) =>
        task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId)));
    if (protectedFields.length) {
      const protectedState = structuredClone(state);
      for (const field of protectedFields) {
        const parcel = protectedState.catalog.parcels[field.fieldId];
        if (parcel?.mode === 'rented') parcel.since = result.state.gameMinute;
      }
      result = advanceElapsedTime(protectedState, now);
    }
  }
  if (result.error) {
    notice = `Не вдалося просунути час: ${messageForCode(result.error)}`;
    enqueueToast({ kind: 'error', text: notice, autoDismissMs: 0 });
    return false;
  }
  state = result.state;
  stateV40 = mergeV39IntoV40(stateV40, state);
  stateV40 = advanceNonHomeFields(
    stateV40, previousMinute, state.gameMinute,
    new Set(projectedTaskId ? [projectedTaskId] : []),
    previousV40,
  );
  state = projectV40ToV39(stateV40);
  return true;
}

function executeAppCommand(command: Command | CommandV40) {
  if (command.commandType === 'BUY_INPUT' || command.commandType === 'ADVISER_SET'
    || command.commandType === 'ADVISER_TIP_SEEN') {
    return executeV40SetupCommand(stateV40, command);
  }
  if (command.commandType === 'RENT_FIELD' || command.commandType === 'ANALYZE_SOIL') {
    return executeV40SetupCommand(stateV40, command);
  }
  if (command.commandType === 'SELL_BATCH') return executeV40Sale(stateV40, command);
  if (command.commandType === 'TILL_FIELD' || command.commandType === 'FERTILIZE_FIELD'
    || command.commandType === 'SPRAY_FIELD') {
    return executeV40FieldOperation(stateV40, command);
  }
  if (command.commandType === 'SOW_CROP') {
    return executeV40FieldOperation(stateV40, {
      commandKey: command.commandKey,
      commandType: 'SOW_CROP',
      payload: {
        fieldId: command.payload.fieldId,
        cropId: command.payload.cropId,
        executor: 'executor' in command.payload ? command.payload.executor : 'CONTRACTOR',
      },
      issuedAtGameMinute: command.issuedAtGameMinute,
    });
  }
  if (command.commandType === 'HARVEST_FIELD') {
    return executeV40FieldOperation(stateV40, {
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

function issue(command: Command | CommandV40, refresh = true, save = true): boolean {
  const now = Date.now();
  const previousMinute = state.gameMinute;
  offlineSummary = '';
  if (!syncClock(now)) {
    if (refresh) render();
    return false;
  }
  const result = executeAppCommand(command);
  if (result.ok) {
    if (command.commandType === 'TOGGLE_PAUSE' && command.payload.isPaused) {
      pausedRemainderMilliseconds = Math.max(0, now - state.lastRealTimestamp);
    }
    if (result.state.schemaVersion === 40) {
      stateV40 = result.state;
      state = projectV40ToV39(stateV40);
    } else {
      state = result.state;
      if (command.commandType === 'TOGGLE_PAUSE') {
        state.lastRealTimestamp = command.payload.isPaused ? now : now - pausedRemainderMilliseconds;
        if (!command.payload.isPaused) pausedRemainderMilliseconds = 0;
      }
      stateV40 = mergeV39IntoV40(stateV40, state);
    }
    const commandNotice = result.events.at(-1);
    if (commandNotice) {
      notice = commandNotice;
      enqueueToast({ kind: 'success', text: commandNotice, autoDismissMs: 5000 });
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
  toastQueue = nextToasts(toastQueue, Date.now());
  if (saveError && saveError !== lastToastSaveError) {
    lastToastSaveError = saveError;
    enqueueToast({ kind: 'error', text: saveError, autoDismissMs: 0 });
  }
  syncEventPill();
  maybeOpenCycleSummary();
  scheduleToastExpiry();
  if (startChoicePending) {
    const scene = document.querySelector<HTMLElement>('#scene-layer');
    if (scene) scene.hidden = true;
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
      state = projectV40ToV39(stateV40);
      startChoicePending = false;
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/dvir`);
      startGame();
    });
    return;
  }
  if (window.location.hash !== '#/polya') fieldMachinesOpenId = null;
  const navScrollLeft = appRoot.querySelector<HTMLElement>('.app-nav-track')?.scrollLeft ?? 0;
  const journalScrollTop = appRoot.querySelector<HTMLElement>('.journal-list')?.scrollTop ?? 0;
  const previouslyFocused = appRoot.querySelector<HTMLElement>(':focus');
  const previousFocusKey = previouslyFocused?.dataset.focusKey ?? null;
  const unreadJournal = countUnread(selectNewsTicker(state, 50), journalSeenMinute);
  const activeSection = getSectionFromHash(window.location.hash);
  const canShowEventPill = ['dvir', 'polya', 'mapa'].includes(activeSection)
    && !journalOpen && !settingsOpen && !fieldMachinesOpenId && !cycleSummaryOpen
    && document.documentElement.dataset.rotate !== 'needed';
  const toastMarkup = toastQueue.map((toast) => renderToast({
    id: toast.id,
    kind: toast.kind,
    text: toast.text,
    actionLabel: toast.action?.label,
    actionAttr: toast.action?.attr,
    autoDismissMs: toast.autoDismissMs,
  })).join('');
  const loopStateV40 = soilAnalysisSkipped && !stateV40.fields[0]?.soilAnalyzed
    ? structuredClone(stateV40)
    : stateV40;
  if (loopStateV40 !== stateV40 && loopStateV40.fields[0]) loopStateV40.fields[0].soilAnalyzed = true;
  const loopFieldId = stateV40.fields.some((field) => field.fieldId === selectedFieldId)
    ? selectedFieldId ?? stateV40.fields[0]?.fieldId ?? 'FIELD-01'
    : stateV40.fields[0]?.fieldId ?? 'FIELD-01';
  const adviserTip = activeSection === 'dvir' && sadybaSheetState === 'peek'
    ? selectAdviserTip(
      loopStateV40,
      selectLoopStep(loopStateV40, selectedCropId, loopFieldId, cropChoiceConfirmed).id,
      selectedCropId,
    )
    : null;
  if (adviserTip && adviserTip.id !== lastVisibleAdviserTipId) {
    lastVisibleAdviserTipId = adviserTip.id;
    void import('./ui/sound/sfx').then(({ playCue }) => playCue('tip')).catch(() => undefined);
  }
  const adviserBubble = adviserTip ? renderAdviserBubble(adviserTip) : '';

  const overlays = journalOpen ? renderJournalSheet(state) : '';
  appRoot.innerHTML = renderAppShell(state, overlays
    + (fieldMachinesOpenId ? fieldMachinesModule
      ? fieldMachinesModule.renderFieldMachinesDialog(state, fieldMachinesOpenId)
      : `<div class="field-machines-overlay"><button type="button" class="sheet-scrim" data-action="close-field-machines" aria-label="Закрити вікно техніки"></button>${renderSheet({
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
        : `<div class="crop-forecast-overlay"><button type="button" class="sheet-scrim" data-close-crop-forecast aria-label="Закрити прогноз культур"></button>${renderSheet({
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
    eventPill: canShowEventPill ? eventPillText : '',
    moreOpen,
    selectedCropId,
    adviserBubble,
    stateV40,
    loopStateV40,
    cropChoiceConfirmed,
    sadybaSheetState,
    polyaSheetState,
    sectionSheetStates,
  });
  const renderedStep = appRoot.querySelector<HTMLElement>('[data-loop-step]');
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
      const formatProfit = (value: number): string => `${Math.round(value).toLocaleString('uk-UA')} ₴`;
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
  mountSectionPanels({ root: appRoot, getState: () => state, issue, notice, rerender: render });
  if (fieldMachinesOpenId || cropForecastFieldId || cycleSummaryOpen || settingsOpen || journalOpen || moreOpen) {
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
    stateV40,
    selectedCropId,
    selectedFieldId,
    onCropChange: (cropId) => { selectedCropId = cropId; render(); },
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

  bindSadybaPanel({
    root: appRoot.querySelector<HTMLElement>('.app-shell') ?? appRoot,
    state,
    stateV40,
    selectedFieldId,
    loopStep: selectLoopStep(loopStateV40, selectedCropId, loopFieldId, cropChoiceConfirmed),
    selectedCropId,
    issue,
    onSkipSoil: () => { soilAnalysisSkipped = true; render(); },
    onConfirmCrop: () => { cropChoiceConfirmed = true; render(); },
    onCropChange: (cropId) => { selectedCropId = cropId; cropChoiceConfirmed = true; render(); },
    onOpenCropForecast: openCropForecast,
    onOpenCycleSummary: openLatestCycleSummary,
    onExpansionRented: (fieldId) => {
      selectedFieldId = fieldId;
      sessionStorage.setItem(SELECTED_FIELD_KEY, fieldId);
      navigateToSection('polya');
    },
  });
  appRoot.querySelectorAll<HTMLButtonElement>('[data-crop-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      const cropId = button.dataset.cropChoice;
      if (cropId !== 'C-03' && cropId !== 'C-08') return;
      selectedCropId = cropId;
      cropChoiceConfirmed = true;
      cropForecastFieldId = null;
      render();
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
  appRoot.querySelector<HTMLInputElement>('[data-adviser-setting]')?.addEventListener('change', (event) => {
    const input = event.currentTarget as HTMLInputElement;
    issue({
      commandKey: `adviser-setting-${state.gameMinute}-${state.processedCommandKeys.length}-${input.checked}`,
      commandType: 'ADVISER_SET',
      payload: { enabled: input.checked },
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
    if (sheetId !== 'sadyba' && sheetId !== 'polya'
      && sheetId !== 'tekhnika' && sheetId !== 'pratsivnyky' && sheetId !== 'bazar') return;
    button.addEventListener('click', () => {
      if (sheetId === 'polya') {
        polyaSheetState = polyaSheetState === 'peek' ? 'half' : polyaSheetState === 'half' ? 'full' : 'half';
      } else if (sheetId === 'tekhnika' || sheetId === 'pratsivnyky' || sheetId === 'bazar') {
        const current = sectionSheetStates[sheetId] ?? 'full';
        sectionSheetStates[sheetId] = current === 'full' ? 'half' : current === 'half' ? 'peek' : 'half';
      } else {
        sadybaSheetState = sadybaSheetState === 'peek' ? 'half' : sadybaSheetState === 'half' ? 'full' : 'half';
      }
      render();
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
      settingsReturnFocusKey = settingsButton?.closest('[data-more-sheet]') ? 'nav-more' : 'settings-open';
      moreOpen = false;
      settingsOpen = true;
      focusAfterRenderKey = 'settings-close';
      render();
      });
    });
    appRoot.querySelectorAll<HTMLButtonElement>('[data-action="close-settings"]').forEach((closeButton) => {
      closeButton.addEventListener('click', () => {
      settingsOpen = false;
      focusAfterRenderKey = settingsReturnFocusKey;
      render();
      });
      appRoot.querySelector<HTMLInputElement>('[data-sfx-toggle]')?.addEventListener('change', (event) => {
        const input = event.currentTarget as HTMLInputElement;
        void import('./ui/sound/sfx').then(({ setSoundEnabled, playCue }) => {
          setSoundEnabled(input.checked);
          if (input.checked) playCue('success');
        }).catch(() => undefined);
      });
    });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-install-button]')?.addEventListener('click', () => {
    void promptInstall().catch((error: unknown) => {
      console.warn('Не вдалося встановити застосунок:', error);
    }).finally(() => { if (settingsOpen) render(); });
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
      focusAfterRenderKey = settingsReturnFocusKey;
      render();
      return;
    }
    if (journalOpen) {
      journalOpen = false;
      focusAfterRenderKey = journalReturnFocusKey;
      render();
      return;
    }
    if (getSectionFromHash(window.location.hash) === 'dvir' && sadybaSheetState !== 'peek') {
      sadybaSheetState = sadybaSheetState === 'full' ? 'half' : 'peek';
      focusAfterRenderKey = 'sadyba-toggle';
      render();
      return;
    }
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

function startGame(): void {
  const startField = stateV40.fields[0];
  if (startField?.cropId === 'C-03' || startField?.cropId === 'C-08') selectedCropId = startField.cropId;
  else if (startField?.previousCropId === 'C-03' || startField?.previousCropId === 'C-08') selectedCropId = startField.previousCropId;
  cropChoiceConfirmed = Boolean(startField?.cropId || Object.values(stateV40.inputs).some((input) => input.quantity > 0));
  normalizeInitialRoute();
  sadybaSheetState = getSectionFromHash(window.location.hash) === 'dvir'
    && getSadybaTab(window.location.hash) !== 'oglyad' ? 'half' : 'peek';
  const now = Date.now();
  let offline = advanceOfflineTime(state, now);
  if (!offline.error) {
    const protectedFields = stateV40.fields.slice(1).filter((field) =>
      field.tenure === 'LEASED' && field.leaseUntilMinute !== null
      && field.leaseUntilMinute <= offline.state.gameMinute
      && (field.cropId !== null || stateV40.activeTasks.some((task) =>
        task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId)));
    if (protectedFields.length) {
      const protectedState = structuredClone(state);
      for (const field of protectedFields) {
        const parcel = protectedState.catalog.parcels[field.fieldId];
        if (parcel?.mode === 'rented') parcel.since = offline.state.gameMinute;
      }
      offline = advanceOfflineTime(protectedState, now);
    }
  }
  if (offline.error) {
    saveError = `Не вдалося виконати офлайн-розрахунок: ${messageForCode(offline.error)}`;
  } else {
    const previousMinute = state.gameMinute;
    const previousV40 = stateV40;
    const projectedTaskId = projectV40ToV39(previousV40).activeTask?.taskId;
    state = offline.state;
    stateV40 = mergeV39IntoV40(stateV40, state);
    stateV40 = advanceNonHomeFields(
      stateV40, previousMinute, state.gameMinute,
      new Set(projectedTaskId ? [projectedTaskId] : []),
      previousV40,
    );
    state = projectV40ToV39(stateV40);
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
const isStandalone = window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;
if (isStandalone) void lockLandscape();
window.addEventListener('hashchange', () => {
  hudDetailsOpen = false;
  moreOpen = false;
  const legacyRoute = resolveLegacyRoute(window.location.hash);
  if (legacyRoute) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${legacyRoute}`);
  }
  if (getSectionFromHash(window.location.hash) === 'dvir') {
    sadybaSheetState = getSadybaTab(window.location.hash) === 'oglyad' ? 'peek' : 'half';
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
    fieldCatalogModule = null;
    saveError = 'Не вдалося відтворити каталог полів; збереження вимкнено.';
    saveDisabled = true;
    render();
  }
})();
function startGameTimer(): void {
  window.setInterval(() => {
    if (state.isPaused) return;
    const previousDate = state.calendarDate;
    const previousActivity = selectSceneActivity(stateV40);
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
    if (state.calendarDate !== previousDate) {
      hudDateTime?.classList.add('is-new-day');
      window.setTimeout(() => hudDateTime?.classList.remove('is-new-day'), 400);
      if (Date.now() - lastDayCueAt >= 60_000) {
        lastDayCueAt = Date.now();
        void import('./ui/sound/sfx').then(({ playCue }) => playCue('day')).catch(() => undefined);
      }
    }
    const activity = selectSceneActivity(stateV40);
    if (state.calendarDate !== previousDate || activity.stage !== previousActivity.stage
      || activity.taskId !== previousActivity.taskId || activity.taskRemaining !== previousActivity.taskRemaining
      || activity.harvestProgressPct !== previousActivity.harvestProgressPct) render();
  }, 1_000);
}
