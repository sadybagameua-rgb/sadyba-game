import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import type { WorldStateV41 } from './core/types';
import { getFreePort } from './testUtils/freePort';
import { actOnFieldTodo, advanceGameMinutes, closePeriodReport } from './testUtils/stageOE2e';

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
    const cards = [...document.querySelectorAll<HTMLElement>('[data-map-object-card], .panel-sheet')]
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
      if ((await savedState(page))?.batches.some((batch) => batch.quantityTons > batch.reservedTons)) return;
      if (!await actOnFieldTodo(page, 'FIELD-01', 'C-08')) break;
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
      await page.locator('[data-yard-pin]').waitFor();
      await page.locator('.sadyba-next-step[data-loop-step="field:FIELD-01"]').waitFor();
      expect(await page.locator('[data-todo-action="field:FIELD-01"]').first().innerText()).toContain('Орендувати');
      expect(new URL(page.url()).hash).toBe('#/mapa');
      expect(await page.locator('[data-map-object^="field:"]').count()).toBeGreaterThan(0);
      expect(await page.locator('[data-route="dvir"]').count()).toBe(0);
      await page.evaluate(() => { location.hash = '#/dvir'; });
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo');
      await page.evaluate(() => { location.hash = '#/mapa'; });
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
      await checkLayout(page);

      const advice = page.locator('.adviser-bubble [data-adviser-seen]').first();
      if (await advice.count()) await advice.click();
      await page.locator('.mapa-svg[data-map-lod]').waitFor();
      for (let zoom = 0; zoom < 6; zoom += 1) {
        if (await page.locator('.mapa-svg').getAttribute('data-map-lod') !== 'COUNTRY') break;
        await page.getByRole('button', { name: 'Збільшити' }).click();
      }
      const field = page.locator('[data-map-owned-field="FIELD-01"]');
      await field.waitFor({ state: 'visible' });
      await tap(page, field, touch);
      const card = page.locator('[data-map-object-card="FIELD-01"]');
      await card.waitFor({ state: 'visible' });
      expect(await card.innerText()).toContain('Орендувати');
      await card.locator('[data-map-object-primary]').scrollIntoViewIfNeeded();
      expect(await card.locator('[data-map-object-primary]').evaluate((button) => {
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return hit === button || button.contains(hit);
      })).toBe(true);
      const before = await savedState(page);
      await card.locator('[data-map-object-primary]').click();
      await expect.poll(async () => (await savedState(page))?.fields[0]?.tenure).toBe('LEASED');
      expect((await savedState(page))!.balance.UAH).toBeLessThan(before!.balance.UAH);
      await checkLayout(page);
      await card.locator('[data-map-open-field]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/polya');
      await page.goto(`${url}#/mapa`);
      await page.locator('[data-yard-pin]').waitFor();
      await page.getByRole('button', { name: 'Уся країна' }).click();
      const svg = page.locator('.mapa-svg');
      const country = await svg.getAttribute('viewBox');
      await tap(page, page.locator('[data-map-oblast-chip="UA-32"]'), touch);
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(country);
      await page.getByRole('button', { name: 'Уся країна' }).click();
      await expect.poll(() => svg.getAttribute('viewBox')).toBe(country);
      await playUntilHarvest(page);

      await expect.poll(async () => (await savedState(page))?.batches.some((batch) =>
        batch.quantityTons > batch.reservedTons)).toBe(true);
      expect(await page.locator('[data-yard-pin] .mapa-yard-attention').count()).toBeGreaterThan(0);
      const harvested = (await savedState(page))!;
      await tap(page, page.locator('[data-map-oblast-chip="UA-32"]'), touch);
      await expect.poll(() => svg.getAttribute('data-map-lod')).not.toBe('COUNTRY');
      await page.locator('[data-sheet-close="mapa"]').click();
      await tap(page, page.locator('[data-yard-pin]'), touch);
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo');
      await page.locator('[data-sadyba-tab="sklad"]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo/sklad');
      expect(await svg.isVisible()).toBe(true);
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
