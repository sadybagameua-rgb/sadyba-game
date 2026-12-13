import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { createInitialStateV40 } from '../core/initialStateV40';
import { dateForGameMinute } from '../core/calendar';
import { projectV40ToV39 } from '../core/saveV40Migration';
import { makeWorker } from '../testUtils/workerFixture';
import { renderHospodarstvoPanel } from './panels/hospodarstvo/HospodarstvoPanel';
import { renderPolyaPanel } from './panels/polya/PolyaPanel';
import { renderCropForecast } from './panels/polya/renderCropForecast';
import { renderCycleSummary } from './panels/cycle/renderCycleSummary';
import { renderTekhnikaPanel } from './panels/sections/TekhnikaPanel';
import { renderPratsivnykyPanel } from './panels/sections/PratsivnykyPanel';
import { renderBazarPanel } from './panels/sections/BazarPanel';
import { renderJournalSheet } from './panels/journal/JournalSheet';
import { renderSettingsSheet } from './panels/settings/SettingsDialog';
import { renderPlotFieldOverview, renderPlotPrimary } from './panels/mapa/plot/PlotScreen';
import { renderAdviserBubble } from './components/AdviserBubble';
import { renderToast } from './components/Toast';
import { selectFleet, selectMachineOffers } from './selectors/fleet';
import { selectHireOffers, selectStaff } from './selectors/staff';
import { selectMarket } from './selectors/market';
import { selectPriceChart } from './selectors/marketChart';
import { selectCycleReport } from './selectors/cycleReport';
import { selectNextExpansion } from './selectors/nextExpansion';
import { HOSPODARSTVO_TABS } from './router';
import { migrateToV41 } from '../core/saveV41Migration';
import { selectTodo } from './selectors/todo';
import { renderTodoNextStep } from './components/TodoList';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true, args: ['--no-sandbox'],
  });
});
afterAll(async () => { await browser?.close(); });

