import { calculateOfflineMinutes, executeCommand } from './core/engine';
import { assumptions } from './core/config';
import { createInitialState } from './core/initialState';
import { deserializeSave, serializeSave } from './core/save';
import type { Command, WorldState } from './core/types';
import { getCrop } from './data/catalog';
import type { FarmSceneHandle } from './scene/FarmScene';
import './style.css';

const SAVE_KEY = 'sadyba.save.v27';
const BACKUP_KEY = 'sadyba.save.v27.backup';
const root = document.querySelector<HTMLDivElement>('#app');
if (!root) throw new Error('APP_ROOT_MISSING');

function getRoot(): HTMLDivElement {
  if (!root) throw new Error('APP_ROOT_MISSING');
  return root;
}

let state = createInitialState();
state.lastRealTimestamp = Date.now();
let notice = '';
let saveError = '';
let saveDisabled = false;
let farmScene: FarmSceneHandle | null = null;
let sceneRenderGeneration = 0;

async function loadGame(): Promise<void> {
  const saved = localStorage.getItem(SAVE_KEY);
  if (!saved) return;
  try {
    state = await deserializeSave(saved);
  } catch {
    const backup = localStorage.getItem(BACKUP_KEY);
    if (!backup) {
      saveError = 'Основне збереження пошкоджене; резервної копії немає.';
      saveDisabled = true;
      return;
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
}

async function persist(): Promise<void> {
  if (saveDisabled) return;
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current) localStorage.setItem(BACKUP_KEY, current);
    localStorage.setItem(SAVE_KEY, await serializeSave(state));
    saveError = '';
  } catch (error) {
    saveError = `Не вдалося зберегти гру: ${error instanceof Error ? error.message : 'невідома помилка'}`;
  }
}

function issue(command: Command, refresh = true): void {
  const result = executeCommand(state, command);
  if (result.ok) {
    state = result.state;
    notice = result.events.at(-1) ?? notice;
    void persist();
  } else {
    notice = messageForCode(result.code);
  }
  if (refresh) render();
}

function messageForCode(code: string): string {
  const messages: Record<string, string> = {
    FIELD_ALREADY_RENTED: 'Це поле вже орендоване.',
    FIELD_NOT_RENTED: 'Спочатку орендуйте поле.',
    SOIL_NOT_ANALYZED: 'Спочатку завершіть аналіз ґрунту.',
    SOIL_ALREADY_ANALYZED: 'Ґрунт уже проаналізовано.',
    ACTIVE_TASK_EXISTS: 'Спочатку завершіть поточну роботу.',
    OUTSIDE_SOWING_WINDOW: 'Зараз поза календарним вікном сівби для цієї культури.',
    OUTSIDE_HARVEST_WINDOW: 'Зараз поза календарним вікном збирання.',
    WEATHER_BLOCKED: 'Погодні умови поки не дозволяють виїзд у поле.',
    CROP_NOT_READY: 'Культура ще росте. Стежте за прогресом у журналі.',
    BATCH_RESERVED: 'Цю партію зарезервовано.',
    INVALID_QUANTITY: 'Некоректна кількість для продажу.',
    INSUFFICIENT_FUNDS: 'Недостатньо коштів для цієї дії.',
    GAME_PAUSED: 'Зніміть паузу, щоб продовжити.',
  };
  return messages[code] ?? `Дію не виконано (${code}).`;
}

function currency(amount: number): string {
  return new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH', maximumFractionDigits: 0 }).format(amount);
}

