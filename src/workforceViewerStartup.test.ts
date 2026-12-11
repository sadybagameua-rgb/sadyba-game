import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';
import { serializeSave } from './core/save';
import { finalSettlementUah, salaryForGrade } from './core/staffing';
import type { WorldState, WorldStateV40 } from './core/types';
import { createStaffedState } from './testUtils/staffingFixture';
import { getFreePort } from './testUtils/freePort';

const key = 'sadyba.save.v39';
let server: ViteDevServer;
let browser: Browser;
let url: string;

async function seed(page: Page, state: WorldState, running = false): Promise<void> {
  state.isPaused = !running;
  const value = await serializeSave(state);
  await page.addInitScript((data) => {
    if (!sessionStorage.getItem('test-seeded')) {
      localStorage.setItem(data.key, data.value);
      sessionStorage.setItem('test-seeded', '1');
    }
  }, { key, value });
}
async function savedState(page: Page): Promise<WorldStateV40 | null> {
  const value = await page.evaluate(() => localStorage.getItem('sadyba.save.v40'));
  return value ? JSON.parse(value).state as WorldStateV40 : null;
}

async function expectClearOfSheetEdges(target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  await expect.poll(() => target.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const navigation = document.querySelector('.app-nav')!.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    return bounds.left >= navigation.right && bounds.right <= innerWidth && bounds.bottom <= innerHeight
      && !!hit && (hit === element || element.contains(hit));
  })).toBe(true);
}

