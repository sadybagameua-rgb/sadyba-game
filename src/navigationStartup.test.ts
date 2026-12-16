import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { serializeSave } from './core/save';
import { createInitialState } from './core/initialState';
import { executeCommand } from './core/engine';
import type { Command } from './core/types';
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

describe('навігація v3 та налаштування', () => {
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

  it('показує вкладки й «Ще» у десктопному доці', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await seed(page, key, await serializeSave(createStaffedState()));
      await page.goto(url);
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
      const visibleRoutes = await page.locator('.app-nav [data-route]').evaluateAll((items) =>
        items.filter((item) => item.getClientRects().length > 0).map((item) => item.getAttribute('data-route')));
      expect(visibleRoutes).toEqual(['mapa', 'zemlia', 'polya', 'tekhnika', 'pratsivnyky', 'bazar']);
      const visibleItems = await page.locator('.app-nav [data-nav-item]').evaluateAll((items) =>
        items.filter((item) => item.getClientRects().length > 0).map((item) => item.getAttribute('data-nav-item')));
      expect(visibleItems).toEqual(['mapa', 'zemlia', 'polya', 'tekhnika', 'pratsivnyky', 'tvaryny', 'sklady', 'bazar', 'finansy']);
      expect(await page.locator('[data-section-stub], [data-section-status="soon"], [data-section-status="transitional"]').count()).toBe(0);
      expect(await page.locator('.app-nav').evaluate((element) => element.getBoundingClientRect().height)).toBeLessThanOrEqual(80);
      expect(await page.locator('.app-brand').count()).toBe(0);
      expect(await page.locator('.app-hud [data-action="open-journal"]').count()).toBe(1);
      expect(await page.locator('.app-hud [data-action="open-settings"]').count()).toBe(1);

      const first = page.locator('.app-nav [data-route="mapa"]');
      await first.focus();
      await page.keyboard.press('End');
      await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-nav-more'))).toBe(true);
      await page.keyboard.press('Home');
      await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-map-step-toggle'))).toBe(true);
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-decisions'))).toBe(true);
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-route'))).toBe('mapa');

      const settings = page.locator('.app-hud [data-action="open-settings"]');
      await settings.click();
      const dialog = page.locator('#settings-sheet');
      await dialog.waitFor();
      expect(await dialog.locator('[data-donate]').getAttribute('data-donate-mode')).toBe('soon');
      expect(await dialog.locator('a[href]').count()).toBe(0);
      await page.keyboard.press('Escape');
      await expect.poll(() => dialog.count()).toBe(0);
      expect(await settings.evaluate((element) => document.activeElement === element)).toBe(true);

      const journal = page.locator('.app-hud [data-action="open-journal"]');
      await journal.click();
      const journalDialog = page.locator('#journal-sheet');
      await journalDialog.waitFor();
      await page.keyboard.press('Escape');
      await expect.poll(() => journalDialog.count()).toBe(0);
      expect(await journal.evaluate((element) => document.activeElement === element)).toBe(true);
    } finally { await page.close(); }
  }, 30_000);

  it('відкриває Торгівлю й налаштування на телефоні та перенаправляє старі маршрути', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await seed(page, key, await serializeSave(createStaffedState()));
      await page.goto(`${url}#/dovidka`);
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
      await page.locator('[data-nav-more]').waitFor();
      expect(await page.locator('.app-nav').evaluate((element) => element.getBoundingClientRect().height)).toBeLessThanOrEqual(72);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      await page.locator('.app-nav [data-route="bazar"]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/bazar');
      await page.locator('[data-sheet="bazar"]').waitFor();
      await page.locator('.app-nav [data-route="mapa"]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa');
      await page.locator('[data-nav-more]').click();
      await page.locator('#more-sheet [data-route="bazar"]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/bazar');
      await page.locator('[data-sheet="bazar"]').waitFor();

      const settings = page.locator('.app-hud [data-action="open-settings"]');
      await settings.click();
      const dialog = page.locator('#settings-sheet');
      await dialog.waitFor();
      for (const locator of [page.locator('[data-nav-more]'), dialog.locator('[data-donate]'), dialog.locator('[data-action="close-settings"]')]) {
        const box = await locator.boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.keyboard.press('Escape');
      await expect.poll(() => dialog.count()).toBe(0);
      expect(await settings.evaluate((element) => document.activeElement === element)).toBe(true);

      for (const [legacy, canonical] of [
        ['komora', 'mapa/hospodarstvo/sklad'],
        ['tvaryny', 'mapa/hospodarstvo/tvaryny'],
        ['budivli', 'mapa/hospodarstvo/rozvytok'],
        ['dvir', 'mapa/hospodarstvo'],
        ['dvir/pererobka', 'mapa/hospodarstvo/pererobka'],
        ['dvir/unknown', 'mapa/hospodarstvo'],
        ['roslyny', 'polya'],
        ['rada', 'mapa'],
      ]) {
        await page.evaluate((route) => { location.hash = `#/${route}`; }, legacy);
        await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#/${canonical}`);
      }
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
      await expect.poll(() => page.evaluate(() => localStorage.getItem('sadyba.save.v41'))).not.toBeNull();
      const saved = await page.evaluate(() => localStorage.getItem('sadyba.save.v41'));
      const state = JSON.parse(saved!).state;
      expect(state.schemaVersion).toBe(41);
      expect(state).not.toHaveProperty('seasonComplete');
      expect(state.workers.every((worker: { hiredAtMinute: number }) => worker.hiredAtMinute === 0)).toBe(true);
      expect(await page.evaluate(() => localStorage.getItem('sadyba.save.v37'))).toBe(legacy);
      expect(await page.locator('[data-fleet-buy="M-11"]').isEnabled()).toBe(true);
      expect(await page.locator('[data-fleet-offer="M-11"]').textContent()).not.toContain('завершіть сезон');
    } finally { await page.close(); }
  }, 30_000);

  it('відновлює стан v39 зі сховища та зберігає його після перезапуску', async () => {
    const page = await browser.newPage();
    const legacy = createStaffedState();
    legacy.developmentStage = 2;
    legacy.unlockedRegions.push('R-02');
    legacy.field = {
      ...legacy.field, leased: true, soilAnalyzed: true, cropId: 'C-08',
      stage: 'GROWING', progressPct: 37, growthRemainingMinutes: 12_345,
    };
    legacy.batches.push({
      batchId: 'legacy-batch', skuCode: 'SKU-26', quantityTons: 17.5, reservedTons: 0,
      moisturePct: 12, qualityPct: 96, harvestedAtMinute: legacy.gameMinute,
      expiresAtMinute: legacy.gameMinute + 90_000, storageId: 'ST-LOCAL',
    });
    const serialized = await serializeSave(legacy);
    try {
      await seed(page, key, serialized);
      await page.goto(url);
      await expect.poll(() => page.evaluate(() => localStorage.getItem('sadyba.save.v41'))).not.toBeNull();
      expect(await page.locator('[data-start-screen]').count()).toBe(0);
      expect(await page.evaluate(() => localStorage.getItem('sadyba.save.v39'))).toBe(serialized);
      await page.reload();
      const saved = await page.evaluate(() => localStorage.getItem('sadyba.save.v41'));
      const state = JSON.parse(saved!).state;
      expect(state.balance).toEqual(legacy.balance);
      expect(state.developmentStage).toBe(legacy.developmentStage);
      expect(state.fields[0]).toMatchObject({
        fieldId: 'FIELD-01', tenure: 'LEASED', cropId: 'C-08', stage: 'GROWING',
        progressPct: 37, growthRemainingMinutes: 12_345,
      });
      expect(state.batches).toEqual([{ ...legacy.batches[0], cycleRef: null }]);
      expect(await page.locator('[data-start-screen]').count()).toBe(0);
    } finally { await page.close(); }
  }, 30_000);

  it('завантажує стан v39 без конверта з попереднього ключа', async () => {
    const page = await browser.newPage();
    let legacy = createInitialState(42);
    const run = (command: Command): void => {
      const result = executeCommand(legacy, command);
      if (!result.ok) throw new Error(`LEGACY_SETUP_FAILED:${command.commandType}:${result.code}`);
      legacy = result.state;
    };
    const advance = (minutes: number): void => run({
      commandKey: `legacy-time-${legacy.gameMinute}`, commandType: 'ADVANCE_TIME',
      payload: { minutes }, issuedAtGameMinute: legacy.gameMinute,
    });
    run({ commandKey: 'legacy-rent', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: legacy.gameMinute });
    run({ commandKey: 'legacy-soil', commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: legacy.gameMinute });
    advance(12 * 60);
    for (let day = 0; day < 30 && (legacy.calendarDate < '2026-03-05' || legacy.weather === 'RAIN'); day++) {
      advance(24 * 60);
    }
    run({ commandKey: 'legacy-sow', commandType: 'SOW_CROP',
      payload: { fieldId: 'FIELD-01', cropId: 'C-03' }, issuedAtGameMinute: legacy.gameMinute });
    legacy.batches.push({
      batchId: 'legacy-stock', skuCode: 'SKU-26', quantityTons: 17.5, reservedTons: 0,
      moisturePct: 12, qualityPct: 96, harvestedAtMinute: legacy.gameMinute,
      expiresAtMinute: legacy.gameMinute + 90_000, storageId: 'ST-LOCAL',
    });
    const activeTask = legacy.activeTask;
    if (!activeTask) throw new Error('LEGACY_SOWING_TASK_MISSING');
    const serialized = JSON.stringify(legacy);
    try {
      await seed(page, key, serialized);
      await page.goto(url);
      await expect.poll(() => page.evaluate(() => localStorage.getItem('sadyba.save.v41'))).not.toBeNull();
      expect(await page.locator('[data-start-screen]').count()).toBe(0);
      expect(await page.evaluate(() => localStorage.getItem('sadyba.save.v39'))).toBe(serialized);
      await page.reload();
      const saved = await page.evaluate(() => localStorage.getItem('sadyba.save.v41'));
      const state = JSON.parse(saved!).state;
      expect(state.balance).toEqual(legacy.balance);
      expect(state.developmentStage).toBe(legacy.developmentStage);
      expect(state.fields[0]).toMatchObject({
        fieldId: 'FIELD-01', tenure: 'LEASED', cropId: 'C-03', stage: 'SOWN',
      });
      expect(state.activeTasks[0]).toMatchObject(activeTask);
      expect(state.batches).toEqual([{ ...legacy.batches[0], cycleRef: null }]);
      expect(await page.locator('[data-start-screen]').count()).toBe(0);
    } finally { await page.close(); }
  }, 30_000);
});
