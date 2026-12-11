import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serializeSave } from './core/save';
import { createInitialState } from './core/initialState';
import { createMarketHistoryState } from './testUtils/livingWorldFixture';
import { seedLivingWorld, startLivingWorldBrowser } from './testUtils/livingWorldBrowser';

let environment: Awaited<ReturnType<typeof startLivingWorldBrowser>>;
describe('базар у браузері', () => {
  beforeAll(async () => { environment = await startLivingWorldBrowser(); }, 60_000);
  afterAll(async () => { await environment?.browser.close(); await environment?.server.close(); });
  it('показує сім товарів і перемикає діапазон графіка', async () => {
    const state = createMarketHistoryState(45);
    state.isPaused = true;
    const page = await environment.browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await seedLivingWorld(page, await serializeSave(state));
      await page.goto(`${environment.url}#/bazar`);
      await page.locator('[data-market-item="SKU-55"]').waitFor();
      expect(await page.locator('[data-market-item]').count()).toBe(7);
      expect(await page.locator('.desktop-more [data-route="bazar"]').getAttribute('aria-current')).toBe('page');
      expect(await page.locator('[data-price-chart="SKU-55"] polyline.price-chart-line').getAttribute('points')).toBeTruthy();
      await page.locator('[data-market-range="30"]').click();
      expect(await page.locator('[data-market-range="30"]').getAttribute('aria-pressed')).toBe('true');
      const points = await page.locator('[data-price-chart="SKU-55"] polyline.price-chart-line').getAttribute('points');
      expect(points?.split(' ')).toHaveLength(30);
    } finally { await page.close(); }
  });
  it('показує порожній графік для нової гри та вміщується на телефоні', async () => {
    const page = await environment.browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await seedLivingWorld(page, await serializeSave(createInitialState()));
      await page.goto(`${environment.url}#/dvir`);
      await page.locator('[data-nav-more]').click();
      await page.locator('#more-sheet [data-route="bazar"]').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/bazar');
      await page.locator('[data-chart-empty]').waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    } finally { await page.close(); }
  });
});
