import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { createInitialState } from './core/initialState';
import { serializeSave } from './core/save';
import counts from './data/fields/counts.json';
import { ukraineOblasts } from './data/geo/schema';
import { getFreePort } from './testUtils/freePort';
import { formatFieldCount } from './ui/format';
import { projectMap } from './ui/panels/mapa/projection';
import { hitTestRegion } from './ui/selectors/mapRegions';

let server: ViteDevServer;
let browser: Browser;
let url: string;
const regions = projectMap(ukraineOblasts.features, []).regions;

async function clickRegion(page: Page, id: string): Promise<void> {
  const region = regions.find((item) => item.id === id);
  if (!region) throw new Error(`MAP_REGION_UNKNOWN:${id}`);
  const candidates: { x: number; y: number; distance: number }[] = [];
  for (let x = region.bounds.minX; x <= region.bounds.maxX; x += 2) {
    for (let y = region.bounds.minY; y <= region.bounds.maxY; y += 2) {
      if (hitTestRegion(regions, x, y) === id) {
        candidates.push({ x, y, distance: Math.hypot(x - region.label[0], y - region.label[1]) });
      }
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  const point = candidates[0];
  if (!point) throw new Error(`MAP_REGION_NO_POINT:${id}`);
  const svg = page.locator('.mapa-svg');
  await svg.scrollIntoViewIfNeeded();
  const screen = await svg.evaluate((element, world) => {
    const map = element as SVGSVGElement;
    const matrix = map.getScreenCTM();
    if (!matrix) throw new Error('MAP_SCREEN_MATRIX_MISSING');
    return new DOMPoint(world.x, world.y).matrixTransform(matrix).toJSON() as { x: number; y: number };
  }, point);
  await page.mouse.click(screen.x, screen.y);
}

describe('інтерактивна мапа', () => {
  beforeAll(async () => {
    const port = await getFreePort();
    server = await createServer({
      configFile: 'vite.config.ts', logLevel: 'silent',
      server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
    });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('VITE_ADDRESS_MISSING');
    url = `http://127.0.0.1:${address.port}/sadyba-game/`;
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      headless: true, args: ['--no-sandbox'],
    });
  });

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('вибирає області, зберігає вибір під час панорамування і підтримує масштаб', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v37', value), save);
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor();
      const svg = page.locator('.mapa-svg');
      const details = page.locator('.mapa-details');
      const initialBox = await svg.getAttribute('viewBox');
      expect(await page.locator('[data-start="true"]').count()).toBe(1);
      expect(await page.locator('[data-region="UA-05"]').getAttribute('data-start')).toBe('true');
      expect(await page.locator('[data-region="UA-05"]').getAttribute('aria-label')).toBe(`${counts['UA-05'].name}, стартова область`);
      await clickRegion(page, 'UA-05');
      await expect.poll(() => details.innerText()).toContain(counts['UA-05'].name);
      expect(await details.innerText()).toContain(formatFieldCount(counts['UA-05'].totalFields));
      expect(await details.innerText()).toContain('Стартова область');
      await clickRegion(page, 'UA-46');
      await expect.poll(() => details.innerText()).toContain(counts['UA-46'].name);
      expect(await details.innerText()).not.toContain('Стартова область');
      await page.locator('[data-region="UA-05"]').focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => details.innerText()).toContain(counts['UA-05'].name);
      await page.getByRole('button', { name: 'Збільшити' }).click();
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(initialBox);
      const zoomedBox = await svg.getAttribute('viewBox');
      const bounds = await svg.boundingBox();
      if (!bounds) throw new Error('MAP_BOUNDS_MISSING');
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width / 2 - 30, bounds.y + bounds.height / 2 - 20);
      await page.mouse.up();
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(zoomedBox);
      expect(await details.innerText()).toContain(counts['UA-05'].name);
      const beforeWheel = await svg.getAttribute('viewBox');
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -120);
      await page.keyboard.up('Control');
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(beforeWheel);
      await page.getByRole('button', { name: 'Уся мапа' }).click();
      await expect.poll(() => svg.getAttribute('viewBox')).toBe(initialBox);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it('продовжує перетягування після повторного рендеру', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v37', value), save);
      await page.goto(`${url}#/mapa`);
      const svg = page.locator('.mapa-svg');
      await svg.waitFor();
      const initialBox = await svg.getAttribute('viewBox');
      await page.getByRole('button', { name: 'Збільшити' }).click();
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(initialBox);
      await svg.scrollIntoViewIfNeeded();
      const previous = await svg.elementHandle();
      const bounds = await svg.boundingBox();
      if (!previous || !bounds) throw new Error('MAP_BOUNDS_MISSING');
      const zoomedBox = await svg.getAttribute('viewBox');
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
      await page.waitForFunction((element) => !element.isConnected, previous);
      await expect.poll(() => svg.getAttribute('viewBox')).toBe(zoomedBox);
      await page.mouse.move(bounds.x + bounds.width / 2 - 30, bounds.y + bounds.height / 2 - 20);
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(zoomedBox);
      await page.mouse.up();
    } finally { await page.close(); }
  }, 30_000);
});
