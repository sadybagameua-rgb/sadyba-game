import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { createInitialState } from './core/initialState';
import { createInitialStateV40 } from './core/initialStateV40';
import type { WorldStateV41 } from './core/types';
import { serializeSave } from './core/save';
import { selectFieldCatalog } from './core/data/fieldCatalog/selectFieldCatalog';
import { selectStartParcelId } from './core/parcels';
import counts from './data/fields/counts.json';
import { getFreePort } from './testUtils/freePort';
import { formatFieldCount } from './ui/format';
import { selectRegionPlots } from './ui/selectors/regionPlots';

let server: ViteDevServer;
let browser: Browser;
let url: string;

async function seed(page: Page, oblast: 'UA-05' | 'UA-32' = 'UA-05'): Promise<void> {
  const save = await serializeSave(createInitialState(42, oblast));
  await page.addInitScript((value) => {
    if (!localStorage.getItem('sadyba.save.v39') && !localStorage.getItem('sadyba.save.v41')) {
      localStorage.setItem('sadyba.save.v39', value);
    }
  }, save);
}

async function savedState(page: Page): Promise<WorldStateV41 | null> {
  const text = await page.evaluate(() => localStorage.getItem('sadyba.save.v41'));
  return text ? JSON.parse(text).state as WorldStateV41 : null;
}

async function openRegion(page: Page, id: string): Promise<void> {
  await page.locator(`[data-country-region="${id}"]`).focus();
  await page.keyboard.press('Enter');
  await page.locator(`[data-region-screen="${id}"]`).waitFor();
}

async function tapRegion(page: Page, id: string): Promise<void> {
  const point = await page.locator(`[data-region="${id}"]`).evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const center = { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2 };
    let best: { x: number; y: number; distance: number } | null = null;
    for (let y = Math.max(bounds.top, 0) + 2; y < Math.min(bounds.bottom, innerHeight) - 2; y += 2) {
      for (let x = Math.max(bounds.left, 0) + 2; x < Math.min(bounds.right, innerWidth) - 2; x += 2) {
        if (document.elementFromPoint(x, y) !== element) continue;
        const distance = (x - center.x) ** 2 + (y - center.y) ** 2;
        if (!best || distance < best.distance) best = { x, y, distance };
      }
    }
    if (best) return { x: best.x, y: best.y };
    throw new Error('MAP_REGION_TOUCH_POINT_MISSING');
  });
  await page.touchscreen.tap(point.x, point.y);
  await page.locator(`[data-region-screen="${id}"]`).waitFor();
}

async function openPlot(page: Page, id: string): Promise<void> {
  await page.locator(`[data-open-region-plot="${id}"]`).focus();
  await page.keyboard.press('Enter');
  await page.locator('.plot-screen').waitFor();
}

async function prepareRegion(page: Page, oblast: 'UA-05' | 'UA-32' = 'UA-05'): Promise<void> {
  await seed(page, oblast);
  await page.goto(`${url}#/mapa`);
  await page.locator('.mapa-svg').waitFor();
  await openRegion(page, oblast);
}

async function resetAndZoom(page: Page): Promise<void> {
  await page.locator('.region-map').focus();
  await page.keyboard.press('0');
  await page.locator('[data-region-zoom="in"]').click();
}

