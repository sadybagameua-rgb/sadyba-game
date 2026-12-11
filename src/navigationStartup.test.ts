import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { serializeSave } from './core/save';
import { createStaffedState } from './testUtils/staffingFixture';
import { getFreePort } from './testUtils/freePort';

const key = 'sadyba.save.v39';
let server: ViteDevServer;
let browser: Browser;
let url: string;

async function seed(page: Page, saveKey: string, value: string): Promise<void> {
  await page.addInitScript((data) => {
    if (!sessionStorage.getItem('test-seeded')) {
      localStorage.setItem(data.key, data.value);
      sessionStorage.setItem('test-seeded', '1');
    }
  }, { key: saveKey, value });
}

async function legacySave(): Promise<string> {
  const envelope = JSON.parse(await serializeSave(createStaffedState())) as {
    state: Record<string, unknown> & { workers: Record<string, unknown>[] }; checksumSha256: string;
  };
  envelope.state.schemaVersion = 37;
  envelope.state.seasonComplete = true;
  for (const worker of envelope.state.workers) {
    delete worker.hiredAtMinute; delete worker.workedHours; delete worker.fatiguePct; delete worker.training;
  }
  envelope.checksumSha256 = '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope)));
  envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return JSON.stringify(envelope);
}

describe('навігація v2 та налаштування', () => {
  beforeAll(async () => {
    const port = await getFreePort();
    server = await createServer({ configFile: 'vite.config.ts', logLevel: 'silent', server: { host: '127.0.0.1', port, strictPort: true, hmr: false } });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('VITE_ADDRESS_MISSING');
    url = `http://127.0.0.1:${address.port}/sadyba-game/`;
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  }, 60_000);
  afterAll(async () => { await browser?.close(); await server?.close(); });

  it('показує десять маршрутів, заглушки, клавіатуру й налаштування', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await seed(page, key, await serializeSave(createStaffedState()));
      await page.goto(`${url}#/mapa`);
      const nav = page.locator('.bottom-nav-track [data-route]');
      await expect.poll(() => nav.count()).toBe(10);
      expect((await nav.allTextContents()).map((text) => text.trim())).toEqual(['Мапа', 'Поля', 'Техніка', 'Працівники', 'Тварини', 'Рослини', 'Комора', 'Базар', 'Будівлі', 'Довідка']);
      expect(await page.locator('[data-route="dvir"], [data-route="rada"], [data-route="meriia"]').count()).toBe(0);
      expect(await page.locator('.app-brand').getAttribute('href')).toBe('#/dvir');
      await page.locator('.app-brand').click();
      await expect.poll(() => page.locator('.app-brand').getAttribute('aria-current')).toBe('page');
      for (const route of ['rada', 'meriia']) {
        await page.evaluate((id) => { location.hash = `#/${id}`; }, route);
        await page.locator(`[data-section-stub="${route}"]`).waitFor();
        expect(await page.locator(`[data-section-stub="${route}"]`).textContent()).toContain('Перехідний розділ');
      }
      const soon = page.locator('[data-route="roslyny"]');
      expect(await soon.getAttribute('data-section-status')).toBe('soon');
      expect(await soon.getAttribute('title')).toBe("Розділ з'явиться пізніше");
      const ready = page.locator('[data-route="mapa"]');
      expect(await ready.getAttribute('data-section-status')).toBe('ready');
      expect(await soon.evaluate((el) => getComputedStyle(el).color)).not.toBe(await ready.evaluate((el) => getComputedStyle(el).color));
      await soon.focus();
      expect(await soon.evaluate((el) => document.activeElement === el)).toBe(true);
      await page.keyboard.press('Tab');
      await soon.focus();
      expect(await soon.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
      await ready.focus();
      await page.keyboard.press('End');
      await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-route'))).toBe('dovidka');
      await page.keyboard.press('Home');
      await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-route'))).toBe('mapa');
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-route'))).toBe('polya');
      await page.keyboard.press('ArrowLeft');
      await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-route'))).toBe('mapa');
      await soon.click();
      await page.locator('[data-section-stub="roslyny"]').waitFor();
      expect(new URL(page.url()).hash).toBe('#/roslyny');
      expect(await page.locator('[data-section-stub="roslyny"]').textContent()).toContain('пізніше');

      await page.locator('[data-action="open-settings"]').click();
      const dialog = page.locator('[role="dialog"]').filter({ hasText: 'Налаштування' });
      await dialog.waitFor();
      expect(await dialog.locator('[data-donate]').getAttribute('data-donate-mode')).toBe('soon');
      expect(await dialog.locator('a[href]').count()).toBe(0);
      await page.keyboard.press('Escape');
      await expect.poll(() => dialog.count()).toBe(0);
      expect(await page.locator('[data-action="open-settings"]').evaluate((el) => document.activeElement === el)).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it('зберігає маршрут і доступність на телефоні', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    try {
      await seed(page, key, await serializeSave(createStaffedState()));
      await page.goto(`${url}#/dovidka`);
      await page.locator('[data-section-stub="dovidka"]').waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await expect.poll(() => page.locator('[data-route="dovidka"]').evaluate((el) => {
        const item = el.getBoundingClientRect(); const track = el.closest('.bottom-nav-track')!.getBoundingClientRect();
        return item.left >= track.left && item.right <= track.right;
      })).toBe(true);
      await page.locator('[data-action="open-settings"]').click();
      const dialog = page.locator('[role="dialog"]').filter({ hasText: 'Налаштування' });
      await dialog.waitFor();
      for (const locator of [page.locator('[data-action="open-settings"]'), dialog.locator('[data-donate]'), dialog.locator('[data-action="close-settings"]')]) {
        const box = await locator.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(44); expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.keyboard.press('Escape');
      await page.evaluate(() => { location.hash = '#/roslyny'; });
      await page.locator('[data-section-stub="roslyny"]').waitFor();
      await page.reload();
      await page.locator('[data-section-stub="roslyny"]').waitFor();
    } finally { await page.close(); }
  }, 30_000);

  it('мігрує v37 без сезонного шлюзу й не змінює старий сейв', async () => {
    const page = await browser.newPage();
    const legacy = await legacySave();
    try {
      await seed(page, 'sadyba.save.v37', legacy);
      await page.goto(`${url}#/tekhnika/kupivlia`);
      await page.locator('[data-fleet-offer="M-11"]').waitFor();
      expect(await page.locator('[data-start-screen]').count()).toBe(0);
      await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), key)).not.toBeNull();
      const state = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), key))!).state;
      expect(state.schemaVersion).toBe(39);
      expect(state).not.toHaveProperty('seasonComplete');
      expect(state.workers.every((worker: { hiredAtMinute: number }) => worker.hiredAtMinute === 0)).toBe(true);
      expect(await page.evaluate(() => localStorage.getItem('sadyba.save.v37'))).toBe(legacy);
      expect(await page.locator('[data-fleet-buy="M-11"]').isEnabled()).toBe(true);
      expect(await page.locator('[data-fleet-offer="M-11"]').textContent()).not.toContain('завершіть сезон');
    } finally { await page.close(); }
  }, 30_000);
});
