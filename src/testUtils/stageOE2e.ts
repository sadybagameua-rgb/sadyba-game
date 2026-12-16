import { expect } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { getFreePort } from './freePort';
import { serializeSaveV41 } from '../core/save';
import type { WorldStateV41 } from '../core/types';
import { GAME_MINUTES_PER_REAL_SECOND } from '../ui/gameClock';
import { selectTodo } from '../ui/selectors/todo';

export const viewportCases = [
  { name: 'phone', width: 852, height: 393, isMobile: true, hasTouch: true },
  { name: 'desktop', width: 1280, height: 800, isMobile: false, hasTouch: false },
] as const;
export interface StageHarness { browser: Browser; server: ViteDevServer; url: string }

export async function startStageHarness(): Promise<StageHarness> {
  const server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent',
    server: { host: '127.0.0.1', port: await getFreePort(), strictPort: true, hmr: false } });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('VITE_ADDRESS_MISSING');
  try {
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      headless: true, args: ['--no-sandbox'] });
    return { browser, server, url: `http://127.0.0.1:${address.port}/sadyba-game/` };
  } catch (error: unknown) { await server.close(); throw error; }
}

export async function stagePage(harness: StageHarness, viewport: typeof viewportCases[number]): Promise<Page> {
  const page = await harness.browser.newPage({ viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.isMobile, hasTouch: viewport.hasTouch, acceptDownloads: true });
  await page.clock.install();
  await page.goto(harness.url);
  return page;
}

export async function readStageSave(page: Page): Promise<WorldStateV41> {
  const text = await page.evaluate(() => localStorage.getItem('sadyba.save.v41'));
  if (!text) throw new Error('V41_SAVE_MISSING');
  return (JSON.parse(text) as { state: WorldStateV41 }).state;
}

export async function loadFixture(page: Page, state: WorldStateV41, offlineDays = 0): Promise<void> {
  const next = structuredClone(state);
  next.lastRealTimestamp = await page.evaluate(() => Date.now()) - offlineDays * 1440 / GAME_MINUTES_PER_REAL_SECOND * 1000;
  const text = await serializeSaveV41(next);
  await page.evaluate((text) => {
    localStorage.setItem('sadyba.save.v41', text);
    localStorage.removeItem('sadyba.save.v41.backup');
    sessionStorage.clear(); history.replaceState(null, '', '#/mapa');
  }, text);
  await page.reload();
  await page.locator('#mapa-panel').waitFor();
  await expect.poll(() => readStageSave(page).then((state) => state.gameMinute)).toBe(next.gameMinute + offlineDays * 1440);
}

export async function advanceGameMinutes(page: Page, minutes: number): Promise<void> {
  let remaining = Math.floor(minutes / 15) * 15;
  while (remaining > 0) {
    const step = Math.min(1410, remaining);
    const before = (await readStageSave(page)).gameMinute;
    await page.clock.fastForward(step / GAME_MINUTES_PER_REAL_SECOND * 1000 + 1_000);
    await expect.poll(() => readStageSave(page).then((state) => state.gameMinute)).toBeGreaterThanOrEqual(before + step);
    remaining -= step;
  }
}

export async function goMap(page: Page): Promise<void> {
  await page.evaluate(() => { location.hash = '#/mapa'; });
  await page.locator('#mapa-panel').waitFor();
}

export async function openSettings(page: Page): Promise<void> {
  if (!await page.locator('[data-action="open-settings"]:visible').count()) await page.locator('[data-nav-more]').click();
  await page.locator('[data-action="open-settings"]:visible').first().click();
  await page.locator('[data-transfer-file]').waitFor();
}

export async function revealTodo(page: Page, id: string): Promise<void> {
  await expandMapStep(page);
  const button = page.locator(`[data-todo-action="${id}"]`).first();
  if (!await button.isVisible()) {
    const more = page.locator('[data-todo-expand]');
    if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  }
  await button.waitFor({ state: 'visible' });
}

