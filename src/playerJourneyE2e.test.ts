import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { advanceGameMinutes, assertStageUI, goMap, readStageSave, revealTodo, stagePage, startStageHarness,
  viewportCases, type StageHarness } from './testUtils/stageOE2e';
import { selectTodo } from './ui/selectors/todo';
import { projectV41ForExecution } from './core/saveV41Migration';
import { quoteSale } from './core/sales';
import { selectFieldCatalog } from './core/data/fieldCatalog/selectFieldCatalog';
import { selectStartParcelId } from './core/parcels';

let harness: StageHarness;

async function playHomeUntilCycles(page: Page, count: number): Promise<void> {
  for (let dayStep = 0; dayStep < 120; dayStep++) {
    await goMap(page);
    for (let action = 0; action < 20; action++) {
      const state = await readStageSave(page);
      if (state.cycleHistory.filter((cycle) => cycle.fieldId === 'FIELD-01').length >= count) return;
      const item = selectTodo(state).find((item) => item.kind === 'FIELD' && item.mapTarget?.fieldId === 'FIELD-01');
      if (!item || !item.primary.enabled) break;
      await revealTodo(page, item.id);
      const crop = page.locator('[data-todo-crop][data-todo-field="FIELD-01"]');
      const before = state.processedCommandKeys.length;
      if (await crop.count()) await crop.selectOption('C-08');
      else await page.locator(`[data-todo-action="${item.id}"]`).first().click();
      await expect.poll(() => readStageSave(page).then((state) => state.processedCommandKeys.length)).toBeGreaterThan(before);
      if (await page.locator('#cycle-summary-sheet').count()) return;
      await goMap(page);
    }
    await advanceGameMinutes(page, 7 * 1440);
    if (await page.locator('#cycle-summary-sheet').count()) {
      if ((await readStageSave(page)).cycleHistory.filter((cycle) => cycle.fieldId === 'FIELD-01').length >= count) return;
      await page.locator('[data-action="close-cycle-summary"]:visible').first().click();
    }
    await assertStageUI(page);
  }
  throw new Error(`HOME_CYCLES_NOT_COMPLETED:${count}`);
}

describe('повний шлях гравця: нова гра → два цикли', () => {
  beforeAll(async () => { harness = await startStageHarness(); }, 60_000);
  afterAll(async () => { await harness?.browser.close(); await harness?.server.close(); }, 60_000);

  it.each(viewportCases)('проходить реальні дії на $name', async (viewport) => {
    const page = await stagePage(harness, viewport);
    try {
      await page.locator('[data-start-screen]').waitFor();
      await page.locator('[data-start-oblast="UA-32"]').click();
      await page.locator('[data-adviser-toggle]').uncheck();
      await page.locator('[data-action="start-game"]').click();
      await expect.poll(() => readStageSave(page).then((state) => state.fields[0]!.tenure)).toBe('NONE');
      await playHomeUntilCycles(page, 1);
      const harvested = await readStageSave(page);
      expect(harvested.cycleHistory.filter((cycle) => cycle.fieldId === 'FIELD-01')).toHaveLength(1);
      expect(harvested.batches.some((batch) => batch.quantityTons > 0)).toBe(true);
      await page.locator('#cycle-summary-sheet').waitFor();
      await assertStageUI(page);
      await page.locator('[data-action="close-cycle-summary"]:visible').first().click();

      const cropId = harvested.cycleHistory.find((cycle) => cycle.fieldId === 'FIELD-01')!.cropId;
      await page.evaluate((id) => { location.hash = `#/bazar?item=${id}`; }, cropId);
      await page.locator('[data-market-sale-quantity]').waitFor();
      const available = quoteSale(projectV41ForExecution(await readStageSave(page)), cropId, 0.1).availableTons;
      const quantity = Math.floor(available * 10) / 10;
      expect(quantity).toBeGreaterThan(0);
      await page.locator('[data-market-sale-quantity]').fill(String(quantity));
      const quote = quoteSale(projectV41ForExecution(await readStageSave(page)), cropId, quantity);
      expect(quote.ok).toBe(true);
      const before = (await readStageSave(page)).balance.UAH;
      await page.locator('[data-market-sell]').click();
      await expect.poll(() => readStageSave(page).then((state) => state.balance.UAH)).toBe(before + quote.revenueUah);
      await assertStageUI(page);

      await goMap(page);
      await revealTodo(page, 'goal:second-field');
      await page.locator('[data-todo-action="goal:second-field"]').first().click();
      await expect.poll(() => readStageSave(page).then((state) => state.fields.filter((field) => field.tenure !== 'NONE').length)).toBe(2);
      await goMap(page);
      await page.locator('[data-country-region="UA-32"]').focus();
      await page.keyboard.press('Enter');
      const state = await readStageSave(page);
      const parcelId = selectStartParcelId(selectFieldCatalog(state), 'UA-32');
      if (!parcelId) throw new Error('START_PARCEL_MISSING');
      const home = page.locator(`[data-open-region-plot="${parcelId}"]`);
      await home.focus(); await home.press('Enter');
      await page.locator('[data-plot-tab="roboty"]').click();
      await page.locator('[data-open-crop-forecast]').click();
      await page.locator('#crop-forecast-sheet').waitFor();
      await expect.poll(() => page.locator('.crop-forecast-card').count()).toBe(2);
      await assertStageUI(page);
      await page.locator('[data-crop-choice="C-03"]').click();
      await playHomeUntilCycles(page, 2);
      await page.locator('#cycle-summary-sheet').waitFor();
      const completed = await readStageSave(page);
      expect(completed.cycleHistory.filter((cycle) => cycle.fieldId === 'FIELD-01')).toHaveLength(2);
      expect(await page.locator('#cycle-summary-sheet').innerText()).toMatch(/Витрати|Дохід|прибуток/i);
      await assertStageUI(page);
    } finally { await page.close(); }
  }, 240_000);
});
