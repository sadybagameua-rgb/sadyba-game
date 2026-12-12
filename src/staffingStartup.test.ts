import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { serializeSave } from './core/save';
import type { WorldStateV40 } from './core/types';
import { createStaffedState } from './testUtils/staffingFixture';
import { getFreePort } from './testUtils/freePort';

const key = 'sadyba.save.v39';
let server: ViteDevServer;
let browser: Browser;
let url: string;

async function savedState(page: Page) {
  const text = await page.evaluate(() => localStorage.getItem('sadyba.save.v40'));
  if (!text) return null;
  return JSON.parse(text).state as WorldStateV40;
}

describe('старт техніки й працівників', () => {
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

  it('відкриває екрани й не має горизонтального переповнення на 390 px', async () => {
    const save = await serializeSave(createStaffedState());
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await page.addInitScript((data) => localStorage.setItem(data.key, data.value), { key, value: save });
      await page.goto(`${url}#/tekhnika`);
      await page.locator('[data-fleet-unit]').first().waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.goto(`${url}#/pratsivnyky`);
      await page.locator('[data-staff-member]').first().waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    } finally { await page.close(); }
  });

  it('звільняє працівника, наймає його знову й перевіряє ledger', async () => {
    const save = await serializeSave(createStaffedState());
    const page = await browser.newPage();
    try {
      await page.addInitScript((data) => localStorage.setItem(data.key, data.value), { key, value: save });
      await page.goto(`${url}#/pratsivnyky`);
      await page.locator('[data-staff-member]').first().waitFor();
      const s01 = page.locator('[data-staff-member]').filter({ hasText: 'трактор' });
      await s01.click();
      await page.locator('[data-staff-fire]').click();
      await page.locator('[data-staff-confirm]').waitFor();
      await page.locator('[data-staff-confirm]').click();
      await expect.poll(async () => (await savedState(page))?.workers.some((worker) => worker.specialtyId === 'S-01') ?? true).toBe(false);

      await page.goto(`${url}#/pratsivnyky/naimannia`);
      await page.locator('[data-staff-offer="S-01"]').waitFor();
      await page.locator('[data-staff-offer="S-01"] [data-staff-hire]').click();
      await expect.poll(async () => (await savedState(page))?.workers.some((worker) => worker.specialtyId === 'S-01') ?? false).toBe(true);
      const state = (await savedState(page))!;
      expect(state.ledger.filter((entry) => entry.description.startsWith('Остаточний розрахунок'))).toHaveLength(1);
    } finally { await page.close(); }
  });

  it('підтверджує купівлю й зменшує баланс у стані', async () => {
    const save = await serializeSave(createStaffedState());
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await page.addInitScript((data) => localStorage.setItem(data.key, data.value), { key, value: save });
      await page.goto(`${url}#/tekhnika/kupivlia`);
      await page.locator('[data-fleet-offer="M-11"]').waitFor();
      await expect.poll(() => savedState(page)).not.toBeNull();
      const before = (await savedState(page))!;
      expect(await page.locator('[data-fleet-buy="M-11"]').evaluate((button) => getComputedStyle(button).pointerEvents)).toBe('auto');
      await page.locator('[data-fleet-buy="M-11"]').click();
      await page.locator('[data-fleet-confirm="buy"]').waitFor();
      await page.locator('[data-fleet-confirm="buy"]').click();
      await expect.poll(async () => (await savedState(page))?.machines.some((machine) => machine.modelId === 'M-11') ?? false).toBe(true);
      const after = (await savedState(page))!;
      expect(after.balance.UAH).toBe(before.balance.UAH - 340_000);
    } finally { await page.close(); }
  });
});