export async function expandMapStep(page: Page): Promise<void> {
  const toggle = page.locator('[data-map-step-toggle]');
  await toggle.waitFor({ state: 'visible' });
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
}

export async function closePeriodReport(page: Page): Promise<void> {
  const overlay = page.locator('.weekly-report-overlay');
  if (!await overlay.count()) return;
  const close = overlay.locator('[data-action="close-period-report"]');
  await close.waitFor({ state: 'visible' });
  await close.click();
}

export async function actOnFieldTodo(page: Page, fieldId: string, cropId: 'C-03' | 'C-08'): Promise<boolean> {
  await closePeriodReport(page);
  const state = await readStageSave(page);
  const risk = state.riskEvents.filter((item) => item.resolvedOptionId === null)
    .sort((a, b) => (a.deadlineMinute ?? Infinity) - (b.deadlineMinute ?? Infinity) || a.eventId.localeCompare(b.eventId))[0];
  if (risk) {
    const card = page.locator('.risk-card').first();
    if (await page.locator('[data-risk-open]').isVisible()) await page.locator('[data-risk-open]').click();
    await card.waitFor({ state: 'visible' });
    const preferred = card.locator(`[data-risk-option="${risk.defaultOptionId}"]`);
    const choice = await preferred.count() && await preferred.isEnabled()
      ? preferred : card.locator('[data-risk-option]:not(:disabled)').first();
    await choice.click();
    await expect.poll(() => readStageSave(page).then((next) =>
      next.riskEvents.find((event) => event.eventId === risk.eventId)?.resolvedOptionId)).not.toBeNull();
    return true;
  }
  const item = selectTodo(state).find((todo) => todo.kind === 'FIELD' && todo.mapTarget?.fieldId === fieldId);
  if (!item || !item.primary.enabled) return false;
  await revealTodo(page, item.id);
  const crop = page.locator(`[data-todo-crop][data-todo-field="${fieldId}"]`);
  if (await crop.isVisible()) await crop.selectOption(cropId);
  else await page.locator(`[data-todo-action="${item.id}"]`).first().click();
  await expect.poll(() => readStageSave(page).then((next) => next.processedCommandKeys.length))
    .toBeGreaterThan(state.processedCommandKeys.length);
  return true;
}

export async function assertStageUI(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const visible = (element: HTMLElement) => element.getClientRects().length > 0 && !element.closest('.sr-only,[hidden]')
      && getComputedStyle(element).visibility !== 'hidden';
    const rectOf = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
    };
    const cards = [...document.querySelectorAll<HTMLElement>('.map-next-step,.risk-card,.panel-sheet')].filter(visible).map(rectOf);
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('button')].filter(visible);
    return { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      cards, buttons: buttons.map(rectOf), text: document.body.innerText,
      unexplained: buttons.filter((button) => button.disabled && !button.getAttribute('aria-busy'))
        .filter((button) => !(button.getAttribute('aria-describedby') ?? '').split(' ')
          .some((id) => Boolean(document.getElementById(id)?.textContent?.trim()))).map((button) => button.textContent) };
  });
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width);
  for (const rect of metrics.cards) {
    expect(rect.left).toBeGreaterThanOrEqual(0); expect(rect.top).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(metrics.width); expect(rect.bottom).toBeLessThanOrEqual(metrics.height);
  }
  for (const rect of metrics.buttons) {
    expect(rect.width).toBeGreaterThanOrEqual(44); expect(rect.height).toBeGreaterThanOrEqual(44);
  }
  expect(metrics.unexplained).toEqual([]);
  expect(metrics.text).not.toMatch(/\b(?:FIELD|BATCH|SKU|PARCEL|UNIT|WRK|INSECT|M|S|C|UA)-[A-Z0-9-]+\b|ASSUMPTION|\b\d{4}-\d{2}-\d{2}\b/);
}
