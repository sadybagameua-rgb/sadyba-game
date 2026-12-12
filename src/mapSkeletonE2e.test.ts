import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { createInitialState } from './core/initialState';
import { createInitialStateV40 } from './core/initialStateV40';
import { selectFieldCatalog } from './core/data/fieldCatalog/selectFieldCatalog';
import { selectStartParcelId } from './core/parcels';
import { serializeSave } from './core/save';
import { selectRegionPlots } from './ui/selectors/regionPlots';
import { getFreePort } from './testUtils/freePort';

let server: ViteDevServer;
let browser: Browser;
let url: string;

async function checkScreen(page: Page): Promise<void> {
  const result = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('button')].filter((button) => {
      const style = getComputedStyle(button);
      return !button.closest('[hidden], [inert], .sr-only') && style.display !== 'none'
        && style.visibility !== 'hidden' && button.getClientRects().length > 0;
    }).map((button) => {
      const rect = button.getBoundingClientRect();
      return { label: button.textContent, width: rect.width, height: rect.height };
    });
    return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      text: document.body.innerText, buttons };
  });
  expect(result.scrollWidth).toBeLessThanOrEqual(result.width);
  expect(result.text).not.toMatch(/\b(?:ASSUMPTION|FIELD-\d+|UA-\d+|[A-Z]{3,}_[A-Z_]+|\d{4}-\d{2}-\d{2})\b/);
  for (const button of result.buttons) {
    expect(button.width, button.label ?? '').toBeGreaterThanOrEqual(44);
    expect(button.height, button.label ?? '').toBeGreaterThanOrEqual(44);
  }
}

