import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { createInitialState } from './core/initialState';
import { serializeSave } from './core/save';
import type { WorldStateV41 } from './core/types';
import { getFreePort } from './testUtils/freePort';
import { assumptions } from './core/config';
import { actOnFieldTodo, advanceGameMinutes, closePeriodReport, expandMapStep, revealTodo } from './testUtils/stageOE2e';

const SAVE_V41 = 'sadyba.save.v41';
const GAME_MINUTES_PER_REAL_SECOND = 0.4;
const INITIAL_BALANCE_UAH = assumptions.startBalanceUah;

let server: ViteDevServer;
let browser: Browser;
let url: string;

async function readV41(page: Page): Promise<WorldStateV41 | null> {
  const text = await page.evaluate((key) => localStorage.getItem(key), SAVE_V41);
  return text === null ? null : JSON.parse(text).state as WorldStateV41;
}

async function closeAdvice(page: Page): Promise<void> {
  const close = page.locator('.adviser-bubble [data-adviser-seen]').first();
  if (await close.count()) await close.click();
}

async function assertResponsive(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('.sadyba-next-step');
    const rect = card?.getBoundingClientRect();
    const buttons = [...(card?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
      .filter((button) => button.getClientRects().length > 0 && getComputedStyle(button).visibility !== 'hidden')
      .map((button) => ({ label: button.getAttribute('aria-label') ?? button.textContent, width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height }));
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      card: rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null,
      buttons,
    };
  });
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width);
  expect(metrics.card).not.toBeNull();
  expect(metrics.card!.left).toBeGreaterThanOrEqual(0);
  expect(metrics.card!.right).toBeLessThanOrEqual(metrics.width);
  expect(metrics.card!.top).toBeGreaterThanOrEqual(0);
  expect(metrics.card!.bottom).toBeLessThanOrEqual(metrics.height);
  expect(metrics.buttons.length).toBeGreaterThan(0);
  expect(metrics.buttons.filter((button) => button.width < 44 || button.height < 44)).toEqual([]);
  expect(await page.locator('[data-skip]').count()).toBe(0);
  const buttonLabels = await page.locator('button').allTextContents();
  expect(buttonLabels.some((label) => label.includes('⏩') || label.includes('Перемотати'))).toBe(false);
}

async function performAvailableAction(page: Page): Promise<boolean> {
  await closeAdvice(page);
  return actOnFieldTodo(page, 'FIELD-01', 'C-08');
}

async function advanceOneGameDay(page: Page): Promise<void> {
  await advanceGameMinutes(page, 1440);
  await closePeriodReport(page);
}

async function playUntilCycleSummary(page: Page): Promise<void> {
  for (let day = 0; day < 250; day += 1) {
    for (let action = 0; action < 20; action += 1) {
      if (await page.locator('[data-sheet="cycle-summary"]').count()) return;
      if (!await performAvailableAction(page)) break;
      await assertResponsive(page);
    }
    if (await page.locator('[data-sheet="cycle-summary"]').count()) return;
    await advanceOneGameDay(page);
    await page.locator('.sadyba-next-step').waitFor();
    await assertResponsive(page);
  }
  throw new Error('FIRST_CYCLE_NOT_COMPLETED_WITHIN_250_DAYS');
}

function viewportCases() {
  return [
    { name: 'mobile landscape', width: 852, height: 393, isMobile: true, hasTouch: true },
    { name: 'desktop', width: 1280, height: 800, isMobile: false, hasTouch: false },
  ] as const;
}

async function newGamePage(options: ReturnType<typeof viewportCases>[number]): Promise<Page> {
  const page = await browser.newPage({
    viewport: { width: options.width, height: options.height },
    isMobile: options.isMobile,
    hasTouch: options.hasTouch,
  });
  await page.clock.install();
  await page.goto(url);
  await page.locator('[data-start-screen]').waitFor();
  await page.locator('[data-start-oblast="UA-32"]').click();
  await page.locator('[data-action="start-game"]').click();
  await expandMapStep(page);
  await page.locator('.sadyba-next-step[data-loop-step="field:FIELD-01"]').waitFor();
  expect(await page.locator('[data-todo-action="field:FIELD-01"]').first().innerText()).toContain('Орендувати');
  await closeAdvice(page);
  return page;
}

async function growingV39Save(lastRealTimestamp: number): Promise<string> {
  const state = createInitialState();
  state.field = {
    ...state.field,
    leased: true,
    soilAnalyzed: true,
    cropId: 'C-08',
    stage: 'GROWING',
    progressPct: 8,
    growthRemainingMinutes: 30_000,
  };
  state.lastRealTimestamp = lastRealTimestamp;
  return serializeSave(state);
}