describe('інтерактивна мапа', () => {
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
  afterAll(async () => { await browser?.close(); await server?.close(); });

  it.each([{ width: 914, height: 290 }, { width: 852, height: 300 }, { width: 667, height: 375 }])(
    'залишає вибір області й початок гри доступними на $width×$height',
    async (viewport) => {
      const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true });
      try {
        await page.goto(url);
        const details = page.locator('[data-oblast-details]');
        await details.waitFor({ state: 'visible' });
        expect(await details.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
        for (const selector of ['[data-adviser-toggle]', '[data-action="start-game"]']) {
          const box = await page.locator(selector).boundingBox();
          expect(box).not.toBeNull();
          expect(box!.y).toBeGreaterThanOrEqual(0);
          expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
        }
        expect(await page.locator('.start-options').evaluate((el) =>
          getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBeGreaterThanOrEqual(2);
      } finally { await page.close(); }
    }, 30_000);

  it('показує помилку завантаження мапи та відновлює її після оновлення', async () => {
    const page = await browser.newPage({ viewport: { width: 914, height: 290 }, isMobile: true, hasTouch: true });
    const failedModule = '**/src/ui/panels/mapa/CountryMapScreen.ts*';
    try {
      await seed(page);
      await page.route(failedModule, (route) => route.fulfill({ status: 404, body: 'Not found' }));
      await page.goto(`${url}#/mapa`);
      const reload = page.locator('[data-map-reload]');
      await reload.waitFor({ state: 'visible' });
      const bounds = await reload.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThan(52);
      expect(bounds!.y).toBeGreaterThan(44);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(914);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(290);
      await page.unroute(failedModule);
      await reload.click();
      await page.locator('.mapa-svg').waitFor({ state: 'visible' });
    } finally { await page.close(); }
  }, 30_000);

  it('не накладає видимі назви областей та лічильники', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    try {
      await seed(page, 'UA-32');
      await page.goto(`${url}#/mapa`);
      await page.locator('.country-badge').first().waitFor();
      const overlap = await page.locator('.mapa-svg').evaluate((svg) => {
        const labels = [...svg.querySelectorAll('[data-label]')]
          .filter((element) => getComputedStyle(element).display !== 'none')
          .map((element) => element.getBoundingClientRect());
        const badges = [...svg.querySelectorAll('.country-badge text')].map((element) => element.getBoundingClientRect());
        return labels.some((a, index) => [...labels.slice(index + 1), ...badges].some((b) =>
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
      });
      expect(overlap).toBe(false);
    } finally { await page.close(); }
  }, 30_000);

  it('відкриває господарство клавішею H і закриває шухляду клавішею Escape', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await seed(page); await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').focus(); await page.keyboard.press('h');
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo');
      await page.locator('[data-sheet="hospodarstvo"]').waitFor();
      await page.keyboard.press('Escape');
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
    } finally { await page.close(); }
  }, 30_000);

  it('зберігає читабельність заголовка й прокручуваних вкладок на вузькому екрані', async () => {
    const page = await browser.newPage({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
    try {
      await seed(page); await page.goto(`${url}#/mapa/hospodarstvo`);
      const sheet = page.locator('#hospodarstvo-sheet');
      await sheet.waitFor();
      expect(await sheet.locator('.sheet-header h2')
        .evaluate((element) => getComputedStyle(element).whiteSpace)).toBe('nowrap');
      const tabs = sheet.locator('.segmented');
      expect(await tabs.evaluate((element) => getComputedStyle(element).overflowX)).toBe('auto');
      expect(await tabs.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
      expect(await tabs.locator('.segmented-item').evaluateAll((items) =>
        items.every((item) => getComputedStyle(item).whiteSpace === 'nowrap'))).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it('розводить мінікарту та наступний крок на вузькому екрані', async () => {
    const page = await browser.newPage({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
    try {
      await prepareRegion(page, 'UA-32');
      const toggle = page.locator('[data-map-step-toggle]');
      await toggle.click();
      await expect.poll(() => toggle.getAttribute('aria-expanded')).toBe('true');
      const overlap = await page.evaluate(() => {
        const step = document.querySelector<HTMLElement>('.map-next-step');
        const minimap = document.querySelector<HTMLElement>('.region-minimap-bar');
        if (!step || !minimap) throw new Error('MAP_OVERLAY_MISSING');
        const a = step.getBoundingClientRect();
        const b = minimap.getBoundingClientRect();
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      });
      expect(overlap).toBe(false);
    } finally { await page.close(); }
  }, 30_000);

  it('залишає панель області та масштаб доступними з відкритим господарством на телефоні', async () => {
    const page = await browser.newPage({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
    try {
      await prepareRegion(page, 'UA-32');
      await page.locator('.region-controls [data-map-control="yard"]').click();
      await page.locator('[data-sheet="hospodarstvo"]').waitFor();
      for (const selector of ['[data-region-back]', '[data-region-about]', '[data-region-zoom="out"]']) {
        const target = page.locator(selector).first();
        const geometry = await target.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return { width: rect.width, height: rect.height, hit: hit === element || element.contains(hit) };
        });
        expect(geometry.width).toBeGreaterThanOrEqual(44);
        expect(geometry.height).toBeGreaterThanOrEqual(44);
        expect(geometry.hit).toBe(true);
      }
      const map = page.locator('.region-map');
      const before = await map.getAttribute('viewBox');
      await page.locator('[data-region-zoom="out"]').click();
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(before);
      await page.locator('[data-region-back]').first().click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
      await page.locator('.mapa-svg').waitFor();
    } finally { await page.close(); }
  }, 30_000);

  it('показує зміну масштабу області після збільшення на телефоні', async () => {
    const page = await browser.newPage({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
    try {
      await prepareRegion(page, 'UA-32');
      const map = page.locator('.region-map');
      const before = await map.getAttribute('viewBox');
      const scale = page.locator('[data-scale-label]');
      const beforeScale = await scale.innerText();
      await page.locator('[data-region-zoom="in"]').click();
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(before);
      await expect.poll(() => scale.innerText()).not.toBe(beforeScale);
    } finally { await page.close(); }
  }, 30_000);

  it('відкриває область клавіатурою після повторного рендеру', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    try {
      await seed(page); await page.goto(`${url}#/mapa`);
      for (let i = 0; i < 2; i++) {
        await page.locator('[data-region="UA-05"]').focus();
        await page.keyboard.press('Enter');
        await page.locator('[data-region-screen="UA-05"]').waitFor();
        await page.locator('[data-region-back]').first().click();
        await page.locator('.mapa-svg').waitFor();
      }
    } finally { await page.close(); }
  }, 30_000);

  it('відкриває область дотиком до контуру за зупиненого годинника', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
    try {
      await page.clock.install(); await seed(page, 'UA-32'); await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor();
      await tapRegion(page, 'UA-32');
      expect(new URL(page.url()).hash).toBe('#/mapa/oblast/UA-32');
      await page.locator('[data-region-back]').first().click();
      await page.locator('.mapa-svg').waitFor();
      await tapRegion(page, 'UA-32');
    } finally { await page.close(); }
  }, 30_000);

  it('переходить з області до стартового поля господарства', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    try {
      const state = createInitialState(42, 'UA-05');
      const start = selectStartParcelId(selectFieldCatalog(state), 'UA-05');
      if (!start) throw new Error('START_PARCEL_MISSING');
      await prepareRegion(page); await openPlot(page, start);
      expect(new URL(page.url()).hash).toBe(`#/mapa/oblast/UA-05/dilyanka/${start}/oglyad`);
      expect(await page.locator('[data-plot-primary]').count()).toBe(1);
      const chips = await page.locator('.plot-chips').innerText();
      expect(chips).toContain('Ваша ділянка · ще не орендована');
      expect(chips).not.toContain('Вільна');
      expect(await page.locator('.plot-content').innerText()).not.toContain('Не орендовано');
    } finally { await page.close(); }
  }, 30_000);

  it('повертає фокус на карту, не розгортаючи прихований список ділянок', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const state = createInitialState(42, 'UA-05');
      const start = selectStartParcelId(selectFieldCatalog(state), 'UA-05');
      if (!start) throw new Error('START_PARCEL_MISSING');
      await prepareRegion(page);
      await openPlot(page, start);
      await page.locator('[data-plot-back]').click();
      await page.locator('.region-map').waitFor();
      await expect.poll(() => page.evaluate(() => (document.activeElement as SVGElement | null)?.dataset.regionPlot)).toBe(start);
      expect(await page.locator('.region-plot-list').evaluate((element) => getComputedStyle(element).width)).toBe('1px');
      await page.locator('[data-region-back]').click();
      await page.locator('.mapa-svg').waitFor();
      await expect.poll(() => page.locator('[data-region="UA-05"]')
        .evaluate((element) => document.activeElement === element)).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it('вибирає область, панорамує та масштабує її карту', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
    try {
      await prepareRegion(page);
      const map = page.locator('.region-map');
      expect(await map.getAttribute('aria-label')).toContain('Вінницької області');
      await page.locator('[data-region-about]').click();
      expect(await page.locator('[data-sheet="region-details"]').innerText()).toContain(formatFieldCount(counts['UA-05'].totalFields));
      await page.locator('[data-sheet-close="region-details"]').click();
      await resetAndZoom(page);
      const zoomed = await map.getAttribute('viewBox');
      await map.focus(); await page.keyboard.press('ArrowLeft');
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(zoomed);
      const box = await map.boundingBox();
      if (!box) throw new Error('MAP_BOUNDS_MISSING');
      const beforeDrag = await map.getAttribute('viewBox');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height * .6);
      await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 - 30, box.y + box.height * .6 - 20);
      await page.mouse.up();
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(beforeDrag);
      const beforeWheel = await map.getAttribute('viewBox');
      await page.mouse.wheel(0, -120);
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(beforeWheel);
      expect(new URL(page.url()).hash).toBe('#/mapa/oblast/UA-05');
      await page.keyboard.press('Escape');
      await page.locator('.mapa-svg').waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it('зберігає область і масштаб під час зміни розміру вікна', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await prepareRegion(page); await resetAndZoom(page);
      const map = page.locator('.region-map');
      const widthBefore = Number((await map.getAttribute('viewBox'))?.split(' ')[2]);
      await page.setViewportSize({ width: 852, height: 393 });
      await expect.poll(async () => Number((await map.getAttribute('viewBox'))?.split(' ')[2])).toBeCloseTo(widthBefore, 2);
      expect(new URL(page.url()).hash).toBe('#/mapa/oblast/UA-05');
    } finally { await page.close(); }
  }, 30_000);

  it('продовжує перетягування після повторного рендеру', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
    try {
      await prepareRegion(page); await resetAndZoom(page);
      const map = page.locator('.region-map');
      const box = await map.boundingBox();
      if (!box) throw new Error('MAP_BOUNDS_MISSING');
      const before = await map.getAttribute('viewBox');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height * .6);
      await page.mouse.down();
      await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
      await expect.poll(() => map.getAttribute('viewBox')).toBe(before);
      await page.mouse.move(box.x + box.width / 2 - 30, box.y + box.height * .6 - 20);
      await expect.poll(() => map.getAttribute('viewBox')).not.toBe(before);
      await page.mouse.up();
    } finally { await page.close(); }
  }, 30_000);

  it.each([{ width: 852, height: 393 }, { width: 1280, height: 800 }])(
    'залишає стартове поле видимим при збільшенні $width×$height', async (viewport) => {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      try {
        const state = createInitialState(42, 'UA-32');
        const start = selectStartParcelId(selectFieldCatalog(state), 'UA-32');
        if (!start) throw new Error('START_PARCEL_MISSING');
        await prepareRegion(page, 'UA-32');
        for (let i = 0; i < 10; i++) await page.locator('[data-region-zoom="in"]').click();
        const plot = page.locator(`[data-region-plot="${start}"] [data-plot-shape]`);
        await plot.waitFor({ state: 'visible' });
        const rect = await plot.boundingBox();
        expect(rect).not.toBeNull();
        expect(rect!.x).toBeLessThan(viewport.width);
        expect(rect!.y).toBeLessThan(viewport.height);
        expect(rect!.x + rect!.width).toBeGreaterThan(0);
        expect(rect!.y + rect!.height).toBeGreaterThan(0);
      } finally { await page.close(); }
    }, 30_000,
  );

  it('показує відомості про область без прокручування сторінки', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await prepareRegion(page);
      expect(await page.locator('.app-stage').evaluate((element) => element.scrollTop)).toBe(0);
      await page.locator('[data-region-about]').click();
      const sheet = page.locator('[data-sheet="region-details"]');
      await sheet.waitFor();
      const rect = await sheet.boundingBox();
      if (!rect) throw new Error('REGION_DETAILS_MISSING');
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.y + rect.height).toBeLessThanOrEqual(800);
      expect(await page.locator('.app-stage').evaluate((element) => element.scrollTop)).toBe(0);
    } finally { await page.close(); }
  }, 30_000);

  it('вибирає Львівську область зі списку на мобільному екрані', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
    try {
      await seed(page); await page.goto(`${url}#/mapa`);
      await openRegion(page, 'UA-46');
      expect(await page.locator('.region-toolbar h1').innerText()).toContain(counts['UA-46'].name);
      expect(new URL(page.url()).hash).toBe('#/mapa/oblast/UA-46');
    } finally { await page.close(); }
  }, 30_000);

  it('шукає ділянки і показує довідкові відомості області', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const state = createInitialState(42, 'UA-05');
      const plots = selectRegionPlots(state, createInitialStateV40(42, 'UA-05'), selectFieldCatalog(state), 'UA-05').plots;
      const target = plots.find((plot) => plot.fieldId === null)!;
      await prepareRegion(page);
      expect(await page.locator('[data-region-plot]').count()).toBe(plots.length);
      await page.locator('.region-search').fill(String(target.number));
      expect(await page.locator('[data-search-index="0"]').innerText()).toContain(target.name);
      await page.locator('[data-search-index="0"]').click();
      expect(await page.locator(`[data-search-open-plot="${target.parcelId}"]`).count()).toBe(1);
      await page.locator('[data-region-about]').click();
      expect(await page.locator('[data-sheet="region-details"]').innerText()).toContain('Довідкова');
    } finally { await page.close(); }
  }, 30_000);

  it('обирає області дотиком без хибних кліків', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
    try {
      await seed(page); await page.goto(`${url}#/mapa`);
      await page.evaluate(() => {
        document.documentElement.dataset.regionClicks = '0';
        document.addEventListener('click', (event) => {
          if (event.target instanceof Element && event.target.closest('[data-country-region]')) {
            document.documentElement.dataset.regionClicks = String(Number(document.documentElement.dataset.regionClicks) + 1);
          }
        }, true);
      });
      for (const id of ['UA-43', 'UA-40', 'UA-05']) {
        await page.locator('.mapa-svg').waitFor(); await tapRegion(page, id);
        expect(new URL(page.url()).hash).toBe(`#/mapa/oblast/${id}`);
        expect(await page.evaluate(() => document.documentElement.dataset.regionClicks)).toBe('0');
        await page.locator('[data-region-back]').first().click();
      }
    } finally { await page.close(); }
  }, 60_000);

  it('зберігає фокус пошуку та прокрутку результатів після рендеру', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await prepareRegion(page);
      const search = page.locator('.region-search');
      await search.fill('Ділянка');
      const dropdown = page.locator('[data-region-search-dropdown]');
      await dropdown.evaluate((element) => { element.scrollTop = 100; });
      const scroll = await dropdown.evaluate((element) => element.scrollTop);
      expect(scroll).toBeGreaterThan(0);
      await search.focus();
      await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
      expect(await search.evaluate((element) => document.activeElement === element)).toBe(true);
      expect(await dropdown.evaluate((element) => element.scrollTop)).toBe(scroll);
    } finally { await page.close(); }
  }, 30_000);

  it.each([852, 1280])('орендує каталогову ділянку і зберігає дельту на viewport %i', async (width) => {
    const page = await browser.newPage({ viewport: { width, height: width === 1280 ? 800 : 393 },
      isMobile: width === 852, hasTouch: width === 852 });
    try {
      const initial = createInitialState(42, 'UA-05');
      const catalog = selectFieldCatalog(initial);
      const start = selectStartParcelId(catalog, 'UA-05');
      const candidates = catalog.filter((field) => field.oblastId === 'UA-05' && field.tier === 'T1');
      const [rent, cancel] = candidates;
      const locked = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T4');
      if (!start || !rent || !cancel || !locked || rent.rentRef?.totalUahYear == null) throw new Error('PARCEL_FIXTURE_MISSING');
      await prepareRegion(page);
      expect(await page.locator(`[data-open-region-plot="${locked.id}"]`).count()).toBe(0);
      await openPlot(page, start);
      expect(await page.locator('[data-plot-primary]').count()).toBe(1);
      await page.locator('[data-plot-back]').click();
      await openPlot(page, cancel.id);
      const beforeCancel = (await savedState(page))?.balance.UAH;
      await page.locator('[data-plot-acquire="rent"]').first().click();
      await page.locator('[data-parcel-cancel]').click();
      expect((await savedState(page))?.balance.UAH).toBe(beforeCancel);
      expect((await savedState(page))?.catalog.parcels[cancel.id]).toBeUndefined();
      await page.locator('[data-plot-back]').click();
      await openPlot(page, rent.id);
      await page.locator('[data-plot-acquire="rent"]').first().click();
      await page.locator('[data-parcel-confirm]').dblclick();
      await expect.poll(async () => (await savedState(page))?.catalog.parcels[rent.id]?.mode).toBe('rented');
      await expect.poll(async () => (await savedState(page))?.balance.UAH).toBe(initial.balance.UAH - rent.rentRef!.totalUahYear!);
      expect((await savedState(page))?.ledger.filter((entry) => entry.targetFieldId === rent.id)).toMatchObject([
        { kind: 'EXPENSE', amount: rent.rentRef!.totalUahYear },
      ]);
      await page.locator('[data-plot-back]').click();
      await expect.poll(() => page.locator(`[data-region-plot="${rent.id}"]`).getAttribute('data-plot-status')).toBe('MINE_RENTED');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.reload();
      await expect.poll(async () => (await savedState(page))?.catalog.parcels[rent.id]?.mode).toBe('rented');
      await expect.poll(() => page.locator(`[data-region-plot="${rent.id}"]`).getAttribute('data-plot-status')).toBe('MINE_RENTED');
    } finally { await page.close(); }
  }, 45_000);
});
