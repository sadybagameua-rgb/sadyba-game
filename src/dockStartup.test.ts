import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startStageHarness, type StageHarness } from './testUtils/stageOE2e';

const routes: Record<string, string> = {
  mapa: '#/mapa',
  zemlia: '#/zemlia',
  polya: '#/polya',
  tekhnika: '#/tekhnika',
  pratsivnyky: '#/pratsivnyky',
  tvaryny: '#/mapa/hospodarstvo/tvaryny',
  vyrobnytstvo: '#/mapa/hospodarstvo/pererobka',
  sklady: '#/mapa/hospodarstvo/sklad',
  lohistyka: '#/mapa/hospodarstvo/rozvytok',
  bazar: '#/bazar',
  finansy: '#/mapa/hospodarstvo/groshi',
  upravlinnia: '#/mapa/hospodarstvo/spravy',
};

const viewports = [
  { width: 852, height: 393, isMobile: true, hasTouch: true },
  { width: 667, height: 375, isMobile: true, hasTouch: true },
  { width: 1280, height: 800, isMobile: false, hasTouch: false },
] as const;

let harness: StageHarness;

describe('док v8', () => {
  beforeAll(async () => { harness = await startStageHarness(); }, 60_000);
  afterAll(async () => { await harness?.browser.close(); await harness?.server.close(); }, 60_000);

  it.each(viewports)('відкриває розділи та повертає фокус на $width×$height', async (viewport) => {
    const page = await harness.browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.isMobile,
      hasTouch: viewport.hasTouch,
    });
    const imageRequests: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'image') imageRequests.push(request.url());
    });
    try {
      await page.goto(harness.url);
      await page.locator('[data-start-oblast="UA-32"]').click();
      await page.locator('[data-adviser-toggle]').uncheck();
      await page.locator('[data-action="start-game"]').click();
      await page.locator('.mapa-svg').waitFor();
      const initialImages = imageRequests.length;
      expect(await page.locator('.app-hud img, .app-nav img').count()).toBe(0);

      const controls = await page.locator('.app-hud button, .app-nav [data-nav-item], .app-nav [data-nav-more], .app-nav [data-map-step-toggle], .app-nav [data-decisions]').evaluateAll((buttons) =>
        buttons.map((button) => {
          const rect = button.getBoundingClientRect();
          return { width: rect.width, height: rect.height, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
        }));
      expect(controls.length).toBeGreaterThan(0);
      expect(controls.every((rect) => rect.width >= 44 && rect.height >= 44
        && rect.left >= 0 && rect.top >= 0 && rect.right <= viewport.width && rect.bottom <= viewport.height)).toBe(true);
      expect(await page.locator('.app-nav .nav-label').evaluateAll((labels) =>
        labels.every((label) => label.scrollWidth <= label.clientWidth))).toBe(true);

      for (const [button, popup] of [
        ['[data-hud-attention]', '[data-attention-popover]'],
        ['[data-hud-layers]', '[data-layers-panel]'],
        ['[data-action="toggle-hud"]', '#hud-details'],
        ['[data-decisions]', '.decisions-popover'],
      ] as const) {
        await page.locator(button).click();
        await page.locator(popup).waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        expect(await page.locator(button).evaluate((element) => document.activeElement === element)).toBe(true);
      }
      for (const [action, sheet] of [['open-journal', '#journal-sheet'], ['open-settings', '#settings-sheet']] as const) {
        const button = `.app-hud [data-action="${action}"]`;
        await page.locator(button).click();
        await page.locator(sheet).waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        expect(await page.locator(button).evaluate((element) => document.activeElement === element)).toBe(true);
      }
      await page.locator('[data-map-step-toggle]').click();
      await page.locator('[data-map-next-step]').waitFor({ state: 'visible' });
      await page.locator('[data-map-step-toggle]').click();
      await page.locator('[data-nav-more]').click();
      await page.locator('#more-sheet').waitFor({ state: 'visible' });
      expect(await page.locator('#more-sheet [data-nav-item]').evaluateAll((tiles) => tiles.every((tile) => {
        const rect = tile.getBoundingClientRect();
        const label = tile.querySelector<HTMLElement>('.nav-label');
        return rect.width >= 44 && rect.height >= 44 && rect.left >= 0 && rect.top >= 0
          && rect.right <= innerWidth && rect.bottom <= innerHeight
          && Boolean(label && label.scrollWidth <= label.clientWidth);
      }))).toBe(true);
      await page.keyboard.press('Escape');
      expect(await page.locator('[data-nav-more]').evaluate((element) => document.activeElement === element)).toBe(true);
      expect(imageRequests.length).toBe(initialImages);

      await page.locator('.hud-money').click();
      await expect.poll(() => page.evaluate(() => location.hash)).toBe(routes.finansy);
      await page.locator('.app-nav [data-nav-item="mapa"]').click();
      if (!viewport.isMobile) {
        await page.locator('.hud-extra').first().click();
        await expect.poll(() => page.evaluate(() => location.hash)).toBe(routes.bazar);
        await page.locator('.app-nav [data-nav-item="mapa"]').click();
        await page.locator('.hud-extra').last().click();
        await expect.poll(() => page.evaluate(() => location.hash)).toBe(routes.zemlia);
      }

      const dockIds = await page.locator('.app-nav [data-nav-item]').evaluateAll((buttons) =>
        buttons.map((button) => (button as HTMLElement).dataset.navItem!));
      expect(dockIds).toHaveLength(viewport.isMobile ? 6 : 9);
      for (const id of dockIds) {
        await page.locator(`.app-nav [data-nav-item="${id}"]`).click();
        await expect.poll(() => page.evaluate(() => location.hash)).toBe(routes[id]);
      }
      for (const [id, hash] of Object.entries(routes)) {
        await page.locator('[data-nav-more]').click();
        expect(await page.locator('#more-sheet [data-nav-item]').count()).toBe(12);
        await page.locator(`#more-sheet [data-nav-item="${id}"]`).click();
        await expect.poll(() => page.evaluate(() => location.hash)).toBe(hash);
      }
    } finally {
      await page.close();
    }
  }, 120_000);
});
