import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { selectFieldCatalog } from './core/data/fieldCatalog/selectFieldCatalog';
import { marketPrice } from './core/market';
import { quoteOperation } from './core/operations';
import { projectV41ForExecution } from './core/saveV41Migration';
import { GAME_MINUTES_PER_REAL_SECOND } from './ui/gameClock';
import { selectLand } from './ui/selectors/land';
import { readStageSave, startStageHarness, viewportCases, type StageHarness } from './testUtils/stageOE2e';

let harness: StageHarness;

describe('перша петля власної техніки', () => {
  beforeAll(async () => { harness = await startStageHarness(); }, 60_000);
  afterAll(async () => { await harness?.browser.close(); await harness?.server.close(); }, 60_000);

  it.each(viewportCases)('купує обладнання та дискує поле: $name', async (viewport) => {
    const page = await harness.browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.isMobile,
      hasTouch: viewport.hasTouch,
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    try {
      await page.clock.install();
      await page.goto(harness.url);
      await page.locator('[data-start-oblast="UA-32"]').click();
      await page.locator('[data-adviser-toggle]').uncheck();
      await page.locator('[data-action="start-game"]').click();
      await page.locator('[data-nav-more]').waitFor();
      await expect.poll(async () => (await readStageSave(page)).catalog.startOblastId).toBe('UA-32');

      const initial = await readStageSave(page);
      const land = selectLand(projectV41ForExecution(initial), selectFieldCatalog(initial)).nearby
        .find((item) => item.buy.ok && item.buyPrice !== null && item.field.areaHa <= 28);
      if (!land || land.buyPrice === null) throw new Error('SUITABLE_PARCEL_NOT_FOUND');
      await page.locator('[data-nav-more]').click();
      await page.locator('#more-sheet [data-route="zemlia"]').click();
      await page.locator(`[data-land-acquire="buy"][data-land-parcel="${land.field.id}"]`).click();
      await page.locator('[data-parcel-confirm]').click();
      await expect.poll(async () => (await readStageSave(page)).balance.UAH).toBe(initial.balance.UAH - land.buyPrice!);
      expect((await readStageSave(page)).fields.find((field) => field.fieldId === land.field.id)?.tenure).toBe('OWNED');
      await page.locator(`[data-land-open="${land.field.id}"]`).waitFor();

      await page.locator('.app-nav [data-route="bazar"]').click();
      await page.locator('[data-section-hash="#/bazar/tekhnika"]').click();
      for (const [model, price] of [['M-01', 470000], ['M-19', 121000], ['M-13', 980000]] as const) {
        const before = await readStageSave(page);
        await page.locator(`[data-fleet-buy="${model}"]`).click();
        await page.locator('[data-fleet-confirm="buy"]').click();
        await expect.poll(async () => (await readStageSave(page)).balance.UAH).toBe(before.balance.UAH - price);
      }

      await page.locator('.app-nav [data-route="pratsivnyky"]').click();
      await page.locator('[data-section-hash="#/pratsivnyky/naimannia"]').click();
      await page.locator('[data-staff-hire="S-01"]').click();
      await expect.poll(async () => (await readStageSave(page)).workers.some((worker) => worker.specialtyId === 'S-01')).toBe(true);

      await page.locator('.app-nav [data-nav-item="sklady"]').click();
      for (let lot = 0; lot < 2; lot += 1) {
        const before = await readStageSave(page);
        const price = Math.ceil(100 * marketPrice(before, 'SKU-55'));
        await page.locator('[data-buy-fuel="100.000"]').click();
        await expect.poll(async () => (await readStageSave(page)).balance.UAH).toBe(before.balance.UAH - price);
        expect((await readStageSave(page)).fuelStockLiters).toBe(before.fuelStockLiters + 100);
      }

      const ready = await readStageSave(page);
      const tractor = ready.machines.find((machine) => machine.modelId === 'M-01');
      const implement = ready.machines.find((machine) => machine.modelId === 'M-19');
      const largeDisc = ready.machines.find((machine) => machine.modelId === 'M-13');
      if (!tractor || !implement || !largeDisc) throw new Error('PURCHASED_EQUIPMENT_MISSING');
      const selection = { tractorUnitId: tractor.unitId, implementUnitId: implement.unitId };
      const quote = quoteOperation(projectV41ForExecution(ready), land.field.id, 'DISC', 'OWN',
        undefined, undefined, undefined, selection);
      expect(quote.ok).toBe(true);

      await page.locator('.app-nav [data-route="tekhnika"]').click();
      await page.locator(`[data-fleet-unit="${tractor.unitId}"]`).click();
      await page.locator('[data-work-open]').click();
      const incompatible = page.locator(`[data-work-implement] option[value="${largeDisc.unitId}"]`);
      expect(await incompatible.isDisabled()).toBe(true);
      expect(await incompatible.textContent()).toContain('Потрібен трактор від 180 к.с.');
      await page.locator('[data-work-implement]').selectOption(implement.unitId);
      await page.locator('[data-work-field]').selectOption(land.field.id);
      await page.locator('[data-work-start]').click();
      await expect.poll(async () => (await readStageSave(page)).activeTasks.some((task) => task.kind === 'DISC')).toBe(true);
      const started = await readStageSave(page);
      expect(started.activeTasks.find((task) => task.kind === 'DISC')).toMatchObject({
        kind: 'DISC', targetFieldId: land.field.id, machineUnitIds: [tractor.unitId, implement.unitId],
      });
      expect(started.fuelStockLiters).toBeCloseTo(ready.fuelStockLiters - quote.fuelLiters, 3);
      expect(await page.locator('[data-fleet-unit]').first().textContent()).toContain('Працює');

      await page.clock.fastForward((Math.ceil(quote.durationMinutes / 15) * 15 + 15) / GAME_MINUTES_PER_REAL_SECOND * 1000);
      await expect.poll(async () => (await readStageSave(page)).fields.find((field) => field.fieldId === land.field.id)?.tilled).toBe(true);
      const completed = await readStageSave(page);
      expect(completed.activeTasks.some((task) => task.kind === 'DISC')).toBe(false);
      expect(await page.locator(`[data-fleet-unit="${tractor.unitId}"]`).textContent()).toContain('Вільний');
      await page.locator('.app-nav [data-route="mapa"]').click();
      await page.locator('[data-map-step-toggle]').click();
      const next = page.locator(`.sadyba-next-step[data-loop-step="field:${land.field.id}"]`);
      await next.waitFor({ state: 'visible' });
      expect(await next.textContent()).toContain('Оберіть культуру');
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 120_000);
});