function formatDate(stateToFormat: WorldState): string {
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${stateToFormat.calendarDate}T12:00:00Z`));
}

function nextTask(): { title: string; description: string; action: string; disabled: boolean; command?: Command } {
  const issuedAtGameMinute = state.gameMinute;
  if (!state.field.leased) {
    const cost = assumptions.initialFieldAreaHa * assumptions.leaseCostPerHaPerSeasonUah;
    return {
      title: 'Орендуйте перше поле',
      description: `${state.field.areaHa} га для навчального сезону. Оренда на сезон — ${currency(cost)}.`,
      action: 'Орендувати поле',
      disabled: state.balance.UAH < cost,
      command: { commandKey: `rent-${state.seasonYear}`, commandType: 'RENT_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
    };
  }
  if (!state.field.soilAnalyzed) {
    return {
      title: 'Перевірте ґрунт перед сівбою',
      description: `Аналіз покаже стан поля й відкриє наступний крок. Вартість — ${currency(assumptions.soilAnalysisCostUah)}.`,
      action: state.activeTask?.kind === 'SOIL_ANALYSIS' ? 'Аналіз триває' : 'Замовити аналіз ґрунту',
      disabled: Boolean(state.activeTask),
      command: { commandKey: `soil-${state.seasonYear}`, commandType: 'ANALYZE_SOIL', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
    };
  }
  if (!state.field.cropId) {
    const sowDate = state.calendarDate.slice(5);
    const barley = getCrop('C-03');
    const soybean = getCrop('C-08');
    const barleyInWindow = sowDate >= barley.sowingWindow.start && sowDate <= barley.sowingWindow.end;
    const soybeanInWindow = sowDate >= soybean.sowingWindow.start && sowDate <= soybean.sowingWindow.end;
    const cropId = barleyInWindow ? 'C-03' : soybeanInWindow ? 'C-08' : null;
    const cropName = cropId ? getCrop(cropId).name : 'Наступне вікно посіву ще не настало';
    const cost = cropId === 'C-03'
      ? assumptions.barleySeedCostPerHaUah * state.field.areaHa
      : assumptions.soybeanSeedCostPerHaUah * state.field.areaHa;
    return {
      title: 'Оберіть культуру й засійте поле',
      description: `${cropName}. Підрядник виконає посів; доступні ярий ячмінь і соя.`,
      action: state.activeTask?.kind === 'SOWING' ? 'Посів триває' : cropId ? `Посіяти ${cropName.toLowerCase()}` : 'Очікування календарного вікна',
      disabled: Boolean(state.activeTask) || !cropId || state.weather === 'RAIN' || state.balance.UAH < cost,
      ...(cropId ? { command: { commandKey: `sow-${state.seasonYear}-${cropId}`, commandType: 'SOW_CROP' as const, payload: { fieldId: 'FIELD-01' as const, cropId }, issuedAtGameMinute } } : {}),
    };
  }
  if (state.field.stage !== 'READY' && state.field.stage !== 'HARVESTING') {
    return {
      title: `Вирощуйте ${getCrop(state.field.cropId).name.toLowerCase()}`,
      description: `Ріст: ${state.field.progressPct.toFixed(1)}%. Погодні умови змінюються за детермінованим seed.`,
      action: 'Культура росте',
      disabled: true,
    };
  }
  if (state.field.stage === 'READY' && !state.activeTask) {
    const cost = assumptions.contractorCostPerHaUah * state.field.areaHa;
    return {
      title: 'Замовте комбайнування',
      description: `Підрядник збере врожай за ${currency(cost)}.`,
      action: 'Замовити збирання',
      disabled: state.weather === 'RAIN' || state.balance.UAH < cost,
      command: { commandKey: `harvest-${state.seasonYear}-${state.field.previousCropId ?? state.field.cropId}`, commandType: 'HARVEST_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
    };
  }
  if (state.activeTask?.kind === 'HARVEST') {
    return { title: 'Збираємо врожай', description: 'Підрядник працює в полі. Після завершення зерно з’явиться на складі.', action: 'Збирання триває', disabled: true };
  }
  return { title: 'Урожай зібрано', description: 'Відкрийте склад і продайте доступну партію врожаю.', action: 'Урожай на складі', disabled: true };
}

function render(): void {
  const appRoot = getRoot();
  const goal = nextTask();
  const fieldCrop = state.field.cropId ? getCrop(state.field.cropId).name : 'Не засіяно';
  const activeTaskText = state.activeTask
    ? `${state.activeTask.kind === 'SOIL_ANALYSIS' ? 'Аналіз ґрунту' : state.activeTask.kind === 'SOWING' ? 'Посів' : 'Збирання'} · ще ${Math.ceil(state.activeTask.remainingMinutes / 60)} ігрових год.`
    : state.field.stage === 'GROWING' ? `Ріст · ${state.field.progressPct.toFixed(1)}%` : 'Немає активних робіт';

  appRoot.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#" aria-label="САДИБА — головна"><span class="brand-mark">С</span><span>САДИБА<small>АГРОГОСПОДАРСТВО</small></span></a>
      <div class="topbar-status"><span class="season-label">СЕЗОН 2026</span><span class="status-dot"></span><span>${state.isPaused ? 'ПАУЗА' : 'СИМУЛЯЦІЯ'}</span></div>
    </header>
    <main>
      <section class="welcome">
        <div><p class="eyebrow">ЛІСОСТЕП · НАВЧАЛЬНЕ ГОСПОДАРСТВО</p><h1>Ваша садиба починається тут.</h1><p class="welcome-copy">Крок за кроком пройдіть перший сезон: від оренди землі до продажу врожаю.</p></div>
        <div class="date-card"><span>СЬОГОДНІ</span>                <strong>${formatDate(state)}</strong><small data-clock>${String(Math.floor((state.gameMinute % 1440) / 60)).padStart(2, '0')}:${String(state.gameMinute % 60).padStart(2, '0')} · ${state.isPaused ? 'час зупинено' : 'час іде природно'}</small></div>
      </section>
      <section class="metrics" aria-label="Стан господарства">
        <article class="metric-card"><span>КАСА</span><strong>${currency(state.balance.UAH)}</strong><small class="positive">UAH · без боргів</small></article>
        <article class="metric-card"><span>ПОЛЕ</span><strong>${state.field.areaHa} га</strong><small>${state.field.leased ? 'Орендоване на сезон' : 'Ще не орендоване'}</small></article>
        <article class="metric-card"><span>КУЛЬТУРА</span><strong class="metric-crop">${fieldCrop}</strong><small>${state.field.stage === 'READY' ? 'Готова до збирання' : activeTaskText}</small></article>
        <article class="metric-card"><span>ПОГОДА</span><strong class="weather">${state.weather === 'RAIN' ? 'Дощ' : 'Ясно'}</strong><small>Вологість ґрунту ${state.field.moisturePct}%</small></article>
      </section>
      <div class="content-grid">
        <section class="panel goal-panel">
          <div class="panel-heading"><div><p class="eyebrow">ВАША ГОЛОВНА ЗАДАЧА</p><h2>${goal.title}</h2></div><span class="step-badge">${state.field.leased ? state.field.soilAnalyzed ? state.field.cropId ? '03' : '02' : '02' : '01'} / 04</span></div>
          <p class="panel-copy">${goal.description}</p>
          ${state.field.cropId && state.field.stage === 'GROWING' ? `<div class="progress-track"><span style="width:${state.field.progressPct}%"></span></div><div class="progress-meta"><span>Сезонний цикл</span><span>${state.field.progressPct.toFixed(1)}%</span></div>` : ''}
          ${goal.command ? `<button class="primary-button" data-action="goal" ${goal.disabled ? 'disabled' : ''}>${goal.action}<span aria-hidden="true">→</span></button>` : `<button class="primary-button" disabled>${goal.action}</button>`}
          <div class="goal-hint"><span class="hint-icon">i</span><span>${state.field.leased ? 'Можна спостерігати за господарством: час рухається в реальному масштабі, як у специфікації.' : 'Почніть із невеликого орендованого поля. Земля, техніка та інші системи відкриються поступово.'}</span></div>
        </section>
        <section class="panel field-panel">
          <div class="panel-heading"><div><p class="eyebrow">ПОЛЕ FIELD-01</p><h2>Ваші 20 гектарів</h2></div><span class="field-status">${state.field.leased ? 'ОРЕНДОВАНЕ' : 'ДОСТУПНЕ'}</span></div>
          <div class="farm-scene-wrap">
            <canvas class="farm-scene" tabindex="0" aria-label="Обертайте 3D-садибу перетягуванням; колесо миші змінює масштаб"></canvas>
            <div class="farm-scene-fallback ${state.field.cropId ? 'planted' : ''}" data-scene-fallback>
              <span>${state.field.cropId ? getCrop(state.field.cropId).name : 'ЧОРНОЗЕМ · ЛІСОСТЕП'}</span>
            </div>
            <div class="scene-caption">СХЕМА САДИБИ · ПЕРЕТЯГНІТЬ ДЛЯ ОГЛЯДУ</div>
          </div>
          <div class="field-facts"><span>Ґрунт <strong>${state.field.soilAnalyzed ? `Гумус ${state.field.humusPct}%` : 'Ще не досліджений'}</strong></span><span>Площа <strong>${state.field.areaHa} га</strong></span></div>
        </section>
      </div>
      <section class="panel plan-panel">
        <div class="panel-heading"><div><p class="eyebrow">ПЛАН ПЕРШОГО СЕЗОНУ</p><h2>Чотири кроки до врожаю</h2></div><span class="plan-count">${state.field.cropId ? state.field.stage === 'READY' ? '4 з 4' : state.field.stage === 'GROWING' ? '3 з 4' : '2 з 4' : state.field.soilAnalyzed ? '2 з 4' : state.field.leased ? '1 з 4' : '0 з 4'}</span></div>
        <div class="steps">
          <div class="plan-step ${state.field.leased ? 'done' : 'current'}"><span class="step-number">${state.field.leased ? '✓' : '01'}</span><div><strong>Оренда поля</strong><small>${state.field.leased ? '20 гектарів у роботі' : 'Земля для першого сезону'}</small></div></div>
          <div class="plan-step ${state.field.soilAnalyzed ? 'done' : state.field.leased ? 'current' : ''}"><span class="step-number">${state.field.soilAnalyzed ? '✓' : '02'}</span><div><strong>Аналіз ґрунту</strong><small>${state.field.soilAnalyzed ? 'Результати записані' : 'Перевірте поле перед посівом'}</small></div></div>
          <div class="plan-step ${state.field.cropId ? 'done' : state.field.soilAnalyzed ? 'current' : ''}"><span class="step-number">${state.field.cropId ? '✓' : '03'}</span><div><strong>Посів і догляд</strong><small>${state.field.cropId ? `${fieldCrop} · ${state.field.stage === 'READY' ? 'готова' : 'росте'}` : 'Ярий ячмінь або соя'}</small></div></div>
          <div class="plan-step ${state.batches.length ? 'done' : state.field.stage === 'READY' ? 'current' : ''}"><span class="step-number">${state.batches.length ? '✓' : '04'}</span><div><strong>Урожай і продаж</strong><small>${state.batches.length ? `${state.batches.reduce((sum, batch) => sum + batch.quantityTons, 0).toFixed(1)} т на складі` : 'Збут на місцевому ринку'}</small></div></div>
        </div>
      </section>
      <section class="bottom-grid">
        <section class="panel inventory-panel"><div class="panel-heading"><div><p class="eyebrow">СКЛАД FIFO</p><h2>Врожай і запаси</h2></div><span class="inventory-count">${state.batches.length} партій</span></div>
          ${state.batches.length ? state.batches.map((batch) => {
            const cropId = batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08';
            const crop = getCrop(cropId);
            return `<div class="batch-row"><div><strong>${crop.name}</strong><small>${batch.skuCode} · ${batch.qualityPct}% якості</small></div><strong>${batch.quantityTons.toFixed(2)} т</strong><button class="sell-button" data-sell="${batch.batchId}">Продати</button></div>`;
          }).join('') : '<p class="empty-state">Поки що порожньо. Перша партія з’явиться після жнив.</p>'}
        </section>
        <section class="panel log-panel"><div class="panel-heading"><div><p class="eyebrow">ГОСПОДАРСЬКИЙ ЖУРНАЛ</p><h2>Останні події</h2></div></div><div class="event-list">${[...state.eventLog].slice(-4).reverse().map((event) => `<p><span class="event-dot"></span>${event}</p>`).join('')}</div>${notice ? `<p class="notice" role="status">${notice}</p>` : ''}${saveError ? `<p class="error" role="alert">${saveError}</p>` : ''}</section>
      </section>
      <footer class="controls"><div><span class="control-indicator ${state.isPaused ? 'paused' : ''}"></span><span>${state.isPaused ? 'На паузі' : 'Симуляція активна'}</span></div><div class="control-actions"><button class="secondary-button" data-action="pause">${state.isPaused ? 'Продовжити' : 'Пауза'}</button><button class="secondary-button" data-action="save">Зберегти</button></div></footer>
    </main>
    <div class="toast-region" aria-live="polite">${notice}</div>
  `;

  appRoot.querySelector<HTMLButtonElement>('[data-action="goal"]')?.addEventListener('click', () => {
    if (goal.command) issue(goal.command);
  });
  appRoot.querySelector<HTMLButtonElement>('[data-action="pause"]')?.addEventListener('click', () => {
    issue({ commandKey: `pause-${state.gameMinute}-${!state.isPaused}`, commandType: 'TOGGLE_PAUSE', payload: { isPaused: !state.isPaused }, issuedAtGameMinute: state.gameMinute });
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
      issue({ commandKey: `sell-${batch.batchId}-${state.gameMinute}`, commandType: 'SELL_BATCH', payload: { batchId: batch.batchId, quantityTons: batch.quantityTons }, issuedAtGameMinute: state.gameMinute });
    });
  });

  farmScene?.dispose();
  farmScene = null;
  const generation = ++sceneRenderGeneration;
  const canvas = appRoot.querySelector<HTMLCanvasElement>('.farm-scene');
  const fallback = appRoot.querySelector<HTMLDivElement>('[data-scene-fallback]');
  if (canvas && fallback) {
    void import('./scene/FarmScene').then(({ mountFarmScene }) => {
      if (!canvas.isConnected || generation !== sceneRenderGeneration) return;
      const mounted = mountFarmScene(canvas, state.field, state.weather);
      if (mounted) {
        farmScene = mounted;
        fallback.hidden = true;
      } else {
        fallback.textContent = canvas.dataset.sceneError ?? '3D-сцена недоступна.';
        fallback.hidden = false;
      }
    }).catch((error: unknown) => {
      if (!canvas.isConnected || generation !== sceneRenderGeneration) return;
      fallback.textContent = 'Не вдалося завантажити 3D-сцену.';
      fallback.hidden = false;
      saveError = `Помилка завантаження 3D-сцени: ${error instanceof Error ? error.message : 'невідома помилка'}`;
      console.error(saveError);
    });
  }
}

