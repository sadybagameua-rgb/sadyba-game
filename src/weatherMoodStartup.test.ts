import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serializeSave } from './core/save';
import { createMoodState } from './testUtils/livingWorldFixture';
import { seedLivingWorld, startLivingWorldBrowser } from './testUtils/livingWorldBrowser';

let environment: Awaited<ReturnType<typeof startLivingWorldBrowser>>;
describe('погода й працівники у браузері', () => {
  beforeAll(async () => { environment = await startLivingWorldBrowser(); }, 60_000);
  afterAll(async () => { await environment?.browser.close(); await environment?.server.close(); });
  it('показує погоду й дає відповідь на прохання працівника', async () => {
    const state = createMoodState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-02')!;
    const page = await environment.browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      await seedLivingWorld(page, await serializeSave(state));
      await page.goto(`${environment.url}#/pratsivnyky`);
      await page.locator(`[data-staff-member="${worker.workerId}"]`).waitFor();
      expect(await page.locator('[aria-label^="Погода:"]').textContent()).toContain('°C');
      expect(await page.locator('[data-nav-attention="pratsivnyky"]').textContent()).toContain('2');
      await page.locator(`[data-staff-member="${worker.workerId}"]`).click();
      await page.locator('[data-staff-raise-grant]').click();
      await expect.poll(async () => page.evaluate((id) => {
        const text = localStorage.getItem('sadyba.save.v41');
        return text ? JSON.parse(text).state.workers.find((item: { workerId: string }) => item.workerId === id)?.raise : undefined;
      }, worker.workerId)).toBeNull();
    } finally { await page.close(); }
  });
});
