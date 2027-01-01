import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GAME_MINUTES_PER_REAL_SECOND } from './ui/gameClock';
import { readStageSave, startStageHarness, viewportCases, type StageHarness } from './testUtils/stageOE2e';
import type { WorldStateV41 } from './core/types';

let harness: StageHarness;
const PARCEL = 'UA-32-F0028';
const placement = (state: WorldStateV41, unitId: string) => state.logistics!.machines[unitId]!;

describe('перша петля: поле → ангар → техніка в дилера → АЗС → дискування → ангар (DEC-118)', () => {
  beforeAll(async () => { harness = await startStageHarness(); }, 60_000);
  afterAll(async () => { await harness?.browser.close(); await harness?.server.close(); }, 60_000);

  it.each(viewportCases)('проходить петлю гравця: $name', async (viewport) => {
    const page = await harness.browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.isMobile,
      hasTouch: viewport.hasTouch,
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    const save = () => readStageSave(page);
    const forward = async (minutes: number) => { await page.clock.fastForward(minutes / GAME_MINUTES_PER_REAL_SECOND * 1000); };
    try {
      await page.clock.install();
      await page.goto(harness.url);
      await page.locator('[data-start-oblast="UA-32"]').click();
      await page.locator('[data-adviser-toggle]').uncheck();
      await page.locator('[data-action="start-game"]').click();
      await page.locator('[data-nav-more]').waitFor();
      await expect.poll(async () => (await save()).catalog.startOblastId).toBe('UA-32');
      expect((await save()).balance.UAH).toBe(1_000_000_000);

      // 1. Земля → «На продаж» → «Наділ · 6,2 га» біля Кагарлика.
      await page.locator('[data-nav-more]').click();
      await page.locator('#more-sheet [data-route="zemlia"]').click();
      await page.locator('[data-section-hash="#/zemlia/na-prodazh"]').click();
      const offer = page.locator('[data-land-sale="' + PARCEL + '"]');
      expect(await offer.locator('h3').textContent()).toBe('Наділ · 6,2 га');
      expect(await offer.locator('[data-land-distance]').textContent()).toContain('8,3 км до АЗС · Кагарлик');
      await page.locator('[data-land-acquire="buy"][data-land-parcel="' + PARCEL + '"]').click();
      await page.locator('[data-parcel-confirm]').click();
      await expect.poll(async () => (await save()).balance.UAH).toBe(999_399_456);
      expect((await save()).fields.find((field) => field.fieldId === PARCEL)?.tenure).toBe('OWNED');
      await page.locator('[data-land-open="' + PARCEL + '"]').waitFor();

      // 2. Склади → «Купити готовий» → ангар біля Кагарлика; пального й бочки тут не купити.
      await page.locator('.app-nav [data-nav-item="sklady"]').click();
      await page.locator('[data-sites-tab="buy"]').click();
      expect(await page.locator('[data-site-sale="HG-01"]').textContent()).toContain('6,8 км до поля');
      expect(await page.locator('[data-buy-fuel]').count()).toBe(0);
      const tank = page.locator('[data-tank-buy]').first();
      expect(await tank.isDisabled()).toBe(true);
      expect(await page.locator('#tank-reason-0').textContent()).toContain('Щоб забрати бочку, потрібен власний транспорт');
      await page.locator('[data-site-buy="HG-01"]').click();
      await expect.poll(async () => (await save()).balance.UAH).toBe(997_449_456);
      await page.locator('[data-site-owned="HG-01"]').waitFor();
      if (viewport.isMobile) {
        const farm = page.locator('#hospodarstvo-sheet');
        const checkTitle = async () => expect(await farm.locator('h2').first().evaluate((title) => title.scrollWidth <= title.clientWidth + 1)).toBe(true);
        await checkTitle();
        const activeVisible = async (selector: string) => farm.locator(selector).evaluate((tab) => {
          const rect = tab.getBoundingClientRect();
          const track = tab.closest('.segmented')!.getBoundingClientRect();
          return rect.left >= track.left - 1 && rect.right <= track.right + 1;
        });
        expect(await activeVisible('[data-sadyba-tab="sklad"]')).toBe(true);
        await farm.locator('[data-sheet-toggle]').click();
        await expect.poll(() => farm.getAttribute('data-sheet-state')).toBe('full');
        expect(await farm.evaluate((sheet) => Math.round(sheet.getBoundingClientRect().width))).toBe(viewport.width);
        await farm.locator('[data-sadyba-tab="oglyad"]').click();
        await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/mapa/hospodarstvo');
        expect(await farm.getAttribute('data-sheet-state')).toBe('full');
        await farm.locator('[data-sadyba-tab="sklad"]').click();
        await farm.locator('[data-site-owned="HG-01"]').waitFor();
        expect(await farm.getAttribute('data-sheet-state')).toBe('full');
        const clipped = await farm.locator('[data-sadyba-tab], [data-sites-tab]').evaluateAll((tabs) => tabs.filter((tab) => {
          const rect = tab.getBoundingClientRect();
          return rect.left < 0 || rect.right > innerWidth + 1;
        }).map((tab) => tab.textContent));
        expect(clipped).toEqual([]);
        await farm.locator('[data-sheet-toggle]').click();
        await expect.poll(() => farm.getAttribute('data-sheet-state')).toBe('half');
      }

      // 3. Торгівля → Техніка: дилер «Жнивар» · Біла Церква; техніка чекає на майданчику.
      await page.locator('.app-nav [data-route="bazar"]').click();
      await page.locator('[data-section-hash="#/bazar/tekhnika"]').click();
      expect(await page.locator('[data-dealer-heading] h3').textContent()).toBe('Дилер техніки «Жнивар» · Біла Церква');
      for (const [model, balance] of [['M-01', 996_979_456], ['M-19', 996_858_456]] as const) {
        await page.locator('[data-fleet-buy="' + model + '"]').click();
        if (model === 'M-01') expect(await page.locator('[data-buy-pickup]').textContent()).toContain('у баку 25 л');
        await page.locator('[data-fleet-confirm="buy"]').click();
        await expect.poll(async () => (await save()).balance.UAH).toBe(balance);
      }
      const bought = await save();
      const tractor = bought.machines.find((machine) => machine.modelId === 'M-01')!.unitId;
      const disc = bought.machines.find((machine) => machine.modelId === 'M-19')!.unitId;
      expect(placement(bought, tractor)).toMatchObject({ location: { kind: 'DEALER', siteId: 'DL-01' }, fuelLiters: 25 });
      expect(placement(bought, disc)).toMatchObject({ location: { kind: 'DEALER', siteId: 'DL-01' }, fuelLiters: 0 });

      // 4. Працівники → тракторист.
      await page.locator('.app-nav [data-route="pratsivnyky"]').click();
      await page.locator('[data-section-hash="#/pratsivnyky/naimannia"]').click();
      await page.locator('[data-staff-hire="S-01"]').click();
      await expect.poll(async () => (await save()).workers.some((worker) => worker.specialtyId === 'S-01')).toBe(true);

      // 5. Техніка → Садиба 50 → «Причепити…» → борона 1,8 м.
      await page.locator('.app-nav [data-route="tekhnika"]').click();
      await page.locator('[data-fleet-unit="' + tractor + '"]').click();
      expect(await page.locator('[data-machine-location]').textContent()).toBe('Стоїть: майданчик дилера · Біла Церква');
      expect(await page.locator('[data-machine-tank]').textContent()).toContain('Бак 25 / 55 л');
      await page.locator('[data-hitch-open]').click();
      await page.locator('[data-hitch-pick="' + disc + '"]').click();
      await expect.poll(async () => placement(await save(), disc).hitchedToUnitId).toBe(tractor);
      expect(await page.locator('[data-machine-hitch]').textContent()).toContain('Причеплено: Дискова борона');

      // 6. «Поїхати…»: напряму на поле — пального на роботу не вистачить → «Маршрут через АЗС».
      await page.locator('[data-route-open]').click();
      await page.locator('[data-route-destination]').selectOption('FIELD:' + PARCEL);
      expect(await page.locator('[data-route-warning]').textContent()).toContain('Маршрут через АЗС');
      await page.locator('[data-route-via-station]').click();
      expect(await page.locator('[data-route-station]').inputValue()).toBe('ST-01');
      const legs = await page.locator('[data-route-legs] li').allTextContents();
      expect(legs[0]).toContain('АЗС · Кагарлик: 67,1 км · 2 год 42 хв · 13,4 л');
      expect(legs[0]).toMatch(/заправка 43,4 л = 4\s032\s₴/);
      expect(legs[1]).toContain('8,3 км · 20 хв · 1,7 л');
      await page.locator('[data-route-go]').click();
      await expect.poll(async () => placement(await save(), tractor).location.kind).toBe('ROAD');
      expect(placement(await save(), disc).location.kind).toBe('ROAD');
      expect(await page.locator('[data-machine-location]').textContent()).toContain('У дорозі →');

      await forward(165);
      await expect.poll(async () => placement(await save(), tractor).location.kind).toBe('STATION');
      const atStation = await save();
      expect(placement(atStation, tractor).fuelLiters).toBeCloseTo(55, 1);
      expect(atStation.balance.UAH).toBe(996_854_424);
      expect(atStation.ledger.some((entry) => entry.description.startsWith('Пальне · АЗС · Кагарлик · 43,4 л'))).toBe(true);
      await forward(45);
      await expect.poll(async () => placement(await save(), tractor).location).toMatchObject({ kind: 'FIELD_EDGE', fieldId: PARCEL });
      expect(placement(await save(), tractor).fuelLiters).toBeCloseTo(53.3, 1);

      // 7. «Відправити на роботу» → дискування; після роботи — мій ангар.
      await page.locator('[data-work-open]').click();
      await page.locator('[data-work-implement]').selectOption(disc);
      await page.locator('[data-work-field]').selectOption(PARCEL);
      expect(await page.locator('[data-work-fuel]').textContent()).toContain('44,3 л');
      expect(await page.locator('[data-work-return-summary]').textContent()).toContain('6,8 км');
      if (viewport.isMobile) {
        await page.locator('.machine-work-dialog').evaluate((dialog) => { dialog.scrollTop = 0; });
        const startVisible = await page.locator('[data-work-start]').evaluate((button) => {
          const dialog = button.closest('.machine-work-dialog')!.getBoundingClientRect();
          const rect = button.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return rect.top >= dialog.top - 1 && rect.bottom <= dialog.bottom + 1
            && rect.left >= dialog.left - 1 && rect.right <= dialog.right + 1
            && (hit === button || button.contains(hit));
        });
        expect(startVisible).toBe(true);
      }
      await page.locator('[data-work-start]').click();
      await expect.poll(async () => (await save()).activeTasks.some((task) => task.kind === 'DISC')).toBe(true);
      const started = await save();
      const task = started.activeTasks.find((item) => item.kind === 'DISC')! as { remainingMinutes: number };
      expect(task).toMatchObject({ kind: 'DISC', targetFieldId: PARCEL, machineUnitIds: [tractor, disc] });
      expect(started.fuelStockLiters).toBe(0);
      expect(await page.locator('[data-fleet-unit="' + tractor + '"]').textContent()).toContain('Працює');

      // 8. Поле оброблене, трактор сам повернувся в ангар з 7,6 л.
      await forward(Math.ceil(task.remainingMinutes / 15) * 15 + 60);
      await expect.poll(async () => (await save()).fields.find((field) => field.fieldId === PARCEL)?.tilled).toBe(true);
      await expect.poll(async () => placement(await save(), tractor).location).toMatchObject({ kind: 'HANGAR', siteId: 'HG-01' });
      const done = await save();
      expect(placement(done, tractor).fuelLiters).toBeCloseTo(7.6, 1);
      expect(placement(done, disc).location).toMatchObject({ kind: 'HANGAR', siteId: 'HG-01' });
      expect(done.activeTasks).toEqual([]);
      expect(done.logistics!.journeys.every((journey) => journey.legs.every((leg) => leg.done))).toBe(true);
      await page.locator('[data-fleet-unit="' + tractor + '"]').click();
      expect(await page.locator('[data-machine-location]').textContent()).toBe('Стоїть: Ангар 18×36 м · біля Кагарлика');
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  }, 180_000);
});