describe('працівники й переглядач техніки', () => {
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

  it('показує портрети, втому та не завантажує зображення', async () => {
    const state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-04')!;
    worker.fatiguePct = 85;
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const images: string[] = [];
    page.on('request', (request) => { if (request.resourceType() === 'image' || /\.(png|jpe?g|webp)(?:[?#]|$)/i.test(request.url())) images.push(request.url()); });
    try {
      await seed(page, state);
      await page.goto(`${url}#/pratsivnyky`);
      await expect.poll(() => page.locator('[data-staff-member]').count()).toBe(3);
      for (const row of await page.locator('[data-staff-member]').all()) {
        expect(await row.locator('svg.portrait').getAttribute('aria-label')).toMatch(/^Портрет: .+/);
        expect((await row.locator('strong').textContent())?.trim().split(/\s+/).length).toBeGreaterThanOrEqual(2);
      }
      await page.locator(`[data-staff-member="${worker.workerId}"]`).click();
      expect(await page.locator('.staff-detail-card').textContent()).toContain('У штаті з');
      expect(await page.locator('.staff-detail-card').textContent()).toContain('Відпрацьовано');
      expect(await page.locator('.staff-detail-card').textContent()).toContain('Виснажений');
      expect(await page.getByRole('progressbar', { name: 'Втома' }).getAttribute('aria-valuenow')).toBe('85');
      expect(images).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);

  it('скасовує і підтверджує навчання лише один раз', async () => {
    const state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    const page = await browser.newPage();
    try {
      await seed(page, state, true);
      await page.goto(`${url}#/pratsivnyky`);
      await expect.poll(() => savedState(page)).not.toBeNull();
      await page.locator(`[data-staff-member="${worker.workerId}"]`).click();
      const train = page.locator('[data-staff-train]');
      await train.click();
      await page.locator('[data-staff-train-cancel]').click();
      expect((await savedState(page))!.balance.UAH).toBe(state.balance.UAH);
      await train.click();
      await page.keyboard.press('Escape');
      expect(await train.evaluate((el) => document.activeElement === el)).toBe(true);
      expect(await page.locator('[data-staff-train-confirm]').count()).toBe(0);
      await train.click();
      await page.locator('[data-staff-train-confirm]').dblclick();
      await expect.poll(async () => (await savedState(page))?.workers.find((item) => item.workerId === worker.workerId)?.training?.targetGrade).toBe(4);
      const after = (await savedState(page))!;
      expect(after.workers.find((item) => item.workerId === worker.workerId)!.training!.untilMinute % 1440).toBe(0);
      expect(after.balance.UAH).toBe(state.balance.UAH - salaryForGrade('S-01', 4));
      expect(after.ledger.length).toBe(state.ledger.length + 1);
      expect(await page.locator('.staff-detail-card').textContent()).toContain('На навчанні до');
      expect(await page.locator('[data-staff-fire]').isDisabled()).toBe(true);
      expect(await train.isDisabled()).toBe(true);
      expect(await page.locator('.staff-detail-card').textContent()).toContain('навчан');
    } finally { await page.close(); }
  }, 30_000);

  it('розраховує звільнення з дати найму', async () => {
    const state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    worker.hiredAtMinute = state.gameMinute - 7 * 1440;
    const settlement = finalSettlementUah(state, worker);
    const page = await browser.newPage();
    try {
      await seed(page, state, true);
      await page.goto(`${url}#/pratsivnyky`);
      await page.locator(`[data-staff-member="${worker.workerId}"]`).click();
      await page.locator('[data-staff-fire]').click();
      const confirmation = await page.locator('.staff-confirm').textContent();
      const amount = confirmation?.match(/розрахунок\s+([\d\s\u00a0\u202f]+)\s*(?:грн|₴)/iu);
      expect(amount).not.toBeNull();
      expect(Number(amount![1]!.replace(/\s/gu, ''))).toBe(Math.round(settlement));
      await page.locator('[data-staff-confirm]').click();
      await expect.poll(async () => (await savedState(page))?.workers.some((item) => item.workerId === worker.workerId)).toBe(false);
      const after = (await savedState(page))!;
      expect(after.balance.UAH).toBe(state.balance.UAH - settlement);
      expect(after.ledger.at(-1)?.amount).toBe(settlement);
    } finally { await page.close(); }
  }, 30_000);

  it('переглядає моделі, зберігає canvas і показує ширину агрегата', async () => {
    const state = createStaffedState();
    // reducedMotion вимикає повільне автообертання в паузі, щоб кут після «0» був точним і на повільному раннері.
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    try {
      await seed(page, state);
      await page.goto(`${url}#/tekhnika`);
      await page.locator('[data-fleet-unit="M-06-01"]').click();
      await page.locator('[data-viewer-toggle]').click();
      const viewer = page.locator('[data-viewer-mode]');
      await expect.poll(() => viewer.getAttribute('data-viewer-mode')).toMatch(/^(webgl|fallback)$/);
      if (await viewer.getAttribute('data-viewer-mode') === 'webgl') {
        const canvas = viewer.locator('canvas[data-viewer-canvas]');
        await canvas.evaluate((el) => { (el as HTMLElement).dataset.testMark = '1'; });
        await expect.poll(() => viewer.getAttribute('data-viewer-azimuth')).not.toBeNull();
        const initial = await viewer.getAttribute('data-viewer-azimuth');
        await canvas.scrollIntoViewIfNeeded();
        const box = (await canvas.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2); await page.mouse.up();
        await expect.poll(() => viewer.getAttribute('data-viewer-azimuth')).not.toBe(initial);
        const dragged = await viewer.getAttribute('data-viewer-azimuth');
        await viewer.locator('[data-viewer-rotate="right"]').click();
        await expect.poll(() => viewer.getAttribute('data-viewer-azimuth')).not.toBe(dragged);
        await viewer.locator('[data-viewer-reset]').click();
        await expect.poll(() => viewer.getAttribute('data-viewer-azimuth')).toBe(initial);
        await canvas.scrollIntoViewIfNeeded();
        const canvasBox = (await canvas.boundingBox())!;
        await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
        const sheetBody = page.locator('[data-sheet="tekhnika"] .sheet-body');
        const scrollBefore = { page: await page.evaluate(() => window.scrollY), content: await sheetBody.evaluate((el) => el.scrollTop) };
        await page.keyboard.down('Control');
        await page.mouse.wheel(0, 100);
        await page.keyboard.up('Control');
        expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore.page);
        expect(await sheetBody.evaluate((el) => el.scrollTop)).toBe(scrollBefore.content);
        await page.mouse.wheel(0, 100);
        await expect.poll(() => sheetBody.evaluate((el) => el.scrollTop)).toBeGreaterThan(scrollBefore.content);
        await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
        expect(await page.locator('canvas[data-viewer-canvas]').getAttribute('data-test-mark')).toBe('1');
        await page.locator('[data-fleet-unit="M-22-01"]').click();
        await expect.poll(() => viewer.getAttribute('data-viewer-model')).toBe('M-22');
      }
      await page.goto(`${url}#/tekhnika/kupivlia`);
      await page.locator('[data-fleet-offer="M-13"]').waitFor();
      expect(await page.locator('[data-fleet-offer="M-13"]').textContent()).toContain('Ширина захвату');
      expect(await page.locator('[data-fleet-offer="M-13"]').textContent()).toContain('9,2 км/год');
      expect(await page.locator('[data-fleet-offer="M-11"]').textContent()).not.toContain('Ширина захвату');
      expect(await page.locator('canvas[data-viewer-canvas]').count()).toBe(0);
      await page.goto(`${url}#/mapa`);
      expect(await page.locator('canvas[data-viewer-canvas]').count()).toBe(0);
    } finally { await page.close(); }
  }, 30_000);

  it.each([{ width: 1280, height: 800 }, { width: 852, height: 393 }])(
    'залишає картку й 3D доступними у шухляді при $width px',
    async (viewport) => {
      const state = createStaffedState();
      const worker = state.workers.find((item) => item.specialtyId === 'S-04')!;
      worker.fatiguePct = 85;
      const page = await browser.newPage({
        viewport,
        isMobile: viewport.width === 852,
        hasTouch: viewport.width === 852,
        ...(viewport.width === 852 ? { deviceScaleFactor: 2 as const } : {}),
      });
      try {
        await seed(page, state);
        await page.goto(`${url}#/pratsivnyky`);
        await page.locator(`[data-staff-member="${worker.workerId}"]`).click();
        const card = page.locator('.staff-detail-card');
        for (const target of [
          card.getByRole('progressbar', { name: 'Втома' }),
          card.locator('.staff-badge').filter({ hasText: 'Виснажений' }),
          card.locator('[data-staff-train]'),
          card.locator('[data-staff-fire]'),
        ]) await expectClearOfSheetEdges(target);
        await page.goto(`${url}#/tekhnika`);
        await page.locator('[data-viewer-toggle]').click();
        const viewer = page.locator('[data-viewer-mode]');
        await viewer.waitFor();
        await expectClearOfSheetEdges(
          await viewer.getAttribute('data-viewer-mode') === 'webgl'
            ? viewer.locator('canvas[data-viewer-canvas]')
            : viewer.locator('svg'),
        );
      } finally { await page.close(); }
    }, 30_000,
  );

  it('показує силует без WebGL', async () => {
    const fallbackBrowser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-3d-apis'] });
    const page = await fallbackBrowser.newPage();
    const errors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    try {
      await seed(page, createStaffedState());
      await page.goto(`${url}#/tekhnika`);
      await page.locator('[data-viewer-toggle]').click();
      const fallback = page.locator('[data-viewer-mode="fallback"]');
      await fallback.waitFor();
      expect(await fallback.textContent()).toContain('3D недоступний');
      expect(await fallback.locator('svg').count()).toBe(1);
      expect(await page.locator('[data-viewer-rotate]').count()).toBe(0);
      expect(errors).toEqual([]);
    } finally { await fallbackBrowser.close(); }
  }, 30_000);

  it('вміщується на телефоні й має достатні цілі', async () => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await seed(page, createStaffedState());
      await page.goto(`${url}#/pratsivnyky`);
      await page.locator('[data-staff-train]').waitFor();
      const train = (await page.locator('[data-staff-train]').boundingBox())!;
      expect(train.width).toBeGreaterThanOrEqual(44); expect(train.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.goto(`${url}#/tekhnika`);
      await page.locator('[data-viewer-toggle]').click();
      await page.locator('[data-viewer-mode]').waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      if (await page.locator('[data-viewer-mode]').getAttribute('data-viewer-mode') === 'webgl') {
        expect(await page.locator('.machine-viewer-stage').evaluate((el) => {
          const box = el.getBoundingClientRect();
          const height = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--viewer-height')) * parseFloat(getComputedStyle(document.documentElement).fontSize);
          return box.height <= height && box.left >= 0 && box.right <= innerWidth;
        })).toBe(true);
      }
      for (const button of await page.locator('[data-viewer-rotate], [data-viewer-zoom], [data-viewer-reset]').all()) {
        const box = (await button.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
      }
    } finally { await page.close(); }
  }, 30_000);
});
