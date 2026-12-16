import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serializeSave } from './core/save';
import { createStaffedState } from './testUtils/staffingFixture';
import { seedLivingWorld, startLivingWorldBrowser } from './testUtils/livingWorldBrowser';

let environment: Awaited<ReturnType<typeof startLivingWorldBrowser>>;
describe('PWA у браузері', () => {
  beforeAll(async () => { environment = await startLivingWorldBrowser(); }, 60_000);
  afterAll(async () => { await environment?.browser.close(); await environment?.server.close(); });
  it('віддає маніфест та іконки й показує підказку встановлення', async () => {
    const page = await environment.browser.newPage({ viewport: { width: 852, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    try {
      await seedLivingWorld(page, await serializeSave(createStaffedState()));
      await page.goto(`${environment.url}#/mapa`);
      const manifest = await page.request.get(`${environment.url}manifest.webmanifest`);
      expect(manifest.ok()).toBe(true);
      expect(await manifest.json()).toMatchObject({ name: 'Садиба', lang: 'uk', display: 'standalone', orientation: 'landscape', start_url: './' });
      expect((await page.request.get(`${environment.url}icons/icon-192.png`)).ok()).toBe(true);
      expect((await page.request.get(`${environment.url}sw.js`)).ok()).toBe(true);
      expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
      await page.locator('[data-nav-more]').click();
      await page.locator('#more-sheet [data-action="open-settings"]').click();
      expect(await page.locator('[data-install-row]').getAttribute('data-install-state')).toBe('unavailable');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    } finally { await page.close(); }
  });
});
