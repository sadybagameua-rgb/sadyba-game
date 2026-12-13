import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { createInitialStateV40 } from './core/initialStateV40';
import { serializeSaveV40 } from './core/save';
import { getFreePort } from './testUtils/freePort';

const saveKey = 'sadyba.save.v41';
const legacySaveKey = 'sadyba.save.v40';
const catalogRoute = /\/(?:src\/core\/data\/fieldCatalog\/selectFieldCatalog\.ts|assets\/selectFieldCatalog-[^/]+\.js)(?:\?.*)?$/;
let server: ViteDevServer | undefined;
let browser: Browser;
let appUrl: string;

async function savedState(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), saveKey);
}

describe('запуск із відкладеним каталогом', () => {
  beforeAll(async () => {
    if (process.env.CATALOG_TEST_URL) {
      appUrl = `${process.env.CATALOG_TEST_URL}#/dovidka`;
    } else {
      const port = await getFreePort();
      server = await createServer({
        configFile: 'vite.config.ts',
        logLevel: 'silent',
        server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
      });
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw new Error('VITE_ADDRESS_MISSING');
      appUrl = `http://127.0.0.1:${address.port}/sadyba-game/#/dovidka`;
    }
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      headless: true,
      args: ['--no-sandbox'],
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('після двох помилок імпорту зберігає гру без банера', async () => {
    const page = await browser.newPage();
    try {
      await page.clock.install();
      await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
        key: legacySaveKey, value: await serializeSaveV40(createInitialStateV40()),
      });
      let attempts = 0;
      const warnings: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'warning') warnings.push(message.text());
      });
      await page.route(catalogRoute, async (route) => {
        attempts++;
        await route.abort();
      });
      await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => attempts).toBe(2);
      await expect.poll(() => warnings.some((warning) => warning.includes('після повторної спроби'))).toBe(true);
      await expect.poll(() => savedState(page)).not.toBeNull();
      const before = JSON.parse((await savedState(page))!).state.gameMinute as number;
      await page.clock.fastForward(38_000);
      await expect.poll(async () => JSON.parse((await savedState(page))!).state.gameMinute).toBeGreaterThan(before);
      expect(await page.locator('.error').count()).toBe(0);
    } finally {
      await page.close();
    }
  });

  it('повторно завантажує каталог після однієї помилки', async () => {
    const page = await browser.newPage();
    try {
      await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
        key: legacySaveKey, value: await serializeSaveV40(createInitialStateV40()),
      });
      let attempts = 0;
      let retryUrl = '';
      await page.route(catalogRoute, async (route) => {
        attempts++;
        if (attempts === 1) await route.abort();
        else {
          retryUrl = route.request().url();
          await route.continue();
        }
      });
      await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => attempts).toBe(2);
      await expect.poll(() => savedState(page)).not.toBeNull();
      const count = await page.evaluate<number>(`(async () => {
        const module = await import(${JSON.stringify(retryUrl)});
        return module.selectFieldCatalog(JSON.parse(localStorage.getItem('sadyba.save.v41')).state).length;
      })()`);
      expect(count).toBe(1749);
      expect(await page.locator('.error').count()).toBe(0);
    } finally {
      await page.close();
    }
  });

  it('вимикає наступні збереження, якщо каталог не пройшов валідацію', async () => {
    const page = await browser.newPage();
    try {
      await page.clock.install();
      const state = createInitialStateV40();
      state.catalog.parcels['UA-30-F9999'] = { mode: 'owned', since: 0 };
      const initialSave = await serializeSaveV40(state);
      await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: legacySaveKey, value: initialSave });
      const errors: string[] = [];
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => errors.some((error) => error.includes('Не вдалося відтворити каталог полів'))).toBe(true);
      await expect.poll(() => page.locator('.toast-error').textContent()).toContain('збереження вимкнено');
      const before = await savedState(page);
      await page.clock.fastForward(38_000);
      expect(pageErrors).toEqual([]);
      expect(await savedState(page)).toBe(before);
      expect(await page.evaluate((key) => localStorage.getItem(key), legacySaveKey)).toBe(initialSave);
    } finally {
      await page.close();
    }
  });

  it('робить перше збереження, не чекаючи на повільний чанк', async () => {
    const page = await browser.newPage();
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    try {
      await page.clock.install();
      const initialSave = await serializeSaveV40(createInitialStateV40());
      await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: legacySaveKey, value: initialSave });
      let requested = false;
      await page.addInitScript(() => {
        const intervals: number[] = [];
        Reflect.set(window, '__testIntervals', intervals);
        Reflect.set(window, 'setInterval', new Proxy(window.setInterval, {
          apply(target, thisArg, args) {
            intervals.push(args[1] ?? 0);
            return Reflect.apply(target, thisArg, args);
          },
        }));
      });
      await page.route(catalogRoute, async (route) => {
        requested = true;
        await blocked;
        await route.continue();
      });
      await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => requested).toBe(true);
      await expect.poll(() => savedState(page)).not.toBeNull();
      expect(await savedState(page)).not.toBe(initialSave);
      expect(await page.evaluate(() => Reflect.get(window, '__testIntervals'))).toEqual(expect.arrayContaining([1_000]));
      const before = JSON.parse((await savedState(page))!).state.gameMinute as number;
      await page.clock.fastForward(38_000);
      await expect.poll(async () => JSON.parse((await savedState(page))!).state.gameMinute).toBeGreaterThan(before);
    } finally {
      release();
      await page.close();
    }
  });
});
