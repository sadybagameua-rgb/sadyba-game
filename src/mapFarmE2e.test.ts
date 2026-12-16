import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import type { WorldStateV41 } from './core/types';
import { getFreePort } from './testUtils/freePort';
import { selectFieldCatalog } from './core/data/fieldCatalog/selectFieldCatalog';
import { selectStartParcelId } from './core/parcels';
import { selectTodo } from './ui/selectors/todo';
import { advanceGameMinutes, closePeriodReport } from './testUtils/stageOE2e';

let server: ViteDevServer;
let browser: Browser;
let url: string;

async function savedState(page: Page): Promise<WorldStateV41 | null> {
  const text = await page.evaluate(() => localStorage.getItem('sadyba.save.v41'));
  return text ? JSON.parse(text).state as WorldStateV41 : null;
}

async function tap(page: Page, target: Locator, touch: boolean): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error('MAP_E2E_TARGET_NOT_VISIBLE');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function checkLayout(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => {
    const visible = (element: HTMLElement): boolean => {
      const style = getComputedStyle(element);
      return style.display !== 'none' && style.visibility !== 'hidden'
        && element.getBoundingClientRect().width > 0;
    };
    const cards = [...document.querySelectorAll<HTMLElement>('.plot-screen, .panel-sheet')]
      .filter(visible);
    return {
      width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth,
      cards: cards.map((card) => {
        const rect = card.getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      }),
      buttons: cards.flatMap((card) => [...card.querySelectorAll<HTMLButtonElement>('button')]
        .filter(visible).map((button) => {
          const rect = button.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        })),
      text: document.body.innerText,
    };
  });
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width);
  for (const card of metrics.cards) {
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.top).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(metrics.width);
    expect(card.bottom).toBeLessThanOrEqual(metrics.height);
  }
  for (const button of metrics.buttons) {
    expect(button.width).toBeGreaterThanOrEqual(44);
    expect(button.height).toBeGreaterThanOrEqual(44);
  }
  expect(metrics.text).not.toMatch(/\b(?:ASSUMPTION|FIELD-01|WEATHER_BLOCKED)\b|\b\d{4}-\d{2}-\d{2}\b/);
}

async function playUntilHarvest(page: Page): Promise<void> {
  for (let day = 0; day < 250; day += 1) {
    for (let action = 0; action < 20; action += 1) {
      const state = await savedState(page);
      if (!state) throw new Error('MAP_E2E_SAVE_MISSING');
      if (state.batches.some((batch) => batch.quantityTons > batch.reservedTons)) return;
      const todo = selectTodo(state).find((item) => item.kind === 'FIELD' && item.mapTarget?.fieldId === 'FIELD-01');
      if (!todo || !todo.primary.enabled) break;
      const goal = page.locator(`[data-todo-action="${todo.id}"]`).first();
      if (!await goal.isVisible()) {
        const more = page.locator('[data-todo-expand]');
        if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
      }
      const crop = page.locator('[data-todo-crop][data-todo-field="FIELD-01"]');
      const before = state.processedCommandKeys.length;
      if (await crop.count()) await crop.selectOption('C-08');
      else await goal.click();
      await expect.poll(async () => (await savedState(page))?.processedCommandKeys.length).toBeGreaterThan(before);
      await checkLayout(page);
    }
    await advanceGameMinutes(page, 1440);
    await closePeriodReport(page);
    await page.locator('.sadyba-next-step').waitFor();
    await checkLayout(page);
  }
  throw new Error('MAP_E2E_HARVEST_NOT_REACHED');
}