await loadGame();
const offlineMinutes = calculateOfflineMinutes(state, Date.now());
if (offlineMinutes > 0) {
  const result = executeCommand(state, {
    commandKey: `offline-${state.lastRealTimestamp}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes: offlineMinutes },
    issuedAtGameMinute: state.gameMinute,
  });
  if (result.ok) {
    state = result.state;
    notice = `Світ оновлено за час відсутності: ${(offlineMinutes / 60).toFixed(1)} ігрових год.`;
  } else {
    saveError = `Не вдалося виконати офлайн-розрахунок: ${result.code}`;
  }
}
state.lastRealTimestamp = Date.now();
render();
if (!saveDisabled) void persist();

window.setInterval(() => {
  if (state.isPaused) return;
  const previousDate = state.calendarDate;
  const previousStage = state.field.stage;
  issue({
    commandKey: `tick-${state.gameMinute}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes: 15 },
    issuedAtGameMinute: state.gameMinute,
  }, false);
  const clock = getRoot().querySelector<HTMLElement>('[data-clock]');
  if (clock) {
    clock.textContent = `${String(Math.floor((state.gameMinute % 1440) / 60)).padStart(2, '0')}:${String(state.gameMinute % 60).padStart(2, '0')} · ${state.isPaused ? 'час зупинено' : 'час іде природно'}`;
  }
  if (state.calendarDate !== previousDate || state.field.stage !== previousStage) render();
}, 12_500);
