import { calculateOfflineMinutes, executeCommand } from './core/engine';
import { assumptions } from './core/config';
import { createInitialState } from './core/initialState';
import { deserializeSave, serializeSave } from './core/save';
import type { Command, WorldState } from './core/types';
import { TIME_SCALES } from './core/types';
import {
  getCrop, getDevelopmentStage, getInfrastructure, getMachine, getProcessedProduct, getProcessingRecipe,
  getRegion, getResource, getRoute, machineryCatalog, getSpecialty, staffCatalog,
} from './data/catalog';
import type { FarmSceneHandle } from './scene/FarmScene';
import { renderAppShell } from './ui/AppShell';
import { advanceToNextDay } from './ui/commands/advanceToNextDay';
import { APP_SECTIONS, navigateToSection, normalizeInitialRoute } from './ui/router';
import { selectFarmStatistics } from './ui/selectors/farmStatistics';
import './style.css';
import './ui/theme.css';
import './ui/shell.css';
import './ui/yard.css';

const SAVE_KEY = 'sadyba.save.v36';
const BACKUP_KEY = 'sadyba.save.v36.backup';
const LEGACY_SAVE_KEYS = ['sadyba.save.v35', 'sadyba.save.v34', 'sadyba.save.v33', 'sadyba.save.v32', 'sadyba.save.v31', 'sadyba.save.v30', 'sadyba.save.v29', 'sadyba.save.v28', 'sadyba.save.v27'];
const LEGACY_BACKUP_KEYS = LEGACY_SAVE_KEYS.map((key) => `${key}.backup`);
const root = document.querySelector<HTMLDivElement>('#app');
if (!root) throw new Error('APP_ROOT_MISSING');

function getRoot(): HTMLDivElement {
  if (!root) throw new Error('APP_ROOT_MISSING');
  return root;
}

let state = createInitialState();
let notice = '';
let saveError = '';
let saveDisabled = false;
let farmScene: FarmSceneHandle | null = null;
let sceneRenderGeneration = 0;
let selectedCropId: 'C-03' | 'C-08' = 'C-03';

async function loadGame(): Promise<void> {
  const saved = localStorage.getItem(SAVE_KEY) ?? LEGACY_SAVE_KEYS
    .map((key) => localStorage.getItem(key)).find((value) => value !== null);
  if (!saved) return;
  try {
    state = await deserializeSave(saved);
  } catch {
    const backup = localStorage.getItem(BACKUP_KEY) ?? LEGACY_BACKUP_KEYS
      .map((key) => localStorage.getItem(key)).find((value) => value !== null);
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
    const current = localStorage.getItem(SAVE_KEY) ?? LEGACY_SAVE_KEYS
      .map((key) => localStorage.getItem(key)).find((value) => value !== null);
    if (current) localStorage.setItem(BACKUP_KEY, current);
    localStorage.setItem(SAVE_KEY, await serializeSave(state));
    saveError = '';
  } catch (error) {
    saveError = `Не вдалося зберегти гру: ${error instanceof Error ? error.message : 'невідома помилка'}`;
  }
}

function issue(command: Command, refresh = true, save = true): boolean {
  const result = executeCommand(state, command);
  if (result.ok) {
    state = result.state;
    if (command.commandType === 'ADVANCE_TIME' || command.commandType === 'TOGGLE_PAUSE'
      || command.commandType === 'SET_TIME_SCALE') {
      state.lastRealTimestamp = Date.now();
    }
    notice = result.events.at(-1) ?? notice;
    if (save) void persist();
  } else {
    notice = messageForCode(result.code);
  }
  if (refresh) render();
  return result.ok;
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
    BATCH_RESERVED: 'Частину цієї партії вже зарезервовано для рейсу.',
    INVALID_QUANTITY: 'Некоректна кількість для продажу.',
    INSUFFICIENT_FUNDS: 'Недостатньо коштів для цієї дії.',
    GAME_PAUSED: 'Зніміть паузу, щоб продовжити.',
    ROUTE_LOCKED: 'Спочатку відкрийте потрібний рівень розвитку та регіон.',
    FREIGHT_TRUCK_REQUIRED: 'Для цього рейсу потрібна справна вантажівка M-22.',
    DRIVER_REQUIRED: 'Найміть водія вантажного транспорту S-04.',
    TRUCK_PAYLOAD_EXCEEDED: 'Кількість вантажу перевищує місткість вантажівки.',
    DELIVERY_MILESTONE_REQUIRED: 'Спершу доставте потрібний обсяг продукції.',
    INVALID_DEVELOPMENT_STAGE: 'Перехід доступний лише на наступний рівень.',
  };
  return messages[code] ?? `Дію не виконано (${code}).`;
}