describe('три рівні каркаса мапи', () => {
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
  afterAll(async () => { await browser?.close(); await server?.close(); }, 60_000);

  it.each([
    { width: 852, height: 393, touch: true },
    { width: 667, height: 375, touch: true },
    { width: 1280, height: 800, touch: false },
  ])('зберігає навігацію та вигляд на $width×$height', async ({ width, height, touch }) => {
    const initial = createInitialState(42, 'UA-32');
    const world = createInitialStateV40(42, 'UA-32');
    const catalog = selectFieldCatalog(initial);
    const plots = selectRegionPlots(initial, world, catalog, 'UA-32');
    const start = selectStartParcelId(catalog, 'UA-32');
    const available = plots.plots.find((plot) => plot.number === 42 && plot.fieldId === null);
    if (!start || !available) throw new Error('MAP_FIXTURE_PLOTS_MISSING');
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.addInitScript((save) => {
        if (!localStorage.getItem('sadyba.save.v39') && !localStorage.getItem('sadyba.save.v41')) {
          localStorage.setItem('sadyba.save.v39', save);
        }
      }, await serializeSave(initial));
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor();
      expect(await page.locator('.panel-sheet:visible').count()).toBe(0);
      expect(await page.locator('[data-country-badges] .country-badge').textContent()).toContain('1');
      await checkScreen(page);

      const region = page.locator('[data-region="UA-32"]');
      const point = await region.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        for (let y = Math.max(bounds.top, 0) + 2; y < Math.min(bounds.bottom, innerHeight) - 2; y += 3) {
          for (let x = Math.max(bounds.left, 0) + 2; x < Math.min(bounds.right, innerWidth) - 2; x += 3) {
            if (document.elementFromPoint(x, y) === element) return { x, y };
          }
        }
        throw new Error('REGION_TOUCH_POINT_MISSING');
      });
      if (touch) await page.touchscreen.tap(point.x, point.y);
      else await page.mouse.click(point.x, point.y);
      await page.locator('[data-region-screen="UA-32"]').waitFor();
      expect(new URL(page.url()).hash).toBe('#/mapa/oblast/UA-32');
      expect(await page.locator('.mapa-svg').count()).toBe(0);
      expect(await page.locator('[data-region-plot]').count()).toBe(plots.plots.length);
      for (const plot of plots.plots) {
        expect(await page.locator(`[data-region-plot="${plot.parcelId}"]`).count()).toBe(1);
      }
      await checkScreen(page);

      const map = page.locator('.region-map');
      const box = await map.boundingBox();
      if (!box) throw new Error('REGION_MAP_BOUNDS_MISSING');
      await map.focus();
      await page.keyboard.press('0');
      await page.locator('[data-region-zoom="in"]').click();
      const beforeDrag = await map.getAttribute('viewBox');
      const beforeMinimap = await page.locator('[data-minimap-viewport]').getAttribute('x');
      await page.mouse.move(box.x + box.width * .55, box.y + box.height * .6);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * .45, box.y + box.height * .55, { steps: 4 });
      await page.mouse.up();
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(beforeDrag);
      await expect.poll(() => page.locator('[data-minimap-viewport]').getAttribute('x')).not.toBe(beforeMinimap);
      const scaleBefore = await page.locator('[data-scale-label]').innerText();
      await page.mouse.wheel(0, -500);
      await expect.poll(() => page.locator('[data-scale-label]').innerText()).not.toBe(scaleBefore);
      if (touch) {
        const cdp = await page.context().newCDPSession(page);
        const x = box.x + box.width * .55;
        const y = box.y + box.height * .6;
        const beforePinch = await map.getAttribute('viewBox');
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 20, y, id: 1 }, { x: x + 20, y, id: 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 50, y, id: 1 }, { x: x + 50, y, id: 2 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect.poll(() => map.getAttribute('viewBox')).not.toBe(beforePinch);
        await cdp.detach();
      }

      const minimap = page.locator('[data-region-minimap]');
      const miniBounds = await minimap.boundingBox();
      if (!miniBounds) throw new Error('MINIMAP_BOUNDS_MISSING');
      const beforeMinimapMove = await map.getAttribute('viewBox');
      const miniX = miniBounds.x + miniBounds.width * .7;
      const miniY = miniBounds.y + miniBounds.height * .35;
      if (touch) await page.touchscreen.tap(miniX, miniY);
      else await page.mouse.click(miniX, miniY);
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(beforeMinimapMove);

      const beforeSearch = await map.getAttribute('viewBox');
      await page.locator('.region-search').fill('42');
      await page.keyboard.press('Escape');
      expect(await page.locator('.region-search').evaluate((element) => document.activeElement === element)).toBe(true);
      expect(await page.locator('[data-region-search-dropdown]').isHidden()).toBe(true);
      await page.locator('.region-search').fill('42 ');
      await page.locator('[data-search-index="0"]').click();
      await page.locator(`[data-region-plot="${available.parcelId}"] [data-plot-highlight]`).waitFor({ state: 'visible' });
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(beforeSearch);
      await page.locator(`[data-search-open-plot="${available.parcelId}"]`).click();
      await page.locator('.plot-screen').waitFor();
      expect(await page.locator('[role="tab"]').count()).toBe(4);
      for (const tab of ['roboty', 'finansy', 'istoriia']) {
        await page.locator(`[data-plot-tab="${tab}"]`).click();
        expect(await page.locator('[role="tabpanel"]').innerText()).toContain('Спершу орендуйте');
        expect(await page.locator('[role="tabpanel"] [data-plot-acquire="rent"]').count()).toBe(1);
      }
      await checkScreen(page);
      await page.locator('[data-plot-back]').click();
      await page.locator('[data-region-screen="UA-32"]').waitFor();

      const beforePlot = await map.getAttribute('viewBox');
      const startPlot = page.locator(`[data-open-region-plot="${start}"]`);
      await startPlot.focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-plot-primary]').waitFor();
      await page.locator('[data-plot-tab="finansy"]').click();
      await page.locator('[data-plot-tab="istoriia"]').click();
      await page.keyboard.press('Escape');
      await page.locator('[data-region-screen="UA-32"]').waitFor();
      await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.openRegionPlot)).toBe(start);
      const restored = await map.getAttribute('viewBox');
      expect(restored).toBe(beforePlot);
      await page.reload();
      await page.locator('[data-region-screen="UA-32"]').waitFor();
      await expect.poll(() => map.getAttribute('viewBox')).toBe(restored);
      await page.goBack();
      await page.locator('.mapa-svg').waitFor();
      expect(new URL(page.url()).hash).toBe('#/mapa');
      await expect.poll(() => page.evaluate(() => (document.activeElement as SVGElement | null)?.dataset.region)).toBe('UA-32');

      await page.goto(`${url}#/mapa/oblast/UA-32/dilyanka/${start}/finansy`);
      await page.locator('[data-plot-back]').click();
      await page.locator('[data-region-screen="UA-32"]').waitFor();
      expect(new URL(page.url()).hash).toBe('#/mapa/oblast/UA-32');
      expect(errors).toEqual([]);
    } finally { await page.close(); }
  }, 180_000);
});
