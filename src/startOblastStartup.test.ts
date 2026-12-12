import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { createInitialState } from './core/initialState';
import { createInitialStateV40 } from './core/initialStateV40';
import { serializeSave } from './core/save';
import type { WorldStateV41 } from './core/types';
import { getFreePort } from './testUtils/freePort';

const key = 'sadyba.save.v39';
let server: ViteDevServer;
let browser: Browser;
let url: string;

async function savedState(page: Page) {
  const text = await page.evaluate(() => localStorage.getItem('sadyba.save.v41'));
  return text === null ? null : JSON.parse(text).state as WorldStateV41;
}

async function legacySave(version: 27 | 36): Promise<string> {
  const envelope = JSON.parse(await serializeSave(createInitialState(42))) as {
    state: Record<string, unknown>; checksumSha256: string;
  };
  envelope.state.schemaVersion = version;
  delete envelope.state.catalog;
  envelope.checksumSha256 = '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope)));
  envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return JSON.stringify(envelope);
}

describe('вибір стартової області', () => {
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

  it('показує вибір без збереження і не записує його до вибору, навіть після перезавантаження', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(`${url}#/polya`);
      await page.locator('[data-start-screen]').waitFor();
      expect(await page.locator('[data-start-oblast]').count()).toBe(26);
      expect(await page.locator('[data-start-oblast="UA-30"]').count()).toBe(0);
      expect(await page.locator('[data-start-oblast="UA-32"]').getAttribute('aria-pressed')).toBe('true');
      expect(await page.locator('[data-action="start-game"]').isEnabled()).toBe(true);
      expect(await page.locator('.app-nav').count()).toBe(0);
      expect(new URL(page.url()).hash).toBe('#/polya');
      await page.waitForTimeout(2_000);
      expect(await page.evaluate(() => localStorage.length)).toBe(0);
      await page.reload();
      await page.locator('[data-start-screen]').waitFor();
      expect(await page.evaluate(() => localStorage.length)).toBe(0);
    } finally { await page.close(); }
  }, 20_000);

  it('зберігає вибір і прогрес без зміни початкової економіки', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(url);
      await page.locator('[data-start-oblast="UA-05"]').click();
      await page.locator('[data-action="start-game"]').click();
      await expect.poll(() => savedState(page)).not.toBeNull();
      const state = (await savedState(page))!;
      const initial = createInitialStateV40(undefined, 'UA-05');
      expect(state.schemaVersion).toBe(41);
      expect(state.catalog.startOblastId).toBe('UA-05');
      expect(state.catalog.worldSeed).toBe(initial.catalog.worldSeed);
      expect(state.balance).toEqual(initial.balance);
      expect(state.fields[0]).toEqual({ ...initial.fields[0], riskLossPct: 0, pestScoutedAtMinute: null });
      await page.locator('[data-action="pause"]').first().click();
      await expect.poll(async () => (await savedState(page))?.isPaused).toBe(true);
      await page.reload();
      await page.locator('[data-action="pause"]').first().waitFor();
      expect(await page.locator('[data-start-screen]').count()).toBe(0);
      expect((await savedState(page))?.catalog.startOblastId).toBe('UA-05');
      expect((await savedState(page))?.isPaused).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it('зберігає вибір при повторному рендері після зміни маршруту', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(url);
      await page.locator('[data-start-oblast="UA-46"]').click();
      const previousScreen = await page.locator('[data-start-screen]').elementHandle();
      await page.evaluate(() => { window.location.hash = '#/polya'; });
      await page.waitForFunction((screen) => !screen?.isConnected, previousScreen);
      const selected = page.locator('[data-start-oblast="UA-46"]');
      expect(await selected.getAttribute('aria-pressed')).toBe('true');
      expect(await selected.evaluate((element) => element === document.activeElement)).toBe(true);
      expect(await page.locator('[data-action="start-game"]').isEnabled()).toBe(true);
      await page.locator('[data-action="start-game"]').click();
      await expect.poll(async () => (await savedState(page))?.catalog.startOblastId).toBe('UA-46');
    } finally { await page.close(); }
  });

  it('відкриває наявні та мігровані збереження, а також резервну копію', async () => {
    const fixtures = [
      [key, await serializeSave(createInitialState())],
      ['sadyba.save.v36', await legacySave(36)],
      ['sadyba.save.v27', await legacySave(27)],
      ['sadyba.save.v27.backup', await legacySave(27)],
    ] as const;
    for (const [saveKey, value] of fixtures) {
      const page = await browser.newPage();
      try {
        await page.addInitScript((data) => localStorage.setItem(data.key, data.value), { key: saveKey, value });
        await page.goto(url);
        await page.locator('[data-action="pause"]').first().waitFor();
        expect(await page.locator('[data-start-screen]').count()).toBe(0);
        await expect.poll(async () => (await savedState(page))?.catalog.startOblastId).toBe('UA-32');
        expect((await savedState(page))?.schemaVersion).toBe(41);
      } finally { await page.close(); }
    }
  }, 30_000);

  it('не показує вибір і не перезаписує пошкоджений сейв', async () => {
    const page = await browser.newPage();
    try {
      await page.addInitScript((saveKey) => localStorage.setItem(saveKey, ''), key);
      await page.goto(url);
      await page.locator('.toast-error').first().waitFor();
      expect(await page.locator('[data-start-screen]').count()).toBe(0);
      expect(await page.evaluate((saveKey) => localStorage.getItem(saveKey), key)).toBe('');
    } finally { await page.close(); }
  });

  it('залишає кнопку видимою, коли список областей прокручено до кінця', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await page.goto(url);
      await page.locator('[data-start-screen]').waitFor();
      const start = page.locator('[data-action="start-game"]');
      await start.scrollIntoViewIfNeeded();
      expect(await start.isVisible()).toBe(true);
      const initial = await start.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, height: window.innerHeight };
      });
      expect(initial.top).toBeGreaterThanOrEqual(0);
      expect(initial.bottom).toBeLessThanOrEqual(initial.height);
      expect(await page.locator('.start-options').evaluate((list) => list.scrollTop)).toBe(0);

      await page.locator('.start-options').evaluate((list) => { list.scrollTop = list.scrollHeight; });
      const bounds = await page.evaluate(() => {
        const list = document.querySelector<HTMLElement>('.start-options')!;
        const last = list.querySelectorAll<HTMLElement>('[data-start-oblast]');
        const option = last[last.length - 1]!.getBoundingClientRect();
        const listRect = list.getBoundingClientRect();
        const button = document.querySelector<HTMLElement>('[data-action="start-game"]')!.getBoundingClientRect();
        return {
          optionTop: option.top, optionBottom: option.bottom,
          listTop: listRect.top, listBottom: listRect.bottom,
          buttonTop: button.top, buttonBottom: button.bottom, height: window.innerHeight,
        };
      });
      expect(bounds.optionTop).toBeGreaterThanOrEqual(Math.max(0, bounds.listTop));
      expect(bounds.optionBottom).toBeLessThanOrEqual(bounds.listBottom);
      expect(bounds.optionBottom).toBeLessThanOrEqual(bounds.buttonTop);
      expect(bounds.buttonTop).toBeGreaterThanOrEqual(0);
      expect(bounds.buttonBottom).toBeLessThanOrEqual(bounds.height);
    } finally { await page.close(); }
  });

  it('доступний клавіатурою та має достатні цілі на вузькому екрані', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await page.goto(url);
      await page.locator('[data-start-screen]').waitFor();
      expect(await page.locator('[data-start-oblast]').first().evaluate((el) => el === document.activeElement)).toBe(true);
      await page.keyboard.press('Tab');
      expect(await page.locator('[data-start-oblast]').nth(1).evaluate((el) => el === document.activeElement)).toBe(true);
      await page.keyboard.press('Space');
      const selected = page.locator('[data-start-oblast][aria-pressed="true"]');
      expect(await selected.count()).toBe(1);
      await page.keyboard.press('Tab');
      expect(await page.locator('[data-start-oblast]').nth(2).evaluate((el) => el === document.activeElement)).toBe(true);
      await page.locator('[data-action="start-game"]').focus();
      expect(await page.locator('[data-action="start-game"]').evaluate((el) => el === document.activeElement)).toBe(true);
      const boxes = await page.locator('[data-start-screen] button').evaluateAll((buttons) =>
        buttons.map((button) => ({ width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height })));
      expect(boxes.every(({ width, height }) => width >= 44 && height >= 44)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.keyboard.press('Enter');
      await expect.poll(() => savedState(page)).not.toBeNull();
    } finally { await page.close(); }
  });

  it('показує екран повороту на телефоні в портретній орієнтації', async () => {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await page.goto(url);
      await page.locator('[data-start-screen]').waitFor();
      const overlay = page.locator('[data-rotate-overlay]');
      await expect.poll(() => overlay.isVisible()).toBe(true);
      expect(await overlay.textContent()).toContain('Поверніть телефон');
      expect(await page.locator('html').getAttribute('data-rotate')).toBe('needed');
      const start = page.locator('[data-action="start-game"]');
      const point = await start.evaluate((button) => {
        const bounds = button.getBoundingClientRect();
        return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
      });
      expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-rotate-overlay]') !== null, point)).toBe(true);
    } finally { await page.close(); }
  });
});