describe('перша повна петля v40', () => {
  beforeAll(async () => {
    const port = await getFreePort();
    server = await createServer({
      configFile: 'vite.config.ts',
      logLevel: 'silent',
      server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('VITE_ADDRESS_MISSING');
    url = `http://127.0.0.1:${address.port}/sadyba-game/`;
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      headless: true,
      args: ['--no-sandbox'],
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it.each(viewportCases())('проходить повну петлю на $name', async (viewport) => {
    const page = await newGamePage(viewport);
    try {
      expect(new URL(page.url()).hash).toBe('#/mapa');
      let firstThirtyMinuteActions = 0;
      await page.locator('.sadyba-next-step[data-loop-step="field:FIELD-01"] [data-todo-action="field:FIELD-01"]').click();
      firstThirtyMinuteActions += 1;
      await expect.poll(async () => (await readV41(page))?.fields[0]?.tenure).toBe('LEASED');
      expect(await page.locator('[data-todo-action="field:FIELD-01"]').first().innerText()).toContain('аналіз');
      await page.locator('[data-todo-action="field:FIELD-01"]').first().click();
      firstThirtyMinuteActions += 1;
      await expect.poll(async () => (await readV41(page))?.activeTasks.some((task) =>
        'targetFieldId' in task && task.targetFieldId === 'FIELD-01' && task.kind === 'SOIL_ANALYSIS')).toBe(true);
      await page.clock.fastForward(30 / GAME_MINUTES_PER_REAL_SECOND * 1000);

      const afterFirstThirtyMinutes = await readV41(page);
      expect(firstThirtyMinuteActions).toBeLessThanOrEqual(12);
      expect(afterFirstThirtyMinutes?.fields[0]?.tenure).toBe('LEASED');
      expect(afterFirstThirtyMinutes?.fields[0]?.soilAnalyzed).toBe(false);
      expect(afterFirstThirtyMinutes?.activeTasks.some((task) =>
        'targetFieldId' in task && task.targetFieldId === 'FIELD-01' && task.kind === 'SOIL_ANALYSIS')).toBe(true);
      expect(await page.locator('.sadyba-next-step [data-next-event]').count()).toBeGreaterThan(0);
      await assertResponsive(page);

      await playUntilCycleSummary(page);
      await expect.poll(async () => (await readV41(page))?.cycleHistory.length).toBe(1);
      const report = await readV41(page);
      expect(await page.locator('[data-sheet="cycle-summary"]').isVisible()).toBe(true);
      expect(await page.locator('[data-sheet="cycle-summary"]').textContent()).toContain('Прибуток');
      expect(report?.cycleHistory).toHaveLength(1);
      expect(report?.cycleHistory[0]?.cropId).toBe('C-08');
      expect(report?.cycleHistory[0]?.revenueUah).toBeGreaterThan(0);
      expect(report?.cycleHistory[0]?.harvestedTons).toBeGreaterThan(0);
      const expenses = report!.ledger.filter((entry) => entry.currency === 'UAH' && entry.kind === 'EXPENSE')
        .reduce((sum, entry) => sum + entry.amount, 0);
      const income = report!.ledger.filter((entry) => entry.currency === 'UAH' && entry.kind === 'INCOME')
        .reduce((sum, entry) => sum + entry.amount, 0);
      expect(report!.balance.UAH).toBeCloseTo(INITIAL_BALANCE_UAH - expenses + income, 2);

      await page.locator('[data-sheet-close="cycle-summary"]').click();
      await revealTodo(page, 'goal:second-field');
      expect(await page.locator('[data-todo-action="goal:second-field"]').first().innerText()).toContain('Орендувати');
      await assertResponsive(page);
    } finally {
      await page.close();
    }
  }, 240_000);

  it('показує офлайн-прогрес після трьох реальних годин', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const save = await growingV39Save(Date.now() - 3 * 60 * 60 * 1000);
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(url);
      await page.locator('#weekly-summary-sheet').waitFor();
      expect(await page.locator('#weekly-summary-sheet').textContent()).toContain('Поки вас не було');
      const state = await readV41(page);
      expect(state?.fields[0]?.progressPct).toBeGreaterThan(8);
      expect(state?.gameMinute).toBeGreaterThanOrEqual(3 * 1440);
    } finally {
      await page.close();
    }
  }, 30_000);

  it('зберігає результат 72 ігрових діб відсутності', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const state = { ...createInitialState(42, 'UA-32'), lastRealTimestamp: Date.now() - 72 * 3_600_000 };
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), await serializeSave(state));
      await page.goto(url);
      await expect.poll(async () => (await readV41(page))?.gameMinute, { timeout: 60_000 }).toBeGreaterThanOrEqual(72 * 1440);
      expect(await page.evaluate((key) => localStorage.getItem(key) !== null, SAVE_V41)).toBe(true);
    } finally { await page.close(); }
  }, 90_000);

  it('мігрує сейв v39 із посівом у v40', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const save = await growingV39Save(Date.now());
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(url);
      await expandMapStep(page);
      await page.locator('.sadyba-next-step').waitFor();
      await expect.poll(async () => (await readV41(page))?.schemaVersion).toBe(41);
      const state = await readV41(page);
      expect(state?.schemaVersion).toBe(41);
      expect(state?.fields[0]?.cropId).toBe('C-08');
      expect(state?.fields[0]?.stage).toBe('GROWING');
      expect(await page.evaluate((key) => localStorage.getItem(key) !== null, SAVE_V41)).toBe(true);
    } finally {
      await page.close();
    }
  }, 30_000);
});