describe('мапа, поле та продаж урожаю', () => {
  beforeAll(async () => {
    server = await createServer({
      configFile: 'vite.config.ts', logLevel: 'silent',
      server: { host: '127.0.0.1', port: await getFreePort(), strictPort: true, hmr: false },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('VITE_ADDRESS_MISSING');
    url = `http://127.0.0.1:${address.port}/sadyba-game/`;
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      headless: true, args: ['--no-sandbox'],
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it.each([
    { name: 'телефон', width: 852, height: 393, touch: true },
    { name: 'комп’ютер', width: 1280, height: 800, touch: false },
  ])('проходить шлях на $name', async ({ width, height, touch }) => {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    try {
      await page.clock.install();
      await page.goto(url);
      await page.locator('[data-start-oblast="UA-32"]').click();
      await page.locator('[data-action="start-game"]').click();
      await page.locator('.mapa-svg').waitFor();
      await page.locator('[data-map-step-toggle]').click();
      await page.locator('.sadyba-next-step[data-loop-step="field:FIELD-01"]').waitFor();
      expect(await page.locator('[data-todo-action="field:FIELD-01"]').first().innerText()).toContain('Орендувати');
      expect(new URL(page.url()).hash).toBe('#/mapa');
      expect(await page.locator('[data-country-badges] .country-badge').count()).toBeGreaterThan(0);
      expect(await page.locator('[data-route="dvir"]').count()).toBe(0);
      await page.evaluate(() => { location.hash = '#/dvir'; });
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo');
      await page.evaluate(() => { location.hash = '#/mapa'; });
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
      await checkLayout(page);

      const advice = page.locator('.adviser-bubble [data-adviser-seen]').first();
      if (await advice.count()) await advice.click();
      await page.locator('[data-country-region="UA-32"]').focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-region-screen="UA-32"]').waitFor();
      const state = await savedState(page);
      if (!state) throw new Error('MAP_E2E_SAVE_MISSING');
      const parcelId = selectStartParcelId(selectFieldCatalog(state), 'UA-32');
      if (!parcelId) throw new Error('MAP_E2E_START_PARCEL_MISSING');
      const field = page.locator(`[data-open-region-plot="${parcelId}"]`);
      await field.focus();
      await page.keyboard.press('Enter');
      const card = page.locator('.plot-screen');
      await card.waitFor({ state: 'visible' });
      expect(await card.innerText()).toContain('Орендувати');
      await card.locator('[data-plot-primary]').scrollIntoViewIfNeeded();
      expect(await card.locator('[data-plot-primary]').evaluate((button) => {
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return hit === button || button.contains(hit);
      })).toBe(true);
      const before = await savedState(page);
      await card.locator('[data-plot-primary]').click();
      await expect.poll(async () => (await savedState(page))?.fields[0]?.tenure).toBe('LEASED');
      expect((await savedState(page))!.balance.UAH).toBeLessThan(before!.balance.UAH);
      await checkLayout(page);
      await card.locator('[data-plot-tab="roboty"]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toContain('/roboty');
      await page.locator('[data-plot-back]').click();
      await page.locator('[data-region-screen="UA-32"]').waitFor();
      await tap(page, page.locator('[data-region-back]').first(), touch);
      await page.locator('.mapa-svg').waitFor();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
      await playUntilHarvest(page);

      await expect.poll(async () => (await savedState(page))?.batches.some((batch) =>
        batch.quantityTons > batch.reservedTons)).toBe(true);
      await expect.poll(() => page.locator('[data-map-control="yard"]').getAttribute('aria-label')).toContain('Є непроданий урожай');
      expect(await page.locator('[data-map-control="yard"]').innerText()).toMatch(/Господарство · [1-9]/);
      const harvested = (await savedState(page))!;
      await tap(page, page.locator('[data-map-control="yard"]'), touch);
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo');
      await page.locator('[data-sadyba-tab="sklad"]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo/sklad');
      expect(await page.locator('.mapa-svg').isVisible()).toBe(true);
      await checkLayout(page);
      await page.locator('[data-sell]').first().click();
      await expect.poll(async () => (await savedState(page))?.balance.UAH).toBeGreaterThan(harvested.balance.UAH);
      const sold = (await savedState(page))!;
      expect(sold.batches.reduce((sum, batch) => sum + batch.quantityTons, 0))
        .toBeLessThan(harvested.batches.reduce((sum, batch) => sum + batch.quantityTons, 0));
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 240_000);
});
