import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { createInitialState } from './core/initialState';
import { serializeSave } from './core/save';
import { getFreePort } from './testUtils/freePort';

const saveKey = 'sadyba.save.v39';
const viewports = [
  { width: 852, height: 393, layout: 'phone', phone: true },
  { width: 780, height: 360, layout: 'phone', phone: true },
  { width: 667, height: 375, layout: 'phone', phone: true },
  { width: 1280, height: 800, layout: 'desktop', phone: false },
  { width: 1920, height: 1080, layout: 'desktop', phone: false },
] as const;

let server: ViteDevServer;
let browser: Browser;
let url: string;

vi.setConfig({ hookTimeout: 60_000 });

async function seed(page: Page, state = createInitialState(42, 'UA-32')): Promise<void> {
  const value = await serializeSave(state);
  await page.addInitScript((data) => localStorage.setItem(data.key, data.value), { key: saveKey, value });
}

async function openPage(
  viewport: { width: number; height: number },
  phone: boolean,
): Promise<Page> {
  return browser.newPage({
    viewport,
    reducedMotion: 'reduce',
    ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
  });
}

async function chromeCoverage(page: Page): Promise<number> {
  return page.evaluate(() => {
    let covered = 0; let total = 0;
    for (let y = 4; y < innerHeight; y += 12) for (let x = 4; x < innerWidth; x += 12) {
      total += 1;
      const el = document.elementFromPoint(x, y);
      if (el?.closest('[data-ui-chrome], .panel-sheet')) covered += 1;
    }
    return covered / total;
  });
}

