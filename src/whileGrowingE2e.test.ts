import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { growingFixture, workingFixture, hailDay3Fixture } from './testUtils/stageOFixtures';
import { advanceGameMinutes, assertStageUI, goMap, loadFixture, openSettings, readStageSave, revealTodo,
  stagePage, startStageHarness, viewportCases, type StageHarness } from './testUtils/stageOE2e';
import { quoteSale } from './core/sales';
import { projectV41ForExecution, projectV41ToV40 } from './core/saveV41Migration';
import { serializeSaveV40 } from './core/save';
import { selectFieldCatalog } from './core/data/fieldCatalog/selectFieldCatalog';
import { selectStartParcelId } from './core/parcels';

let harness: StageHarness;
describe('що робити, поки росте: мапа, ризики, звіти, файл', () => {
  beforeAll(async () => { harness = await startStageHarness(); }, 60_000);
  afterAll(async () => { await harness?.browser.close(); await harness?.server.close(); }, 60_000);

  it.each(viewportCases)('повний набір сценаріїв на $name', async (viewport) => {
    const page = await stagePage(harness, viewport);
    try {
      await loadFixture(page, workingFixture());
      await revealTodo(page, 'goal:second-field');
      expect(await page.locator('.sadyba-next-step').innerText()).not.toContain('Чекаємо росту');
      await revealTodo(page, 'goal:second-field');
      expect(await page.locator('[data-todo-action="goal:second-field"]').first()
        .evaluate((button) => button.closest('.todo-row, .sadyba-next-step')?.textContent)).toContain('Друге поле: соя');
      await page.locator('[data-todo-action="goal:second-field"]').first().click();
      await expect.poll(() => readStageSave(page).then((state) => state.fields.length)).toBe(2);
      await goMap(page);
      expect(await page.locator('.sadyba-next-step').innerText()).toMatch(/Поле|Аналіз|насіння|Культивація/);
      await advanceGameMinutes(page, 720);
      await goMap(page);
      await revealTodo(page, 'service:tractor');
      await page.locator('[data-todo-action="service:tractor"]').first().click();
      await expect.poll(() => readStageSave(page).then((state) => state.machines.find((unit) => unit.unitId === 'tractor')?.hoursSinceTo250)).toBe(0);
      await assertStageUI(page);

      const hail = hailDay3Fixture();
      await loadFixture(page, hail);
      await advanceGameMinutes(page, 3 * 1440);
      await page.locator('.risk-card').waitFor();
      const beforeChoice = await readStageSave(page);
      const event = beforeChoice.riskEvents.find((risk) => risk.kind === 'HAIL' && risk.resolvedOptionId === null);
      if (!event) throw new Error('HAIL_CARD_MISSING');
      await page.evaluate(() => { location.hash = '#/bazar'; });
      await page.locator('.risk-card').waitFor({ state: 'visible' });
      await page.evaluate((id) => { location.hash = `#/mapa?risk=${id}`; }, event.eventId);
      await page.locator('[data-risk-option="foliar"]').waitFor();
      expect(await page.locator('.risk-card [data-risk-option]').count()).toBe(3);
      await page.locator('[data-risk-option="foliar"]').click();
      await expect.poll(() => readStageSave(page).then((state) => state.fields[0]!.riskLossPct)).toBeLessThan(event.severityPct);
      await assertStageUI(page);
      await loadFixture(page, hail);
      await advanceGameMinutes(page, 7 * 1440);
      const expired = await readStageSave(page);
      expect(expired.riskEvents.some((risk) => risk.kind === 'HAIL' && risk.resolvedOptionId === risk.defaultOptionId)).toBe(true);
      expect(expired.eventLog.some((line) => line.toLocaleLowerCase('uk-UA').includes('за замовчуванням'))).toBe(true);
      await page.locator('#weekly-summary-sheet').waitFor();
      expect(await page.locator('#weekly-summary-sheet').innerText()).toContain('Як минув тиждень');
      expect(await page.locator('.weekly-advice').count()).toBe(1);
      expect(await page.locator('#weekly-summary-sheet').innerText()).toMatch(/Доходи.*витрати/s);
      await assertStageUI(page);
      await page.locator('[data-action="close-period-report"]').click();
      await page.reload();
      await page.locator('#mapa-panel').waitFor();
      expect(await page.locator('#weekly-summary-sheet').count()).toBe(0);

      const returnState = growingFixture();
      await loadFixture(page, returnState, 9);
      await page.locator('#weekly-summary-sheet').waitFor();
      expect(await page.locator('#weekly-summary-sheet').innerText()).toContain('Поки вас не було');
      await page.reload();
      await page.locator('#weekly-summary-sheet').waitFor();
      expect((await readStageSave(page)).pendingReturnReport).not.toBeNull();
      expect(await page.locator('#weekly-summary-sheet').count()).toBe(1);
      await page.locator('[data-action="close-period-report"]').click();
      await expect.poll(() => readStageSave(page).then((state) => state.pendingReturnReport)).toBeNull();
      expect(await page.locator('#weekly-summary-sheet').count()).toBe(0);

      const stock = growingFixture();
      stock.adviser.enabled = false;
      stock.batches = [{ batchId: 'BATCH-barley', skuCode: 'SKU-21', quantityTons: 10, reservedTons: 0,
        moisturePct: 12, qualityPct: 95, harvestedAtMinute: stock.gameMinute - 18 * 1440,
        expiresAtMinute: stock.gameMinute + 180 * 1440, storageId: 'ST-LOCAL', cycleRef: null }];
      await loadFixture(page, stock);
      await page.evaluate(() => { location.hash = '#/bazar?item=C-03'; });
      await page.locator('[data-market-sale-quantity]').fill('5');
      const saleState = await readStageSave(page);
      const quote = quoteSale(projectV41ForExecution(saleState), 'C-03', 5);
      expect(quote.ok).toBe(true);
      await page.locator('[data-market-sell]').click();
      await expect.poll(() => readStageSave(page).then((state) => state.batches[0]!.quantityTons)).toBe(5);
      const sold = await readStageSave(page);
      expect(sold.ledger.filter((entry) => entry.kind === 'INCOME').reduce((sum, entry) => sum + entry.amount, 0)).toBe(quote.revenueUah);
      await page.locator('[data-market-alert-target]').fill(String(Math.ceil(quote.priceAfterUahPerTon * 1.2)));
      await page.locator('[data-market-alert-set]').click();
      await expect.poll(() => readStageSave(page).then((state) => state.priceAlerts.length)).toBe(1);
      await assertStageUI(page);

      const calendarState = await readStageSave(page);
      const catalog = selectFieldCatalog(calendarState);
      const startParcelId = selectStartParcelId(catalog, calendarState.catalog.startOblastId);
      const secondParcel = catalog.find((parcel) => parcel.oblastId === calendarState.fields[0]!.oblastId
        && parcel.id !== startParcelId && parcel.mode === 'free');
      if (!secondParcel) throw new Error('CALENDAR_SECOND_PARCEL_MISSING');
      calendarState.catalog.parcels[secondParcel.id] = { mode: 'owned', since: calendarState.gameMinute };
      calendarState.fields.push({
        ...structuredClone(calendarState.fields[0]!),
        fieldId: secondParcel.id,
        cropId: null,
        plannedCropId: 'C-08',
        stage: 'FALLOW',
        progressPct: 0,
        growthRemainingMinutes: 0,
        growth: null,
      });
      await loadFixture(page, calendarState);
      await page.evaluate(() => { location.hash = '#/mapa/hospodarstvo/kalendar'; });
      await page.locator('[data-calendar-field]').first().waitFor();
      expect(await page.locator('#hospodarstvo-sheet').innerText()).toMatch(/Сівба|сівби/);
      expect(await page.locator('#hospodarstvo-sheet').innerText()).toContain('Зарплата');
      await page.locator('[data-calendar-field]').first().click();
      await page.locator('.plot-screen').waitFor();
      await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/mapa\/oblast\/UA-\d+\/dilyanka\//);
      await page.evaluate(() => { location.hash = '#/mapa/hospodarstvo/groshi'; });
      await page.locator('.finance-panel').waitFor();
      expect(await page.locator('#hospodarstvo-sheet').innerText()).toMatch(/собівартість|Витрати/i);
      expect(await page.locator('#hospodarstvo-sheet').innerText()).toContain('Підрядник чи своя техніка');
      await assertStageUI(page);

      await goMap(page);
      await openSettings(page);
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-transfer-export]').click()]);
      const path = await download.path();
      if (!path) throw new Error('DOWNLOAD_MISSING');
      const text = readFileSync(path, 'utf8');
      const exported = await readStageSave(page);
      await page.evaluate(() => localStorage.clear());
      await page.locator('[data-transfer-file]').setInputFiles({ name: 'game.json', mimeType: 'application/json', buffer: Buffer.from(text) });
      await page.locator('[data-transfer-confirm]').waitFor();
      expect(await page.locator('[data-save-transfer]').innerText()).toContain('Поточна гра буде замінена');
      await page.locator('[data-transfer-confirm]').click();
      await expect.poll(() => readStageSave(page).then((state) => state.balance.UAH)).toBe(exported.balance.UAH);
      const restored = await readStageSave(page);
      expect(restored).toEqual({ ...exported, lastRealTimestamp: restored.lastRealTimestamp });
      await page.locator('[data-transfer-file]').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('broken') });
      await expect.poll(() => page.locator('[data-save-transfer]').innerText()).toContain('Це не збереження');
      expect(await readStageSave(page)).toEqual(restored);
      await assertStageUI(page);

      await page.evaluate(() => {
        const prototype = Storage.prototype as Storage & { originalSetItem?: Storage['setItem'] };
        prototype.originalSetItem = prototype.setItem;
        prototype.setItem = function (key, value) {
          if (key.startsWith('sadyba.save.v41')) throw new DOMException('Full', 'QuotaExceededError');
          prototype.originalSetItem!.call(this, key, value);
        };
      });
      await page.locator('[data-action="save"]').click();
      await page.locator('.save-quota-banner').waitFor();
      expect(await page.locator('.save-quota-banner [data-save-export]').count()).toBe(1);
      await page.evaluate(() => {
        const prototype = Storage.prototype as Storage & { originalSetItem?: Storage['setItem'] };
        if (!prototype.originalSetItem) throw new Error('STORAGE_RESTORE_MISSING');
        prototype.setItem = prototype.originalSetItem; delete prototype.originalSetItem;
      });
      await page.locator('[data-action="save"]').click();
      await expect.poll(() => page.locator('.save-quota-banner').count()).toBe(0);

      stock.lastRealTimestamp = await page.evaluate(() => Date.now());
      const v40 = await serializeSaveV40(projectV41ToV40(stock));
      await page.evaluate((text) => {
        localStorage.clear(); localStorage.setItem('sadyba.save.v40', text); sessionStorage.clear();
        history.replaceState(null, '', '#/mapa');
      }, v40);
      await page.reload();
      await expect.poll(() => readStageSave(page).then((state) => state.schemaVersion)).toBe(41);
      expect(await page.evaluate(() => localStorage.getItem('sadyba.save.v40'))).toBe(v40);
      await assertStageUI(page);
    } finally { await page.close(); }
  }, 240_000);
});
