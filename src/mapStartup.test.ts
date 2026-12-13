import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { createInitialState } from './core/initialState';
import type { WorldStateV41 } from './core/types';
import { serializeSave } from './core/save';
import counts from './data/fields/counts.json';
import { ukraineOblasts } from './data/geo/schema';
import { getFreePort } from './testUtils/freePort';
import { formatFieldCount } from './ui/format';
import { projectMap } from './ui/panels/mapa/projection';
import { hitTestRegion, pickRegion } from './ui/selectors/mapRegions';
import { selectFieldCatalog } from './core/data/fieldCatalog/selectFieldCatalog';
import { selectStartParcelId } from './core/parcels';

let server: ViteDevServer;
let browser: Browser;
let url: string;
const regions = projectMap(ukraineOblasts.features, []).regions;
const pointCache = new Map<string, { x: number; y: number; distance: number }[]>();

function regionPoints(id: string, accepts: (x: number, y: number) => boolean = () => true): { x: number; y: number }[] {
  const region = regions.find((item) => item.id === id);
  if (!region) throw new Error(`MAP_REGION_UNKNOWN:${id}`);
  let candidates = pointCache.get(id);
  if (!candidates) {
    candidates = [];
    for (let x = region.bounds.minX; x <= region.bounds.maxX; x += 2) {
      for (let y = region.bounds.minY; y <= region.bounds.maxY; y += 2) {
        if (hitTestRegion(regions, x, y) === id) {
          candidates.push({ x, y, distance: Math.hypot(x - region.label[0], y - region.label[1]) });
        }
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    pointCache.set(id, candidates);
  }
  const accepted = candidates.filter((point) => accepts(point.x, point.y));
  if (!accepted.length) throw new Error(`MAP_REGION_NO_POINT:${id}`);
  return accepted;
}

async function visibleRegionPoint(page: Page, id: string, accepts: (x: number, y: number) => boolean = () => true): Promise<{ x: number; y: number } | null> {
  const svg = page.locator('.mapa-svg');
  const scale = await svg.evaluate((element) => {
    const map = element as SVGSVGElement;
    const rect = map.getBoundingClientRect();
    return Math.min(rect.width / map.viewBox.baseVal.width, rect.height / map.viewBox.baseVal.height);
  });
  const candidates = regionPoints(id, accepts).filter((point) =>
    pickRegion(regions, point.x, point.y, 22, scale) === id);
  return svg.evaluate((element, points) => {
    const map = element as SVGSVGElement;
    const matrix = map.getScreenCTM();
    if (!matrix) throw new Error('MAP_SCREEN_MATRIX_MISSING');
    for (const point of points) {
      const screen = new DOMPoint(point.x, point.y).matrixTransform(matrix);
      const target = document.elementFromPoint(screen.x, screen.y);
      if (screen.x >= 0 && screen.x < innerWidth && screen.y >= 0 && screen.y < innerHeight
        && target?.closest('.mapa-svg') && !target.closest('[data-yard-pin]')) {
        return { x: screen.x, y: screen.y };
      }
    }
    return null;
  }, candidates);
}

async function clickRegion(page: Page, id: string): Promise<void> {
  const svg = page.locator('.mapa-svg');
  await svg.scrollIntoViewIfNeeded();
  let screen = await visibleRegionPoint(page, id);
  if (!screen && await page.locator('[data-sheet-close="mapa"]').count()) {
    await page.locator('[data-sheet-close="mapa"]').click();
    await page.getByRole('button', { name: 'Уся країна' }).click();
    screen = await visibleRegionPoint(page, id);
  }
  if (!screen) throw new Error(`MAP_REGION_NOT_VISIBLE:${id}`);
  await page.mouse.click(screen.x, screen.y);
}

async function savedState(page: Page): Promise<WorldStateV41 | null> {
  const text = await page.evaluate(() => localStorage.getItem('sadyba.save.v41'));
  return text === null ? null : JSON.parse(text).state as WorldStateV41;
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
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('відкриває господарство клавішею H і закриває шухляду клавішею Escape', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      await page.locator('[data-yard-pin]').waitFor();
      await page.locator('.mapa-svg').focus();
      await page.keyboard.press('h');
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo');
      await page.locator('[data-sheet="hospodarstvo"]').waitFor();
      await page.keyboard.press('Escape');
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
    } finally { await page.close(); }
  }, 30_000);

  it('відкриває область клавіатурою після оновлення шару мапи', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      const chip = page.locator('[data-map-oblast-chip="UA-05"]');
      await chip.focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => page.locator('[data-sheet="mapa"]').count()).toBe(1);
      await page.getByRole('button', { name: 'Уся країна' }).click();
      await chip.focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => page.locator('[data-sheet="mapa"]').count()).toBe(1);
    } finally { await page.close(); }
  }, 30_000);

  it('наближає область дотиком до чіпа й контуру навіть за зупиненого годинника', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true });
    try {
      await page.clock.install();
      const save = await serializeSave(createInitialState(42, 'UA-32'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      const svg = page.locator('.mapa-svg');
      const chip = page.locator('[data-map-oblast-chip="UA-32"]');
      await chip.waitFor({ state: 'visible' });
      const country = await svg.getAttribute('viewBox');
      const box = await chip.boundingBox();
      if (!box) throw new Error('MAP_CHIP_NOT_VISIBLE');
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(country);
      expect(await page.locator('[data-region="UA-32"]').getAttribute('aria-pressed')).toBe('true');

      await page.getByRole('button', { name: 'Уся країна' }).click();
      await expect.poll(() => svg.getAttribute('viewBox')).toBe(country);
      const point = await svg.evaluate((element, candidates) => {
        const matrix = (element as SVGSVGElement).getScreenCTM();
        if (!matrix) throw new Error('MAP_SCREEN_MATRIX_MISSING');
        for (const candidate of candidates) {
          const screen = new DOMPoint(candidate.x, candidate.y).matrixTransform(matrix);
          const target = document.elementFromPoint(screen.x, screen.y);
          if (target?.closest('[data-region="UA-32"]')) return { x: screen.x, y: screen.y };
        }
        return null;
      }, regionPoints('UA-32'));
      if (!point) throw new Error('MAP_REGION_NOT_VISIBLE:UA-32');
      await page.touchscreen.tap(point.x, point.y);
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(country);
      expect(await page.locator('[data-region="UA-32"]').getAttribute('aria-pressed')).toBe('true');
    } finally { await page.close(); }
  }, 30_000);

  it('переходить із картки області до рівня поля господарства', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      await page.locator('[data-map-oblast-chip="UA-05"]').focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-map-zoom-farm]').click();
      await expect.poll(() => page.locator('.mapa-svg').getAttribute('data-map-lod')).toBe('FARM');
    } finally { await page.close(); }
  }, 30_000);

  it('вибирає області, зберігає вибір під час панорамування і підтримує масштаб', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor();
      const svg = page.locator('.mapa-svg');
      const details = page.locator('[data-sheet="mapa"]');
      const initialBox = await svg.getAttribute('viewBox');
      expect(await page.locator('[data-start="true"]').count()).toBe(1);
      expect(await page.locator('[data-region="UA-05"]').getAttribute('data-start')).toBe('true');
      expect(await page.locator('[data-region="UA-05"]').getAttribute('aria-label')).toContain(`${counts['UA-05'].name}, ${formatFieldCount(counts['UA-05'].totalFields)}`);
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
      await svg.focus();
      const beforeArrow = await svg.getAttribute('viewBox');
      await page.keyboard.press('ArrowLeft');
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(beforeArrow);
      await page.getByRole('button', { name: 'Збільшити' }).click();
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(initialBox);
      const zoomedBox = await svg.getAttribute('viewBox');
      await svg.scrollIntoViewIfNeeded();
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
      await page.locator('[data-sheet-close="mapa"]').focus();
      await page.keyboard.press('Escape');
      await expect.poll(() => page.locator('[data-sheet="mapa"]').count()).toBe(0);
      expect(await page.locator('[data-region][aria-pressed="true"]').count()).toBe(0);
      await page.getByRole('button', { name: 'Уся країна' }).click();
      await expect.poll(() => svg.getAttribute('viewBox')).toBe(initialBox);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it('зберігає вибір і масштаб під час зміни розміру вікна', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      const svg = page.locator('.mapa-svg');
      await svg.waitFor();
      await clickRegion(page, 'UA-05');
      await page.getByRole('button', { name: 'Збільшити' }).click();
      const zoomBefore = Number((await svg.getAttribute('viewBox'))?.split(' ')[2]);
      await page.setViewportSize({ width: 852, height: 393 });
      await expect.poll(() => page.locator('[data-sheet="mapa"]').count()).toBe(1);
      await expect.poll(() => page.locator('[data-region="UA-05"]').getAttribute('aria-pressed')).toBe('true');
      await expect.poll(async () => Number((await svg.getAttribute('viewBox'))?.split(' ')[2])).toBeCloseTo(zoomBefore, 2);
    } finally { await page.close(); }
  }, 30_000);

  it('продовжує перетягування після повторного рендеру', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      const svg = page.locator('.mapa-svg');
      await svg.waitFor();
      const initialBox = await svg.getAttribute('viewBox');
      await page.getByRole('button', { name: 'Збільшити' }).click();
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(initialBox);
      await svg.scrollIntoViewIfNeeded();
      const bounds = await svg.boundingBox();
      if (!bounds) throw new Error('MAP_BOUNDS_MISSING');
      const zoomedBox = await svg.getAttribute('viewBox');
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
      await expect.poll(() => svg.getAttribute('viewBox')).toBe(zoomedBox);
      await page.mouse.move(bounds.x + bounds.width / 2 - 30, bounds.y + bounds.height / 2 - 20);
      await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(zoomedBox);
      await page.mouse.up();
    } finally { await page.close(); }
  }, 30_000);

  it('не накладає видимі назви областей одна на одну та на чіпи', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-32'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      await page.locator('[data-yard-pin]').waitFor();
      const overlaps = await page.locator('.mapa-svg').evaluate((svg) => {
        const visible = (el: Element) => getComputedStyle(el).display !== 'none';
        const labels = [...svg.querySelectorAll('[data-label]')].filter(visible).map((el) => el.getBoundingClientRect());
        const chips = [...svg.querySelectorAll('[data-map-oblast-chip]')].filter(visible).map((el) => el.getBoundingClientRect());
        return labels.some((a, index) => [...labels.slice(index + 1), ...chips].some((b) =>
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top));
      });
      expect(overlaps).toBe(false);
    } finally { await page.close(); }
  }, 30_000);

  it.each([{ width: 852, height: 393, touch: true }, { width: 667, height: 375, touch: true },
    { width: 1280, height: 800, touch: false }])(
    'відкриває господарство натисканням піна $width×$height',
    async ({ width, height, touch }) => {
      const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce' });
      try {
        const save = await serializeSave(createInitialState(42, 'UA-32'));
        await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
        await page.goto(`${url}#/mapa`);
        const pin = page.locator('[data-yard-pin]');
        await pin.waitFor({ state: 'visible' });
        const point = await pin.evaluate((element) => {
          const target = element.querySelector('.mapa-yard-target')!;
          const rect = target.getBoundingClientRect();
          const x = rect.left + rect.width / 2;
          const y = rect.top + rect.height / 2;
          return { x, y, hit: Boolean(document.elementFromPoint(x, y)?.closest('[data-yard-pin]')) };
        });
        expect(point.hit).toBe(true);
        if (touch) await page.touchscreen.tap(point.x, point.y);
        else await page.mouse.click(point.x, point.y);
        await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo');
      } finally { await page.close(); }
    }, 30_000,
  );

  it.each([{ width: 852, height: 393 }, { width: 1280, height: 800 }])(
    'залишає стартове поле на екрані при максимальному збільшенні $width×$height',
    async (viewport) => {
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      try {
        const save = await serializeSave(createInitialState(42, 'UA-32'));
        await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
        await page.goto(`${url}#/mapa`);
        await page.locator('[data-yard-pin]').waitFor();
        for (let i = 0; i < 10; i += 1) {
          await page.getByRole('button', { name: 'Збільшити' }).click();
        }
        const field = page.locator('[data-map-owned-field="FIELD-01"]');
        await field.waitFor({ state: 'visible' });
        const bounds = await field.boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.y).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
      } finally { await page.close(); }
    },
    30_000,
  );

  it('показує деталі після вибору без прокручування на широкому екрані', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor();
      const point = await page.locator('.mapa-svg').evaluate((svg) => {
        const bounds = svg.getBoundingClientRect();
        const content = svg.closest('.app-stage');
        if (!content) throw new Error('MAP_CONTENT_MISSING');
        const clip = content.getBoundingClientRect();
        for (let y = Math.max(bounds.top, clip.top, 0) + 4; y < Math.min(bounds.bottom, clip.bottom, innerHeight) - 4; y += 8) {
          for (let x = Math.max(bounds.left, clip.left, 0) + 4; x < Math.min(bounds.right, clip.right, innerWidth) - 4; x += 8) {
            const element = document.elementFromPoint(x, y);
            const id = element?.getAttribute('data-region');
            if (id) return { x, y, id };
          }
        }
        throw new Error('MAP_VISIBLE_REGION_MISSING');
      });
      expect(await page.locator('.app-stage').evaluate((element) => element.scrollTop)).toBe(0);
      await page.mouse.click(point.x, point.y);
      await expect.poll(() => page.locator(`[data-region="${point.id}"]`).getAttribute('aria-pressed')).toBe('true');
      expect(await page.locator('.app-stage').evaluate((element) => element.scrollTop)).toBe(0);
      expect(await page.locator('[data-sheet="mapa"]').isVisible()).toBe(true);
      const details = await page.locator('[data-sheet="mapa"]').evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, height: innerHeight };
      });
      expect(details.top).toBeGreaterThanOrEqual(0);
      expect(details.bottom).toBeLessThanOrEqual(details.height);
    } finally { await page.close(); }
  }, 30_000);

  it('вибирає Львівську область зі списку на мобільному екрані', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      const button = page.locator('[data-region-pick="UA-46"]');
      await button.focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => page.locator('[data-sheet="mapa"]').innerText()).toContain(counts['UA-46'].name);
      expect(await button.getAttribute('aria-pressed')).toBe('true');
      expect(await page.locator('[data-region="UA-46"]').getAttribute('aria-pressed')).toBe('true');
    } finally { await page.close(); }
  }, 30_000);

  it('показує перелік полів і деталі області без прокручування на широкому екрані', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      const svg = page.locator('.mapa-svg');
      await svg.waitFor();
      const topBefore = await svg.evaluate((element) => element.getBoundingClientRect().top);
      await clickRegion(page, 'UA-05');
      const details = page.locator('[data-sheet="mapa"]');
      const fields = page.locator('.mapa-fields-panel');
      await expect.poll(() => page.locator('[data-region="UA-05"]').getAttribute('aria-pressed')).toBe('true');
      expect(await svg.evaluate((element) => element.getBoundingClientRect().top)).toBe(topBefore);
      expect(topBefore).toBeGreaterThanOrEqual(0);
      expect(topBefore).toBeLessThanOrEqual(800);
      expect(await details.innerText()).toContain('Довідкова');
      const bounds = await details.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, height: innerHeight };
      });
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.bottom).toBeLessThanOrEqual(bounds.height);
      await expect.poll(() => fields.locator('[data-field-pick]').count()).toBe(89);
      const firstBefore = await fields.locator('[data-field-pick]').first().getAttribute('data-field-pick');
      await fields.getByRole('button', { name: 'За площею' }).click();
      await expect.poll(() => fields.locator('[data-field-pick]').first().getAttribute('data-field-pick')).not.toBe(firstBefore);
    } finally { await page.close(); }
  }, 30_000);

  it('обирає області дотиком без зміщення мапи та хибних кліків', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      const svg = page.locator('.mapa-svg');
      await svg.waitFor();
      const topBefore = await svg.evaluate((element) => element.getBoundingClientRect().top);
      const screen = await visibleRegionPoint(page, 'UA-05');
      if (!screen) throw new Error('MAP_REGION_NOT_VISIBLE:UA-05');
      await page.touchscreen.tap(screen.x, screen.y);
      await expect.poll(() => page.locator('[data-region="UA-05"]').getAttribute('aria-pressed')).toBe('true');
      expect(await svg.evaluate((element) => element.getBoundingClientRect().top)).toBe(topBefore);
      const layout = await page.evaluate(() => {
        const svg = document.querySelector<SVGSVGElement>('.mapa-svg');
        if (!svg) throw new Error('MAP_PANEL_MISSING');
        return [...document.querySelectorAll<HTMLButtonElement>('[data-region-pick]')].map((item) => {
          item.click();
          const details = document.querySelector<HTMLElement>('[data-sheet="mapa"]');
          if (!details) throw new Error('MAP_SHEET_MISSING');
          const bounds = details.getBoundingClientRect();
          return {
            id: item.dataset.regionPick,
            top: svg.getBoundingClientRect().top,
            fits: bounds.top >= 0 && bounds.bottom <= innerHeight,
          };
        });
      });
      expect(layout.every((entry) => entry.top === topBefore && entry.fits)).toBe(true);
      await page.evaluate(() => {
        let clicks = 0;
        document.addEventListener('click', (event) => {
          if (event.target instanceof Element && event.target.closest('[data-region-pick]')) {
            clicks++;
            document.documentElement.dataset.regionClicks = String(clicks);
          }
        }, true);
        document.documentElement.dataset.regionClicks = '0';
      });
      for (const id of ['UA-43', 'UA-40', 'UA-05']) {
        await page.locator('[data-sheet-close="mapa"]').click();
        await page.getByRole('button', { name: 'Уся країна' }).click();
        const sevastopol = regions.find((item) => item.id === 'UA-40')!;
        const centerX = (sevastopol.bounds.minX + sevastopol.bounds.maxX) / 2;
        const centerY = (sevastopol.bounds.minY + sevastopol.bounds.maxY) / 2;
        const scale = await svg.evaluate((element) => {
          const map = element as SVGSVGElement;
          const bounds = map.getBoundingClientRect();
          return Math.min(bounds.width / map.viewBox.baseVal.width, bounds.height / map.viewBox.baseVal.height);
        });
        const screen = await visibleRegionPoint(page, id, (x, y) =>
          id !== 'UA-43' || Math.hypot(x - centerX, y - centerY) * scale >= 44);
        if (!screen) throw new Error(`MAP_REGION_NOT_VISIBLE:${id}`);
        await page.touchscreen.tap(screen.x, screen.y);
        await expect.poll(() => page.locator(`[data-region="${id}"]`).getAttribute('aria-pressed')).toBe('true');
        expect(await page.locator('[data-region][aria-pressed="true"]').count()).toBe(1);
        expect(await page.evaluate(() => document.documentElement.dataset.regionClicks)).toBe('0');
      }
    } finally { await page.close(); }
  }, 60_000);

  it('зберігає прокрутку списку полів і фокус вибраного рядка', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const save = await serializeSave(createInitialState(42, 'UA-05'));
      await page.addInitScript((value) => localStorage.setItem('sadyba.save.v39', value), save);
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor();
      await clickRegion(page, 'UA-05');
      const list = page.locator('.mapa-field-list');
      const body = page.locator('[data-sheet="mapa"] .sheet-body');
      await body.scrollIntoViewIfNeeded();
      const id = await body.evaluate((element) => {
        element.scrollTop = 600;
        const bounds = element.getBoundingClientRect();
        const button = [...element.querySelectorAll<HTMLButtonElement>('.mapa-field-list [data-field-pick]')]
          .find((item) => {
            const rect = item.getBoundingClientRect();
            return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
          });
        if (!button?.dataset.fieldPick) throw new Error('VISIBLE_FIELD_MISSING');
        return button.dataset.fieldPick;
      });
      const row = list.locator(`[data-field-pick="${id}"]`);
      await row.click();
      expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      expect(await row.evaluate((element) => document.activeElement === element)).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it.each([852, 1280])('орендує каталогове поле та зберігає дельту на viewport %i', async (width) => {
    const page = await browser.newPage({
      viewport: { width, height: width === 1280 ? 800 : 393 },
      isMobile: width === 852,
      hasTouch: width === 852,
      ...(width === 852 ? { deviceScaleFactor: 2 as const } : {}),
    });
    try {
      const initial = createInitialState(42, 'UA-05');
      const catalog = selectFieldCatalog(initial);
      const startParcelId = selectStartParcelId(catalog, 'UA-05')!;
      const firstT1 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T1')!;
      const cancelT1 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T1' && field.id !== firstT1.id)!;
      const t4 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T4')!;
      const rentCost = firstT1.rentRef!.totalUahYear!;
      await page.addInitScript((value) => {
        if (!localStorage.getItem('sadyba.save.v39')) localStorage.setItem('sadyba.save.v39', value);
      }, await serializeSave(initial));
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor();
      await clickRegion(page, 'UA-05');
      const fields = page.locator('.mapa-fields-panel');
      const startRow = fields.locator(`[data-field-pick="${startParcelId}"]`);
      await expect.poll(() => startRow.count()).toBe(1);
      expect(await startRow.innerText()).toContain('Ділянка');
      expect(await startRow.innerText()).toContain('Ваше поле');
      await startRow.click();
      await expect.poll(() => fields.locator('.mapa-parcel-card').count()).toBe(1);
      expect(await fields.locator('[data-parcel-action]').evaluateAll((buttons) =>
        buttons.length === 2 && buttons.every((button) => (button as HTMLButtonElement).disabled))).toBe(true);

      const t4Row = fields.locator(`[data-field-pick="${t4.id}"]`);
      await t4Row.click();
      expect(await fields.locator('[data-parcel-action="rent"]').isDisabled()).toBe(true);
      expect(await fields.innerText()).toContain('відкриється пізніше');

      const cancelRow = fields.locator(`[data-field-pick="${cancelT1.id}"]`);
      await cancelRow.click();
      const balanceBeforeCancel = (await savedState(page))?.balance.UAH;
      await fields.locator('[data-parcel-action="rent"]').click();
      await fields.locator('[data-parcel-cancel]').click();
      expect((await savedState(page))?.balance.UAH).toBe(balanceBeforeCancel);
      expect((await savedState(page))?.catalog.parcels[cancelT1.id]).toBeUndefined();

      const rentRow = fields.locator(`[data-field-pick="${firstT1.id}"]`);
      await rentRow.click();
      await fields.locator('[data-parcel-action="rent"]').click();
      await expect.poll(() => fields.locator('[data-parcel-confirm]').count()).toBe(1);
      await fields.locator('[data-parcel-confirm]').dblclick();
      await expect.poll(async () => (await savedState(page))?.catalog.parcels[firstT1.id]?.mode).toBe('rented');
      await expect.poll(async () => (await savedState(page))?.balance.UAH).toBe(initial.balance.UAH - rentCost);
      expect((await savedState(page))?.ledger.filter((entry) => entry.targetFieldId === firstT1.id)).toHaveLength(1);
      await expect.poll(() => fields.locator(`[data-field-pick="${firstT1.id}"]`).innerText()).toContain('В оренді');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await page.locator('.mapa-control, .mapa-name-item, .mapa-field-item').evaluateAll((buttons) =>
        buttons.filter((button) => getComputedStyle(button).display !== 'none' && button.getClientRects().length > 0)
          .every((button) => button.getBoundingClientRect().height >= 44))).toBe(true);

      await page.reload();
      await clickRegion(page, 'UA-05');
      await expect.poll(async () => (await savedState(page))?.catalog.parcels[firstT1.id]?.mode).toBe('rented');
      await expect.poll(() => page.locator(`.mapa-fields-panel [data-field-pick="${firstT1.id}"]`).innerText()).toContain('В оренді');
    } finally { await page.close(); }
  }, 45_000);
});