function currency(amount: number): string {
  return new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH', maximumFractionDigits: 0 }).format(amount);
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

function nextTask(): { title: string; description: string; action: string; disabled: boolean; command?: Command } {
  const issuedAtGameMinute = state.gameMinute;
  if (state.seasonComplete) {
    if (!state.machines.some((machine) => machine.modelId === 'M-01')) {
      const machine = getMachine('M-01');
      return {
        title: 'Переходьте до власної техніки',
        description: `Придбайте ${machine.name} за ${currency(machine.priceUah)}. Трактор залишиться вашим активом.`,
        action: 'Придбати міні-трактор',
        disabled: state.balance.UAH < machine.priceUah,
        command: { commandKey: 'buy-M-01', commandType: 'BUY_MACHINE', payload: { machineId: machine.id }, issuedAtGameMinute },
      };
    }
    if (!state.workers.some((worker) => worker.specialtyId === 'S-01')) {
      const specialty = getSpecialty('S-01');
      return {
        title: 'Найміть тракториста',
        description: `Розряд 3 · ${currency(specialty.baseMonthlySalaryUah)} на місяць. Зарплата списується на початку кожного місяця.`,
        action: 'Найняти тракториста',
        disabled: false,
        command: { commandKey: 'hire-S-01', commandType: 'HIRE_WORKER', payload: { specialtyId: specialty.id, grade: 3 }, issuedAtGameMinute },
      };
    }
    const currentYear = Number(state.calendarDate.slice(0, 4));
    const monthDay = state.calendarDate.slice(5);
    if (currentYear > state.seasonYear && monthDay >= '03-01' && monthDay <= '04-20') {
      return {
        title: `Розпочніть сезон ${currentYear}`,
        description: `Продовжіть оренду поля за ${currency(state.field.areaHa * assumptions.leaseCostPerHaPerSeasonUah)} та підготуйте його до нового врожаю.`,
        action: 'Почати новий сезон',
        disabled: state.balance.UAH < state.field.areaHa * assumptions.leaseCostPerHaPerSeasonUah,
        command: { commandKey: `start-season-${currentYear}`, commandType: 'START_NEXT_SEASON', payload: { year: currentYear }, issuedAtGameMinute },
      };
    }
    return {
      title: 'Перший сезон завершено',
      description: `Власна техніка й штат доступні. Наступне весняне вікно посіву — сезон ${state.seasonYear + 1}.`,
      action: 'Господарство розвивається',
      disabled: true,
    };
  }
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
    const cropId = selectedCropId;
    const selectedCrop = getCrop(cropId);
    const cropInWindow = sowDate >= selectedCrop.sowingWindow.start && sowDate <= selectedCrop.sowingWindow.end;
    const cropName = cropInWindow ? selectedCrop.name : `Вікно ${selectedCrop.name.toLowerCase()} ще не настало`;
    const costPerHa = selectedCrop.seedRateKgPerHa * selectedCrop.seedPriceUahPerTon / 1000;
    const cost = costPerHa * state.field.areaHa;
    return {
      title: 'Оберіть культуру й засійте поле',
      description: `${cropName}. Насіння ${selectedCrop.seedRateKgPerHa} кг/га · ${currency(cost)} за поле. Підрядник виконає посів.`,
      action: state.activeTask?.kind === 'SOWING' ? 'Посів триває' : cropInWindow ? `Посіяти ${selectedCrop.name.toLowerCase()}` : 'Очікування календарного вікна',
      disabled: Boolean(state.activeTask) || !cropInWindow || state.weather === 'RAIN' || state.balance.UAH < cost,
      command: { commandKey: `sow-${state.seasonYear}-${cropId}`, commandType: 'SOW_CROP', payload: { fieldId: 'FIELD-01', cropId }, issuedAtGameMinute },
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
    const combine = state.machines.find((machine) => machine.modelId === 'M-06' && machine.conditionPct > 10
      && state.workers.some((worker) => worker.specialtyId === 'S-02'));
    if (combine) {
      const definition = getMachine('M-06');
      if (definition.workRateHaPerHour === undefined || definition.fuelLitersPerHour === undefined) {
        throw new Error('M06_HARVEST_PARAMETERS_MISSING');
      }
      const requiredFuel = Number((state.field.areaHa / definition.workRateHaPerHour * definition.fuelLitersPerHour).toFixed(3));
      return {
        title: 'Зберіть урожай власною технікою',
        description: `Комбайн M-06 потребує ${requiredFuel.toFixed(1)} л дизеля; на складі ${state.fuelStockLiters.toFixed(1)} л.`,
        action: 'Почати комбайнування',
        disabled: state.weather === 'RAIN' || state.fuelStockLiters < requiredFuel,
        command: { commandKey: `harvest-${state.seasonYear}-${state.field.previousCropId ?? state.field.cropId}`, commandType: 'HARVEST_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute },
      };
    }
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
  const navScrollLeft = appRoot.querySelector<HTMLElement>('.bottom-nav-track')?.scrollLeft ?? 0;
  const goal = nextTask();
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
    routeFuelLiters * getResource('SKU-55').priceUah,
  );
  const fuelPurchaseLiters = Number(Math.min(
    assumptions.fuelPurchaseLotLiters,
    assumptions.fuelStoreCapacityLiters - state.fuelStockLiters,
  ).toFixed(3));
  const fuelPurchaseCost = Math.ceil(fuelPurchaseLiters * getResource('SKU-55').priceUah);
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

  const gameScreen = `
    <main class="yard-screen">
      <section class="welcome">
        <div><p class="eyebrow">ЛІСОСТЕП · НАВЧАЛЬНЕ ГОСПОДАРСТВО</p><h1>Ваша садиба починається тут.</h1><p class="welcome-copy">Крок за кроком пройдіть перший сезон: від оренди землі до продажу врожаю.</p></div>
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
        <article class="metric-card"><span>ПОЛЕ</span><strong>${state.field.areaHa} га</strong><small>${state.field.leased ? 'Орендоване на сезон' : 'Ще не орендоване'}</small></article>
        <article class="metric-card"><span>КУЛЬТУРА</span><strong class="metric-crop">${fieldCrop}</strong><small>${state.field.stage === 'READY' ? 'Готова до збирання' : activeTaskText}</small></article>
        <article class="metric-card"><span>ПОГОДА</span><strong class="weather">${state.weather === 'RAIN' ? 'Дощ' : 'Ясно'}</strong><small>Вологість ґрунту ${state.field.moisturePct}%</small></article>
      </section>
      <div class="content-grid">
        <section class="panel goal-panel">
          <div class="panel-heading"><div><p class="eyebrow">ВАША ГОЛОВНА ЗАДАЧА</p><h2>${goal.title}</h2></div><span class="step-badge">${state.field.leased ? state.field.soilAnalyzed ? state.field.cropId ? '03' : '02' : '02' : '01'} / 04</span></div>
          <p class="panel-copy">${goal.description}</p>
          ${state.activeTask ? `<div class="progress-track"><span style="width:${activeTaskProgressPct}%"></span></div><div class="progress-meta"><span>Поточна операція</span><span>${activeTaskProgressPct.toFixed(1)}%</span></div>` : state.field.cropId && state.field.stage === 'GROWING' ? `<div class="progress-track"><span style="width:${state.field.progressPct}%"></span></div><div class="progress-meta"><span>Сезонний цикл</span><span>${state.field.progressPct.toFixed(1)}%</span></div>` : ''}
          ${!state.field.cropId && state.field.soilAnalyzed && !state.seasonComplete ? `<label class="crop-picker">Культура для посіву<select data-crop-choice aria-label="Культура для посіву"><option value="C-03" ${selectedCropId === 'C-03' ? 'selected' : ''}>Ярий ячмінь · SKU-02</option><option value="C-08" ${selectedCropId === 'C-08' ? 'selected' : ''}>Соя · SKU-05</option></select></label>` : ''}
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
      ${state.seasonComplete ? `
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
        </section>` : ''}
      ${state.seasonComplete ? `
        <section class="panel animal-panel">
          <div class="panel-heading"><div><p class="eyebrow">НОВИЙ НАПРЯМ · ПТАХІВНИЦТВО</p><h2>Кури-несучки</h2></div><span class="inventory-count">${state.animals.reduce((sum, herd) => sum + herd.heads, 0)} / ${getInfrastructure('INF-11').capacityHeads.toLocaleString('uk-UA')} голів</span></div>
          ${!state.poultryHouseOwned ? `<div class="animal-action"><div><strong>Збудуйте пташник</strong><small>INF-11 · місткість ${getInfrastructure('INF-11').capacityHeads.toLocaleString('uk-UA')} голів · ${currency(getInfrastructure('INF-11').priceUah)}</small></div><button class="sell-button" data-build-poultry ${state.balance.UAH < getInfrastructure('INF-11').priceUah ? 'disabled' : ''}>Збудувати</button></div>` : `
            <div class="animal-stocks"><span>Поголів’я <strong>${state.animals.reduce((sum, herd) => sum + herd.heads, 0)} гол.</strong></span><span>Корм <strong>${state.feedStockKg.toFixed(1)} кг</strong></span><span>Вода <strong>${state.waterStockCubicMeters.toFixed(2)} м³</strong></span><span>Здоров’я <strong>${state.animals.length ? `${Math.round(state.animals.reduce((sum, herd) => sum + herd.healthPct * herd.heads, 0) / state.animals.reduce((sum, herd) => sum + herd.heads, 0))}%` : '—'}</strong></span></div>
            <div class="animal-actions">
              <button class="sell-button" data-buy-layers="${Math.min(50, getInfrastructure('INF-11').capacityHeads - state.animals.reduce((sum, herd) => sum + herd.heads, 0))}" ${state.animals.reduce((sum, herd) => sum + herd.heads, 0) >= getInfrastructure('INF-11').capacityHeads || state.balance.UAH < assumptions.layerHenPriceUahEach * Math.min(50, getInfrastructure('INF-11').capacityHeads - state.animals.reduce((sum, herd) => sum + herd.heads, 0)) ? 'disabled' : ''}>Придбати несучок · до ${Math.min(50, getInfrastructure('INF-11').capacityHeads - state.animals.reduce((sum, herd) => sum + herd.heads, 0))} гол.</button>
              <button class="sell-button" data-buy-feed="${Math.min(1000, assumptions.feedStoreCapacityKg - state.feedStockKg)}" ${state.animals.length === 0 || state.feedStockKg >= assumptions.feedStoreCapacityKg || state.balance.UAH < Math.min(1000, assumptions.feedStoreCapacityKg - state.feedStockKg) / 1000 * getResource('SKU-60').priceUah ? 'disabled' : ''}>Купити корм · до ${Math.min(1000, assumptions.feedStoreCapacityKg - state.feedStockKg).toFixed(0)} кг</button>
              <button class="sell-button" data-buy-water="${Math.min(10, assumptions.waterStoreCapacityCubicMeters - state.waterStockCubicMeters)}" ${state.animals.length === 0 || state.waterStockCubicMeters >= assumptions.waterStoreCapacityCubicMeters || state.balance.UAH < Math.min(10, assumptions.waterStoreCapacityCubicMeters - state.waterStockCubicMeters) * getResource('SKU-59').priceUah ? 'disabled' : ''}>Купити воду · до ${Math.min(10, assumptions.waterStoreCapacityCubicMeters - state.waterStockCubicMeters).toFixed(1)} м³</button>
            </div>
            <div class="egg-list"><h3>Яйця на складі · FIFO</h3>${state.eggBatches.length ? state.eggBatches.map((batch) => `<div class="batch-row"><div><strong>SKU-64 · харчові яйця</strong><small>Придатні до ${formatCalendarDate(new Date(Date.UTC(2026, 2, 1) + batch.expiresAtMinute * 60_000).toISOString().slice(0, 10))}</small></div><strong>${batch.quantityThousands.toFixed(3)} тис.</strong><button class="sell-button" data-sell-eggs="${batch.batchId}">Продати</button></div>`).join('') : '<p class="empty-state">Після щоденного годування придатні кури нестимуть яйця.</p>'}</div>`}
        </section>` : ''}
      ${state.seasonComplete || state.processingPlantOwned || state.processedBatches.length ? `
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
                return `<div class="batch-row"><div><strong>${product.name}</strong><small>${product.skuCode} · ${currency(product.priceUahPerTon)}/т</small></div><strong>${batch.quantityTons.toFixed(3)} т</strong><button class="sell-button" data-sell-processed="${batch.batchId}">Продати</button></div>`;
              }).join('') || '<p class="empty-state">Готова продукція з’явиться після переробки сої.</p>'}</div>
            </div>`}
        </section>` : ''}
      ${state.seasonComplete || state.developmentStage > 1 || state.activeTask?.kind === 'DELIVERY' ? `
        <section class="panel development-panel">
          <div class="panel-heading"><div><p class="eyebrow">РОЗВИТОК ГОСПОДАРСТВА</p><h2>Рівень ${state.developmentStage} · ${stageName}</h2></div><span class="inventory-count">${state.deliveredTonsTotal.toFixed(1)} т доставлено</span></div>
          <p class="panel-copy">Відкриті регіони: ${state.unlockedRegions.map((regionId) => getRegion(regionId).name).join(' · ')}</p>
          ${nextStage ? `<div class="animal-action"><div><strong>Наступний рівень · ${nextStage.name}</strong><small>Потрібно доставити ${nextStage.requiredDeliveredTons} т · вартість ${currency(nextStage.upgradeCostUah)}</small></div><button class="sell-button" data-upgrade-stage="${nextStage.stage}" ${!state.seasonComplete || state.deliveredTonsTotal < nextStage.requiredDeliveredTons || state.balance.UAH < nextStage.upgradeCostUah ? 'disabled' : ''}>Розвинути</button></div>` : '<p class="panel-copy">Досягнуто найвищого рівня розвитку.</p>'}
          ${state.developmentStage < route.requiredDevelopmentStage
            ? `<p class="empty-state">Маршрут до ${routeDestination.name} відкриється на рівні ${route.requiredDevelopmentStage}.</p>`
            : `<div class="route-card"><div><strong>Маршрут до ${routeDestination.name}</strong><small>${route.distanceKmOneWay} км в один бік · ${routeFuelLiters.toFixed(1)} л дизеля (${currency(routeFuelCost)} за каталогом) · запас ${state.fuelStockLiters.toFixed(1)} л</small></div>${state.activeTask?.kind === 'DELIVERY' ? `<span class="inventory-count">У дорозі · ${state.activeTask.quantityTons.toFixed(3)} т</span>` : !freightTruck ? '<span class="panel-copy">Потрібна справна вантажівка M-22.</span>' : !driverHired ? '<span class="panel-copy">Потрібен водій S-04.</span>' : '<span class="panel-copy">Готовий до відправлення.</span>'}</div>
            ${state.batches.filter((batch) => batch.quantityTons > batch.reservedTons).map((batch) => {
              const availableTons = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
              const quantity = Math.min(availableTons, truckPayloadTons);
              const crop = getCrop(batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08');
              return `<div class="batch-row"><div><strong>${crop.name}</strong><small>${availableTons.toFixed(3)} т вільно · до ${truckPayloadTons} т за рейс</small></div><strong>${currency(crop.basePriceUahPerTon * route.marketPriceMultiplier)}/т у пункті призначення</strong><button class="sell-button" data-deliver="${batch.batchId}" data-deliver-quantity="${quantity}" ${!freightTruck || !driverHired || state.activeTask || state.fuelStockLiters < routeFuelLiters ? 'disabled' : ''}>Відправити ${quantity.toFixed(3)} т</button></div>`;
            }).join('') || '<p class="empty-state">Немає вільного зерна для доставки.</p>'}`}
        </section>` : ''}
      <section class="bottom-grid">
        <section class="panel inventory-panel"><div class="panel-heading"><div><p class="eyebrow">СКЛАД FIFO</p><h2>Врожай і запаси</h2></div><span class="inventory-count">${state.batches.filter((batch) => batch.quantityTons > 0).length} партій</span></div>
          <div class="asset-row"><div><strong>Дизельне пальне · SKU-55</strong><small>${state.fuelStockLiters.toFixed(1)} / ${assumptions.fuelStoreCapacityLiters} л · ${currency(getResource('SKU-55').priceUah)}/л</small></div><button class="sell-button" data-buy-fuel="${fuelPurchaseLiters}" ${fuelPurchaseLiters <= 0 || state.balance.UAH < fuelPurchaseCost ? 'disabled' : ''}>${fuelPurchaseLiters > 0 ? `Закупити ${fuelPurchaseLiters.toFixed(3)} л · ${currency(fuelPurchaseCost)}` : 'Бак заповнений'}</button></div>
          ${state.batches.some((batch) => batch.quantityTons > 0) ? state.batches.filter((batch) => batch.quantityTons > 0).map((batch) => {
            const cropId = batch.skuCode === 'SKU-21' ? 'C-03' : 'C-08';
            const crop = getCrop(cropId);
            const availableTons = Number((batch.quantityTons - batch.reservedTons).toFixed(3));
            return `<div class="batch-row"><div><strong>${crop.name}</strong><small>${batch.skuCode} · ${batch.qualityPct}% якості${batch.reservedTons > 0 ? ` · ${batch.reservedTons.toFixed(3)} т у рейсі` : ''}</small></div><strong>${availableTons.toFixed(2)} т вільно</strong><button class="sell-button" data-sell="${batch.batchId}" ${availableTons <= 0 ? 'disabled' : ''}>Продати</button></div>`;
          }).join('') : '<p class="empty-state">Поки що порожньо. Перша партія з’явиться після жнив.</p>'}
        </section>
        <section class="panel log-panel"><div class="panel-heading"><div><p class="eyebrow">ГОСПОДАРСЬКИЙ ЖУРНАЛ</p><h2>Останні події</h2></div></div><div class="event-list">${[...state.eventLog].slice(-4).reverse().map((event) => `<p><span class="event-dot"></span>${event}</p>`).join('')}</div>${notice ? `<p class="notice" role="status">${notice}</p>` : ''}${saveError ? `<p class="error" role="alert">${saveError}</p>` : ''}</section>
      </section>
      <footer class="controls"><div><span class="control-indicator ${state.isPaused ? 'paused' : ''}"></span><span>${state.isPaused ? 'На паузі' : `Симуляція · ${state.timeScale}x`}</span></div><div class="control-actions"><button class="secondary-button next-day-button" data-action="next-day">Наступний день</button><label class="time-scale-label">Швидкість<select class="time-scale-select" data-action="time-scale" aria-label="Швидкість симуляції">${TIME_SCALES.map((scale) => `<option value="${scale}" ${scale === state.timeScale ? 'selected' : ''}>${scale}x</option>`).join('')}</select></label><button class="secondary-button" data-action="pause">${state.isPaused ? 'Продовжити' : 'Пауза'}</button><button class="secondary-button" data-action="save">Зберегти</button></div></footer>
    </main>
    <div class="toast-region" aria-live="polite">${notice}</div>
  `;
  appRoot.innerHTML = renderAppShell(state, gameScreen);
  const navTrack = appRoot.querySelector<HTMLElement>('.bottom-nav-track');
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
      const section = APP_SECTIONS.find((item) => item.id === button.dataset.route);
      if (section) navigateToSection(section.id);
    });
  });

  appRoot.querySelector<HTMLButtonElement>('[data-action="goal"]')?.addEventListener('click', () => {
    if (goal.command) issue(goal.command);
  });
  appRoot.querySelector<HTMLSelectElement>('[data-crop-choice]')?.addEventListener('change', (event) => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (value === 'C-03' || value === 'C-08') {
      selectedCropId = value;
      render();
    }
  });
  appRoot.querySelector<HTMLButtonElement>('[data-action="pause"]')?.addEventListener('click', () => {
    issue({ commandKey: `pause-${state.gameMinute}-${!state.isPaused}`, commandType: 'TOGGLE_PAUSE', payload: { isPaused: !state.isPaused }, issuedAtGameMinute: state.gameMinute });
  });
  appRoot.querySelector<HTMLButtonElement>('[data-action="next-day"]')?.addEventListener('click', () => {
    advanceToNextDay(() => state, (command) => issue(command, false, false));
    void persist();
    render();
  });
  appRoot.querySelector<HTMLSelectElement>('[data-action="time-scale"]')?.addEventListener('change', (event) => {
    const timeScale = Number((event.currentTarget as HTMLSelectElement).value);
    const selectedScale = TIME_SCALES.find((scale) => scale === timeScale);
    if (selectedScale === undefined) return;
    issue({
      commandKey: `time-scale-${state.gameMinute}-${timeScale}`,
      commandType: 'SET_TIME_SCALE',
      payload: { timeScale: selectedScale },
      issuedAtGameMinute: state.gameMinute,
    });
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
        commandKey: `hire-${specialty.id}`,
        commandType: 'HIRE_WORKER',
        payload: { specialtyId: specialty.id, grade },
        issuedAtGameMinute: state.gameMinute,
      });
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
window.addEventListener('hashchange', render);
normalizeInitialRoute();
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
    state.lastRealTimestamp = Date.now();
    notice = `Світ оновлено за час відсутності: ${(offlineMinutes / 60).toFixed(1)} ігрових год.`;
  } else {
    saveError = `Не вдалося виконати офлайн-розрахунок: ${result.code}`;
  }
}
render();
if (!saveDisabled) void persist();

window.setInterval(() => {
  if (state.isPaused) return;
  const previousDate = state.calendarDate;
  const previousStage = state.field.stage;
  const previousTaskId = state.activeTask?.taskId ?? null;
  const previousTaskRemaining = state.activeTask?.remainingMinutes ?? null;
  issue({
    commandKey: `tick-${state.gameMinute}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes: 15 * state.timeScale },
    issuedAtGameMinute: state.gameMinute,
  }, false);
  const clock = getRoot().querySelector<HTMLElement>('[data-clock]');
  const hudClock = getRoot().querySelector<HTMLElement>('[data-hud-clock]');
  const gameClock = `${String(Math.floor((state.gameMinute % 1440) / 60)).padStart(2, '0')}:${String(state.gameMinute % 60).padStart(2, '0')}`;
  if (clock) {
    clock.textContent = `${gameClock} · ${state.isPaused ? 'час зупинено' : 'час іде природно'}`;
  }
  if (hudClock) hudClock.textContent = gameClock;
  const taskChanged = (state.activeTask?.taskId ?? null) !== previousTaskId
    || (state.activeTask?.remainingMinutes ?? null) !== previousTaskRemaining;
  if (state.calendarDate !== previousDate || state.field.stage !== previousStage || taskChanged) render();
}, 12_500);