async function expectMapAndNavigation(
  page: Page,
  layout: 'phone' | 'desktop',
): Promise<void> {
  const geometry = await page.evaluate(() => {
    const root = document.documentElement;
    const overlay = document.querySelector<HTMLElement>('[data-rotate-overlay]');
    const overlayRect = overlay?.getBoundingClientRect();
    const visual = document.querySelector<HTMLElement>('.mapa-svg');
    const visualRect = visual?.getBoundingClientRect();
    const nav = document.querySelector<HTMLElement>('.app-nav');
    const track = document.querySelector<HTMLElement>('.app-nav-track');
    const navRect = nav?.getBoundingClientRect();
    const safeProbe = document.createElement('div');
    safeProbe.style.cssText = 'position:fixed;bottom:env(safe-area-inset-bottom, 0px);left:env(safe-area-inset-left, 0px);right:env(safe-area-inset-right, 0px)';
    document.body.append(safeProbe);
    const safeStyle = getComputedStyle(safeProbe);
    const safe = { bottom: Number.parseFloat(safeStyle.bottom), left: Number.parseFloat(safeStyle.left), right: Number.parseFloat(safeStyle.right) };
    safeProbe.remove();
    const controls = [...document.querySelectorAll<HTMLElement>('[data-nav-item], [data-nav-more]')]
      .filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom,
          width: rect.width, height: rect.height,
        };
      });
    const hud = document.querySelector<HTMLElement>('.app-hud');
    const hudRect = hud?.getBoundingClientRect();
    return {
      layout: root.dataset.layout,
      rotate: root.dataset.rotate,
      overlayVisible: !!overlay && !overlay.hidden && getComputedStyle(overlay).display !== 'none'
        && getComputedStyle(overlay).visibility !== 'hidden' && !!overlayRect && overlayRect.width > 0 && overlayRect.height > 0,
      visual: visualRect && { x: visualRect.x, y: visualRect.y, width: visualRect.width, height: visualRect.height },
      nav: navRect && { x: navRect.x, y: navRect.y, width: navRect.width, height: navRect.height },
      safe,
      track: track && { scrollWidth: track.scrollWidth, clientWidth: track.clientWidth, scrollHeight: track.scrollHeight, clientHeight: track.clientHeight },
      controls,
      hudHeight: hudRect?.height,
      documentWidth: document.documentElement.scrollWidth,
    };
  });
  expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.visual?.width ?? 0);
  expect(geometry.layout).toBe(layout);
  expect(geometry.rotate).not.toBe('needed');
  expect(geometry.overlayVisible).toBe(false);
  expect(geometry.hudHeight).toBeLessThanOrEqual(layout === 'phone' ? 48 : 60);
  expect(geometry.visual).toBeDefined();
  expect(Math.abs(geometry.visual!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(geometry.visual!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(geometry.visual!.width - (await page.evaluate(() => innerWidth)))).toBeLessThanOrEqual(1);
  expect(Math.abs(geometry.visual!.height - (await page.evaluate(() => innerHeight)))).toBeLessThanOrEqual(1);
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(Math.abs(geometry.nav!.y + geometry.nav!.height - (viewport.height - geometry.safe.bottom))).toBeLessThanOrEqual(1);
  expect(geometry.nav!.x).toBeGreaterThanOrEqual(-1);
  expect(geometry.nav!.x + geometry.nav!.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(geometry.nav!.width).toBeGreaterThanOrEqual(viewport.width * 0.9 - geometry.safe.left - geometry.safe.right);
  expect(geometry.nav!.height).toBeLessThanOrEqual(layout === 'phone' ? 72 : 80);
  expect(geometry.track?.scrollWidth).toBeLessThanOrEqual((geometry.track?.clientWidth ?? 0) + 1);
  expect(geometry.track?.scrollHeight).toBeLessThanOrEqual((geometry.track?.clientHeight ?? 0) + 1);
  expect(geometry.controls.length).toBeGreaterThan(0);
  for (const control of geometry.controls) {
    expect(control.width).toBeGreaterThanOrEqual(44);
    expect(control.height).toBeGreaterThanOrEqual(44);
    expect(control.left).toBeGreaterThanOrEqual(-1);
    expect(control.top).toBeGreaterThanOrEqual(-1);
    expect(control.right).toBeLessThanOrEqual((await page.evaluate(() => innerWidth)) + 1);
    expect(control.bottom).toBeLessThanOrEqual((await page.evaluate(() => innerHeight)) + 1);
  }
  expect(1 - await chromeCoverage(page)).toBeGreaterThanOrEqual(0.6);
}

async function expectSheetBounds(page: Page, sheetId: string): Promise<void> {
  await expect.poll(() => page.evaluate((id) => {
    const sheet = document.querySelector<HTMLElement>(`[data-sheet="${id}"]`);
    const nav = document.querySelector('.app-nav')?.getBoundingClientRect();
    const hud = document.querySelector('.app-hud')?.getBoundingClientRect();
    if (!sheet || !nav || !hud) return false;
    const rect = sheet.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.left >= -1
      && rect.right <= innerWidth + 1 && rect.top >= hud.bottom - 1 && rect.bottom <= nav.top + 1;
  }, sheetId)).toBe(true);
}

async function openNavAction(page: Page, action: 'open-journal' | 'open-settings'): Promise<void> {
  await page.locator(`.app-hud [data-action="${action}"]`).click();
}

describe('ігрова розкладка при старті', () => {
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

  it.each(viewports)('вміщує мапу, рейку та вкладки при $width×$height', async (viewport) => {
    const page = await openPage(viewport, viewport.phone);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    try {
      await seed(page);
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor({ state: 'visible' });
      if (viewport.phone && viewport.height <= 500) {
        const adviser = page.locator('details.adviser-expand');
        if (await adviser.count()) expect(await adviser.evaluate((element: HTMLDetailsElement) => element.open)).toBe(false);
      }
      await expectMapAndNavigation(page, viewport.layout);
      await page.goto(`${url}#/mapa/hospodarstvo`);
      const farm = page.locator('[data-sheet="hospodarstvo"][data-sheet-state="half"]');
      await farm.waitFor({ state: 'visible' });
      await page.locator('.mapa-svg').waitFor({ state: 'visible' });
      await expectSheetBounds(page, 'hospodarstvo');
      const farmTargets = await farm.locator('button, a').evaluateAll((elements) =>
        elements.filter((element) => element.getClientRects().length > 0).map((element) => {
          const rect = element.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        }));
      expect(farmTargets.every(({ width, height }) => width >= 44 && height >= 44)).toBe(true);
      expect(await farm.locator('[data-sadyba-tab="pererobka"]').evaluate((tab) => {
        const range = document.createRange();
        range.selectNodeContents(tab);
        return range.getClientRects().length;
      })).toBe(1);
      const uncoveredWidthRatio = await farm.evaluate((element) => element.getBoundingClientRect().left / innerWidth);
      expect(uncoveredWidthRatio).toBeGreaterThanOrEqual(viewport.phone ? 0.45 : 0.55);

      const routes = [
        { id: 'mapa', sheet: null },
        { id: 'polya', sheet: 'polya' },
        { id: 'tekhnika', sheet: 'tekhnika' },
        { id: 'pratsivnyky', sheet: 'pratsivnyky' },
        { id: 'bazar', sheet: 'bazar' },
      ] as const;
      for (const { id, sheet } of routes) {
        await page.locator(`.app-nav [data-route="${id}"]`).click();
        await expect.poll(() => page.evaluate(() => location.hash)).toMatch(new RegExp(`^#/${id}(?:/|$)`));
        if (sheet) {
          await page.locator(`[data-sheet="${sheet}"]`).waitFor({ state: 'visible' });
          await expectSheetBounds(page, sheet);
        } else {
          await page.locator('.mapa-svg').waitFor({ state: 'visible' });
        }
      }

      await page.locator('[data-nav-more]').click();
      await page.locator('#more-sheet [data-route="bazar"]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/bazar');
      await openNavAction(page, 'open-journal');
      const journal = page.locator('#journal-sheet');
      await journal.waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await expect.poll(() => journal.count()).toBe(0);
      expect(await page.locator('.app-hud [data-action="open-journal"]')
        .evaluate((element) => document.activeElement === element)).toBe(true);

      await openNavAction(page, 'open-settings');
      const settings = page.locator('#settings-sheet');
      await settings.waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await expect.poll(() => settings.count()).toBe(0);
      expect(await page.locator('.app-hud [data-action="open-settings"]')
        .evaluate((element) => document.activeElement === element)).toBe(true);
      expect(errors).toEqual([]);
    } finally { await page.close(); }
  }, 60_000);

  it('показує мапу без панелі, а вибір Київщини відкриває екран області', async () => {
    const page = await openPage({ width: 852, height: 393 }, true);
    try {
      await seed(page);
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor({ state: 'visible' });
      expect(await page.locator('[data-sheet="mapa"]:visible').count()).toBe(0);
      expect(1 - await chromeCoverage(page)).toBeGreaterThanOrEqual(0.6);
      const visibleRatio = await page.locator('.mapa-svg').evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const nav = document.querySelector('.app-nav')!.getBoundingClientRect();
        const hud = document.querySelector('.app-hud')!.getBoundingClientRect();
        const left = Math.max(rect.left, 0);
        const top = Math.max(rect.top, hud.bottom);
        const right = Math.min(rect.right, innerWidth);
        const bottom = Math.min(rect.bottom, nav.top, innerHeight);
        return Math.max(0, right - left) * Math.max(0, bottom - top) / (rect.width * rect.height);
      });
      expect(visibleRatio).toBeGreaterThanOrEqual(0.6);
      expect(await page.locator('.mapa-control').evaluateAll((buttons) =>
        buttons.every((button) => button.textContent?.trim() !== '←'))).toBe(true);
      await page.locator('[data-country-region="UA-32"]').focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-region-screen="UA-32"]').waitFor({ state: 'visible' });
      expect(await page.locator('.mapa-svg').count()).toBe(0);
      expect(new URL(page.url()).hash).toBe('#/mapa/oblast/UA-32');
      await page.keyboard.press('Escape');
      await page.locator('.mapa-svg').waitFor({ state: 'visible' });
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
    } finally { await page.close(); }
  }, 60_000);

  it('відкриває вкладки господарства, а пальне доступне на складі', async () => {
    const page = await openPage({ width: 852, height: 393 }, true);
    try {
      await seed(page);
      for (const tab of ['sklad', 'tvaryny', 'pererobka', 'rozvytok']) {
        await page.goto(`${url}#/mapa/hospodarstvo/${tab}`);
        const sheet = page.locator('[data-sheet="hospodarstvo"]');
        await sheet.waitFor({ state: 'visible' });
        await expect.poll(() => sheet.getAttribute('data-sheet-state')).toMatch(/^(half|full)$/);
        expect(await page.locator(`[data-sadyba-tab="${tab}"]`).getAttribute('aria-current')).toBe('page');
        // DEC-118 (#48, розділ 8): спільного бака й «Купити пальне» на складі більше немає; склад показує «Склади й ангари», пальне купують лише на АЗС.
        if (tab === 'sklad') {
          await page.locator('[data-sites]').waitFor({ state: 'visible' });
          expect(await page.locator('[data-buy-fuel]').count()).toBe(0);
        }
      }
    } finally { await page.close(); }
  }, 60_000);

  it('показує екран повороту лише в портретній орієнтації телефона та зберігає вкладку', async () => {
    const page = await openPage({ width: 393, height: 852 }, true);
    try {
      await seed(page);
      await page.goto(`${url}#/mapa/hospodarstvo/sklad`);
      const overlay = page.locator('[data-rotate-overlay]');
      await overlay.waitFor({ state: 'visible' });
      expect(await overlay.textContent()).toContain('Поверніть телефон');
      expect(await page.locator('html').getAttribute('data-rotate')).toBe('needed');
      const routeBefore = await page.evaluate(() => location.hash);
      for (const selector of ['.app-nav', '.app-hud']) {
        const point = await page.locator(selector).evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + Math.min(rect.height / 2, 80) };
        });
        expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-rotate-overlay]') !== null, point)).toBe(true);
        await page.mouse.click(point.x, point.y);
        expect(await page.evaluate(() => location.hash)).toBe(routeBefore);
      }
      expect(await page.locator('[data-action="pause"]').count()).toBe(0);

      await page.setViewportSize({ width: 852, height: 393 });
      await expect.poll(() => page.locator('[data-rotate-overlay]').isVisible()).toBe(false);
      expect(await page.locator('html').getAttribute('data-layout')).toBe('phone');
      expect(await page.locator('html').getAttribute('data-rotate')).not.toBe('needed');
      expect(await page.locator('[data-sheet="hospodarstvo"]').getAttribute('data-sheet-state')).toBe('half');
      expect(await page.locator('[data-sadyba-tab="sklad"]').getAttribute('aria-current')).toBe('page');
      expect(1 - await chromeCoverage(page)).toBeGreaterThanOrEqual(0.3);
      await page.locator('[data-sheet="hospodarstvo"] [data-sheet-toggle]').click();
      await expect.poll(() => page.locator('[data-sheet="hospodarstvo"]').getAttribute('data-sheet-state')).toBe('full');

      await page.setViewportSize({ width: 393, height: 852 });
      await expect.poll(() => page.locator('[data-rotate-overlay]').isVisible()).toBe(true);
      expect(await page.locator('[data-action="pause"]').count()).toBe(0);
      await page.setViewportSize({ width: 852, height: 393 });
      await expect.poll(() => page.locator('[data-rotate-overlay]').isVisible()).toBe(false);
      expect(await page.locator('[data-sheet="hospodarstvo"]').getAttribute('data-sheet-state')).toBe('full');
      expect(await page.locator('[data-sadyba-tab="sklad"]').getAttribute('aria-current')).toBe('page');
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor({ state: 'visible' });
      expect(1 - await chromeCoverage(page)).toBeGreaterThanOrEqual(0.6);
    } finally { await page.close(); }
  }, 60_000);

  it('не блокує вузьке портретне вікно зі звичайним вказівником', async () => {
    const page = await openPage({ width: 800, height: 1280 }, false);
    try {
      await seed(page);
      await page.goto(`${url}#/mapa`);
      await page.locator('.mapa-svg').waitFor({ state: 'visible' });
      expect(await page.locator('[data-rotate-overlay]').isVisible()).toBe(false);
      expect(await page.locator('html').getAttribute('data-layout')).toBe('phone');
      expect(await page.locator('.app-nav').isVisible()).toBe(true);
    } finally { await page.close(); }
  }, 60_000);

  it('зберігає офлайн-звіт до перегляду й закриття', async () => {
    const page = await openPage({ width: 852, height: 393 }, true);
    const state = createInitialState(42, 'UA-32');
    state.lastRealTimestamp = Date.now() - 2 * 60 * 60_000;
    try {
      await seed(page, state);
      await page.goto(`${url}#/mapa`);
      const report = page.locator('#weekly-summary-sheet');
      await report.waitFor({ state: 'visible' });
      expect(await report.textContent()).toContain('Поки вас не було');
      await page.reload();
      await report.waitFor({ state: 'visible' });
      expect(await report.textContent()).toContain('Поки вас не було');
      await report.locator('[data-action="close-period-report"] svg').click();
      await expect.poll(() => report.count()).toBe(0);
      await expect.poll(() => page.evaluate(() => {
        const save = localStorage.getItem('sadyba.save.v41');
        return save ? JSON.parse(save).state.pendingReturnReport : undefined;
      })).toBeNull();
      await page.reload();
      await page.locator('.mapa-svg').waitFor();
      expect(await report.count()).toBe(0);
    } finally { await page.close(); }
  }, 60_000);

  it('перенаправляє застарілі маршрути та перевіряє клавіатуру й маніфест', async () => {
    for (const [legacy, canonical] of [
      ['komora', 'mapa/hospodarstvo/sklad'],
      ['tvaryny', 'mapa/hospodarstvo/tvaryny'],
      ['budivli', 'mapa/hospodarstvo/rozvytok'],
      ['dvir', 'mapa/hospodarstvo'],
      ['dvir/sklad', 'mapa/hospodarstvo/sklad'],
      ['dvir/unknown', 'mapa/hospodarstvo'],
      ['roslyny', 'polya'],
      ['rada', 'mapa'],
      ['dovidka', 'mapa'],
      ['meriia', 'mapa'],
    ]) {
      const page = await openPage({ width: 852, height: 393 }, true);
      try {
        await seed(page);
        await page.goto(`${url}#/${legacy}`);
        await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#/${canonical}`);
      } finally { await page.close(); }
    }

    const desktop = await openPage({ width: 1280, height: 800 }, false);
    const phone = await openPage({ width: 852, height: 393 }, true);
    try {
      await seed(desktop);
      await desktop.goto(`${url}#/mapa`);
      await desktop.locator('.app-nav [data-route="mapa"]').focus();
      await desktop.keyboard.press('End');
      await expect.poll(() => desktop.evaluate(() => document.activeElement?.hasAttribute('data-nav-more'))).toBe(true);
      await desktop.keyboard.press('Home');
      await expect.poll(() => desktop.evaluate(() => document.activeElement?.hasAttribute('data-map-step-toggle'))).toBe(true);
      await desktop.keyboard.press('ArrowRight');
      await expect.poll(() => desktop.evaluate(() => document.activeElement?.hasAttribute('data-decisions'))).toBe(true);

      await seed(phone);
      await phone.goto(`${url}#/mapa`);
      await phone.locator('.app-nav [data-route="mapa"]').focus();
      await phone.keyboard.press('End');
      expect(await phone.locator('[data-nav-more]').evaluate((element) => document.activeElement === element)).toBe(true);
      const manifest = await desktop.request.get(`${url}manifest.webmanifest`);
      expect(manifest.ok()).toBe(true);
      expect((await manifest.json()).orientation).toBe('landscape');
    } finally {
      await desktop.close();
      await phone.close();
    }
  }, 60_000);
});