function frames(): { name: string; html: string }[] {
  const stateV40 = createInitialStateV40();
  stateV40.gameMinute = 3000;
  stateV40.calendarDate = dateForGameMinute(3000);
  stateV40.balance.UAH = 0;
  const field = stateV40.fields[0];
  if (!field) throw new Error('FIXTURE_FIELD_MISSING');
  field.tenure = 'LEASED';
  field.leaseUntilMinute = 500000;
  field.soilAnalyzed = true;
  field.previousCropId = 'C-08';
  field.cycle.no = 2;
  field.cycle.openedAtMinute = 3000;
  stateV40.machines.push({ unitId: 'UNIT-1', modelId: 'M-06', conditionPct: 80, engineHours: 300, hoursSinceTo250: 300 });
  stateV40.workers.push(makeWorker({ workerId: 'WRK-1', specialtyId: 'S-02' }));
  stateV40.batches.push({ batchId: 'BATCH-1-C-08', skuCode: 'SKU-26', quantityTons: 20, reservedTons: 0,
    moisturePct: 12, qualityPct: 95, harvestedAtMinute: 1000, expiresAtMinute: 100000, storageId: 'ST-LOCAL', cycleRef: 'FIELD-01#1' });
  stateV40.eggBatches.push({ batchId: 'BATCH-EGG-1', quantityThousands: 1, harvestedAtMinute: 1000, expiresAtMinute: 5000 });
  stateV40.processedBatches.push({ batchId: 'BATCH-OIL-1', skuCode: 'SKU-74', quantityTons: 5, createdAtMinute: 1000 });
  stateV40.cycleHistory.push({ fieldId: 'FIELD-01', cycleNo: 1, cropId: 'C-08', areaHa: 20,
    sownAtMinute: 0, harvestedAtMinute: 1000,
    costs: { RENT: 100, SOIL: 200, SEED: 300, FERTILIZER: 400, HERBICIDE: 500, SERVICES: 600, FUEL: 0 },
    harvestedTons: 20, soldTons: 0, revenueUah: 0,
    factors: { water: 0.9, nutrients: 1, weeds: 1, frost: 1, late: 1 } });
  stateV40.eventLog.push('2026-03-02 08:00 — FIELD-01 · BATCH-1-C-08 · SKU-74 · UNIT-1 · WRK-1 · до 2026-03-12.');
  stateV40.ledger.push({ key: 'sale', minute: 1000, kind: 'INCOME', currency: 'UAH', amount: 100,
    description: 'Продаж партії BATCH-1-C-08', targetFieldId: 'FIELD-01' });
  const state = projectV40ToV39(stateV40);
  const todos = selectTodo(migrateToV41(stateV40));
  const report = selectCycleReport(stateV40, 'FIELD-01', 1);
  if (!report) throw new Error('FIXTURE_REPORT_MISSING');
  const result = [
    ...HOSPODARSTVO_TABS.map((tab) => ({ name: `Господарство · ${tab.label}`,
      html: renderHospodarstvoPanel(state, tab.id, 'C-08', 'full', stateV40, false, 'FIELD-01', todos) })),
    ...['#/polya', '#/polya/stan', '#/polya/roboty', '#/polya/istoriya'].map((hash) => ({
      name: hash, html: renderPolyaPanel(state, hash, 'FIELD-01', { stateV40 }, 'full'),
    })),
    { name: 'Прогноз', html: renderCropForecast(stateV40, 'FIELD-01') },
    { name: 'Підсумок', html: renderCycleSummary(report, selectNextExpansion(stateV40)) },
    { name: 'Вкладка поля', html: renderPlotPrimary(stateV40, 'FIELD-01') + renderPlotFieldOverview(stateV40, 'FIELD-01') },
    { name: 'Черга справ', html: renderTodoNextStep(todos, 'Наступна подія', true, true) },
    { name: 'Техніка', html: renderTekhnikaPanel(selectFleet(state), selectMachineOffers(state), state,
      { selectedUnitId: 'UNIT-1', viewerOpen: false, confirm: null }, '#/tekhnika') },
    { name: 'Магазин', html: renderTekhnikaPanel(selectFleet(state), selectMachineOffers(state), state,
      { selectedUnitId: null, viewerOpen: false, confirm: null }, '#/tekhnika/kupivlia') },
    ...['#/pratsivnyky', '#/pratsivnyky/naimannia'].map((hash) => ({ name: hash,
      html: renderPratsivnykyPanel(selectStaff(state), selectHireOffers(state, {}), state,
        { selectedWorkerId: 'WRK-1', confirmWorkerId: null, confirmTrainWorkerId: null, grades: {} }, hash) })),
    { name: 'Базар', html: renderBazarPanel(selectMarket(state), selectPriceChart(state, 'C-08', 30), { selectedId: 'C-08', range: 30 }) },
    { name: 'Журнал', html: renderJournalSheet(state) },
    { name: 'Налаштування', html: renderSettingsSheet('', 'unavailable') },
    { name: 'Радник', html: renderAdviserBubble({ id: 'tip', text: 'Підготуйте насіння до сівби.', why: 'Насіння потрібне для сівби.', ifNot: 'Сівба не почнеться.' }) },
    { name: 'Тост', html: renderToast({ id: 'toast', kind: 'info',
      text: 'FIELD-01 · BATCH-1-C-08 · SKU-74 · 2026-03-02.', autoDismissMs: 4000 }) },
  ];
  state.processingPlantOwned = true;
  result.push({ name: 'Переробка з партією', html: renderHospodarstvoPanel(state, 'pererobka', 'C-08', 'full', stateV40) });
  state.poultryHouseOwned = true;
  result.push({ name: 'Тварини з пташником', html: renderHospodarstvoPanel(state, 'tvaryny', 'C-08', 'full', stateV40) });
  return result;
}

describe('сторож видимого тексту', () => {
  it('не показує службових даних і пов’язує заблоковані кнопки з причиною', async () => {
    const page = await browser.newPage();
    try {
      for (const frame of frames()) {
        await page.setContent(`<style>.sr-only,[hidden]{display:none}</style>${frame.html}`);
        const result = await page.evaluate(() => {
          const visible = (element: HTMLElement) => element.getClientRects().length > 0
            && getComputedStyle(element).visibility !== 'hidden' && !element.closest('[hidden],.sr-only');
          const elements = [...document.querySelectorAll<HTMLElement>('*')].filter(visible);
          const text = [document.body.innerText, ...elements.flatMap((element) =>
            [element.getAttribute('aria-label'), element.getAttribute('title')].filter((value): value is string => value !== null))].join('\n');
          const missingReasons = elements.filter((element) => element instanceof HTMLButtonElement && element.disabled)
            .filter((button) => {
              const ids = button.getAttribute('aria-describedby')?.split(/\s+/) ?? [];
              return !ids.some((id) => {
                const reason = document.getElementById(id);
                return reason && visible(reason) && reason.innerText.trim();
              });
            }).map((button) => button.innerText);
          return { text, missingReasons };
        });
        expect(result.text, frame.name).not.toMatch(/\b(?:BATCH|FIELD|PARCEL|SKU|UNIT|WRK|OBL|MKT|FERT|SEED|INS|ST|C|M|S)-[A-Z0-9-]+/);
        expect(result.text, frame.name).not.toMatch(/\d{4}-\d{2}-\d{2}|ASSUMPTION|undefined|NaN|\[object/);
        expect(result.text, frame.name).not.toMatch(/\b[A-Z][A-Z_]{5,}\b/);
        expect(result.missingReasons, frame.name).toEqual([]);
      }
    } finally { await page.close(); }
  });
});
