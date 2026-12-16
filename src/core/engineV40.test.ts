import { describe, expect, it } from 'vitest';
import { assumptions } from './config';
import { applyCropDay, fertilizerNeedKgAiPerHa, soilSupply } from './agronomy';
import { createInitialStateV40 } from './initialStateV40';
import {
  advanceNonHomeFields, consumeInput, executeV40FieldOperation, executeV40ParcelCommand, executeV40SetupCommand,
  executeV40Sale,
} from './engineV40';
import { startFieldRentUah } from './lease';
import { quoteOperation } from './operations';
import { isRainBlocked, weatherForDate } from './weather';
import { selectFieldCatalog } from './data/fieldCatalog/selectFieldCatalog';
import { marketPrice } from './market';
import { advanceOfflineTimeV40 } from '../ui/gameClock';
import { selectLoopStep } from '../ui/selectors/loopStep';
import { deserializeSaveV40, serializeSaveV40 } from './save';
import { mergeV39IntoV40, projectV40ToV39 } from './saveV40Migration';

describe('симуляція додаткових полів v40', () => {
  it('оновлює водний баланс стартового поля і в періоді без культури', () => {
    const state = createInitialStateV40(20260301, 'UA-32');
    const field = state.fields[0]!;
    const day = weatherForDate(state.seed, field.oblastId, '2026-03-02');
    const expected = applyCropDay(field, day).field;

    const advanced = advanceNonHomeFields({ ...state, gameMinute: 1440 }, 0, 1440, new Set(), state);

    expect(advanced.fields[0]?.waterMm).toBe(expected.waterMm);
    expect(advanced.fields[0]?.moisturePct).toBe(expected.moisturePct);
  });

  it('накопичує втрати врожаю після завершення вікна збирання', () => {
    const state = createInitialStateV40(20260301, 'UA-32');
    const field = state.fields[0]!;
    field.cropId = 'C-08';
    field.stage = 'READY';
    field.progressPct = 100;
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: 5,
    };
    const fromMinute = 300 * 1440;
    state.gameMinute = fromMinute;

    const advanced = advanceNonHomeFields(state, fromMinute, fromMinute + 1440, new Set(), state);

    expect(advanced.fields[0]?.growth?.lateLossPct).toBe(0.5);
  });

  it('просуває ріст і водний баланс поля за його добовими кроками', () => {
    const state = createInitialStateV40();
    const field = structuredClone(state.fields[0]!);
    field.fieldId = 'UA-32-FIELD-01';
    field.stage = 'GROWING';
    field.cropId = 'C-03';
    field.growthRemainingMinutes = assumptions.barleyGrowthDurationGameMinutes;
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    state.fields.push(field);

    const advanced = advanceNonHomeFields(state, 0, 1440);
    const result = advanced.fields[1]!;

    expect(result.growthRemainingMinutes).toBe(assumptions.barleyGrowthDurationGameMinutes - 1440);
    expect(result.progressPct).toBe(Number((1440 / assumptions.barleyGrowthDurationGameMinutes * 100).toFixed(1)));
    expect(result.growth?.sumEtcMm).toBeGreaterThan(0);
    const home = state.fields[0]!;
    const expectedHome = applyCropDay(home, weatherForDate(state.seed, home.oblastId, '2026-03-02')).field;
    expect(advanced.fields[0]).toEqual(expectedHome);
  });
});

describe('команди господарства v40', () => {
  it('змінює налаштування порад без повідомлення про підтвердження', () => {
    const state = createInitialStateV40();
    const result = executeV40SetupCommand(state, {
      commandKey: 'adviser-enable', commandType: 'ADVISER_SET',
      payload: { enabled: true }, issuedAtGameMinute: state.gameMinute,
    });
    expect(result.ok).toBe(true);
    expect(result.state.adviser.enabled).toBe(true);
    expect(result.events).toEqual([]);
    expect(result.state.eventLog).toEqual(state.eventLog);
  });

  it('зберігає вибір культури між кроками, проєкцією і повторним відкриттям', async () => {
    const state = createInitialStateV40();
    const field = state.fields[0]!;
    field.tenure = 'LEASED';
    field.leaseUntilMinute = assumptions.parcelRentTermGameMinutes;
    field.soilAnalyzed = true;
    field.npk = { n: 0, p: 0, k: 0 };
    const chosen = executeV40SetupCommand(state, {
      commandKey: 'choose-soy', commandType: 'SELECT_CROP',
      payload: { fieldId: field.fieldId, cropId: 'C-08' }, issuedAtGameMinute: 0,
    });
    expect(chosen.ok).toBe(true);
    const merged = mergeV39IntoV40(chosen.state, projectV40ToV39(chosen.state));
    const restored = await deserializeSaveV40(await serializeSaveV40(merged));
    expect(restored.fields[0]?.plannedCropId).toBe('C-08');
    expect(selectLoopStep(restored, 'C-08').id).toBe('INPUTS');
    for (const stock of Object.values(restored.inputs)) stock.quantity = 1_000_000;
    expect(selectLoopStep(restored, 'C-08').id).toBe('TILL');
    restored.fields[0]!.tilled = true;
    expect(selectLoopStep(restored, 'C-08').id).toBe('FERTILIZE');
  });

  it('продає врожай з точністю до кілограма і відхиляє дрібніші кількості', () => {
    const state = createInitialStateV40();
    state.batches.push({
      batchId: 'fractional', skuCode: 'SKU-26', quantityTons: 1.001, reservedTons: 0,
      moisturePct: 14, qualityPct: 95, harvestedAtMinute: 0, expiresAtMinute: 1440,
      storageId: 'ST-LOCAL', cycleRef: null,
    });
    const command = {
      commandKey: 'fractional-sale', commandType: 'SELL_BATCH' as const,
      payload: { batchId: 'fractional', quantityTons: 1.001 }, issuedAtGameMinute: 0,
    };
    expect(executeV40Sale(state, command).ok).toBe(true);
    expect(executeV40Sale(state, { ...command, payload: { ...command.payload, quantityTons: 1.0001 } }).code)
      .toBe('INVALID_QUANTITY');
  });

  it('продає v40-партію і записує виручку до звіту циклу', () => {
    const state = createInitialStateV40();
    const batch = {
      batchId: 'BATCH-V40-SALE',
      skuCode: 'SKU-26',
      quantityTons: 10,
      reservedTons: 0,
      moisturePct: 14,
      qualityPct: 95,
      harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + 30 * 1440,
      storageId: 'ST-LOCAL' as const,
      cycleRef: 'FIELD-01#1',
    };
    state.batches.push(batch);
    state.cycleHistory.push({
      fieldId: 'FIELD-01',
      cycleNo: 1,
      cropId: 'C-08',
      areaHa: 20,
      sownAtMinute: 0,
      harvestedAtMinute: state.gameMinute,
      costs: { RENT: 0, SOIL: 0, SEED: 0, FERTILIZER: 0, HERBICIDE: 0, SERVICES: 0, FUEL: 0 },
      harvestedTons: 10,
      soldTons: 0,
      revenueUah: 0,
      factors: { water: 1, nutrients: 1, weeds: 1, frost: 1, late: 1 },
    });
    const expectedRevenue = Number((5 * marketPrice(state, 'C-08')).toFixed(2));
    const result = executeV40Sale(state, {
      commandKey: 'sell-v40-batch',
      commandType: 'SELL_BATCH',
      payload: { batchId: batch.batchId, quantityTons: 5 },
      issuedAtGameMinute: state.gameMinute,
    });

    expect(result.ok).toBe(true);
    expect(result.state.balance.UAH).toBe(state.balance.UAH + expectedRevenue);
    expect(result.state.cycleHistory[0]).toMatchObject({ soldTons: 5, revenueUah: expectedRevenue });
    expect(result.state.batches[0]?.quantityTons).toBe(5);
  });

  it('створює v40-поле під час оренди ділянки й зберігає витрати після купівлі', () => {
    const initial = createInitialStateV40(20260301, 'UA-32');
    initial.balance.UAH = 1_000_000_000;
    const parcel = selectFieldCatalog(initial).find((field) => field.tier === 'T1' && field.mode === 'free');
    if (!parcel) throw new Error('FREE_T1_PARCEL_MISSING');

    const rented = executeV40ParcelCommand(initial, {
      commandKey: 'rent-parcel-v40',
      commandType: 'RENT_PARCEL',
      payload: { parcelId: parcel.id },
      issuedAtGameMinute: 0,
    }, selectFieldCatalog(initial));
    expect(rented.ok).toBe(true);
    expect(rented.state.fields).toHaveLength(2);
    const rentedField = rented.state.fields.find((field) => field.fieldId === parcel.id);
    expect(rentedField).toMatchObject({
      tenure: 'LEASED',
      leaseUntilMinute: assumptions.parcelRentTermGameMinutes,
    });
    const rentCost = rentedField?.cycle.costs.RENT;

    const purchased = executeV40ParcelCommand(rented.state, {
      commandKey: 'buy-parcel-v40',
      commandType: 'BUY_PARCEL',
      payload: { parcelId: parcel.id },
      issuedAtGameMinute: 0,
    }, selectFieldCatalog(rented.state));
    expect(purchased.ok).toBe(true);
    expect(purchased.state.fields.find((field) => field.fieldId === parcel.id))
      .toMatchObject({ tenure: 'OWNED', leaseUntilMinute: null, cycle: { costs: { RENT: rentCost } } });
  });

  it('купує вводи партіями та списує їх за середньозваженою собівартістю', () => {
    let state = createInitialStateV40();
    const firstPurchase = executeV40SetupCommand(state, {
      commandKey: 'buy-seed-1', commandType: 'BUY_INPUT',
      payload: { inputId: 'SKU-05', quantity: 25 }, issuedAtGameMinute: 0,
    });
    expect(firstPurchase.ok).toBe(true);
    state = firstPurchase.state;

    const secondPurchase = executeV40SetupCommand(state, {
      commandKey: 'buy-seed-2', commandType: 'BUY_INPUT',
      payload: { inputId: 'SKU-05', quantity: 25 }, issuedAtGameMinute: 0,
    });
    expect(secondPurchase.state.inputs['SKU-05']).toEqual({ quantity: 50, valueUah: 1600 });
    expect(consumeInput(secondPurchase.state, 'SKU-05', 25)).toBe(800);
    expect(secondPurchase.state.inputs['SKU-05']).toEqual({ quantity: 25, valueUah: 800 });
  });

  it('орендує поле за ставкою області та запускає аналіз із задачею завершення', () => {
    const initial = createInitialStateV40();
    const rent = executeV40SetupCommand(initial, {
      commandKey: 'rent-start', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    expect(rent.ok).toBe(true);
    expect(rent.state.balance.UAH).toBe(initial.balance.UAH - startFieldRentUah(initial));
    expect(rent.state.eventLog.at(-1)).toContain('Поле старту орендовано на рік.');

    const analysis = executeV40SetupCommand(rent.state, {
      commandKey: 'soil-start', commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    expect(analysis.ok).toBe(true);
    expect(analysis.state.fields[0]?.stage).toBe('SOIL_ANALYSIS');
    expect(analysis.state.activeTasks[0]?.kind).toBe('SOIL_ANALYSIS');
    expect(analysis.state.scheduledEvents).toContainEqual(expect.objectContaining({
      kind: 'TASK_COMPLETION',
      dueGameMinute: assumptions.soilSamplingDurationGameMinutes,
    }));
  });

  it('показує оновлений запас ґрунту після завершення аналізу', () => {
    let state = createInitialStateV40(20260301, 'UA-32');
    const rent = executeV40SetupCommand(state, {
      commandKey: 'rent-soil-complete', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    state = rent.state;
    const analysis = executeV40SetupCommand(state, {
      commandKey: 'soil-complete', commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    const completed = advanceNonHomeFields(
      { ...analysis.state, gameMinute: assumptions.soilSamplingDurationGameMinutes },
      0,
      assumptions.soilSamplingDurationGameMinutes,
      new Set(),
      analysis.state,
    );

    expect(completed.fields[0]?.npk).toEqual(soilSupply(state.seed, 'FIELD-01'));
    expect(completed.eventLog.some((entry) => entry.includes('План добрив оновлено.'))).toBe(true);
  });

  it('завершує аналіз на домашньому полі через v40 годинник', () => {
    let state = createInitialStateV40(20260301, 'UA-32');
    const rent = executeV40SetupCommand(state, {
      commandKey: 'clock-soil-rent', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    state = rent.state;
    const analysis = executeV40SetupCommand(state, {
      commandKey: 'clock-soil-analysis', commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });

    const completed = advanceOfflineTimeV40(
      { ...analysis.state, lastRealTimestamp: 1_000 },
      1_000 + 30 * 60 * 60 * 1000,
    );

    expect(completed.error).toBeNull();
    expect(completed.state.fields[0]).toMatchObject({
      stage: 'FALLOW',
      soilAnalyzed: true,
      npk: soilSupply(state.seed, 'FIELD-01'),
    });
    expect(completed.state.activeTasks.some((task) =>
      task.kind === 'SOIL_ANALYSIS' && task.targetFieldId === 'FIELD-01')).toBe(false);
    expect(completed.state.eventLog.some((entry) => entry.includes('План добрив оновлено.'))).toBe(true);
  });

  it('зберігає пропуск аналізу, використовує повну норму і дозволяє аналіз пізніше', async () => {
    const state = createInitialStateV40();
    const rented = executeV40SetupCommand(state, {
      commandKey: 'skip-soil-rent', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    const skipped = executeV40SetupCommand(rented.state, {
      commandKey: 'skip-soil', commandType: 'SKIP_SOIL_ANALYSIS',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });

    expect(skipped.ok).toBe(true);
    expect(skipped.state.fields[0]).toMatchObject({ stage: 'FALLOW', soilAnalyzed: false, soilAnalysisSkipped: true });
    expect(skipped.state.balance.UAH).toBe(rented.state.balance.UAH);
    expect(skipped.state.activeTasks).toHaveLength(0);
    expect(skipped.events[0]).toContain('пропущено');
    const restored = await deserializeSaveV40(await serializeSaveV40(skipped.state));
    const merged = mergeV39IntoV40(restored, projectV40ToV39(restored));
    expect(merged.fields[0]?.soilAnalysisSkipped).toBe(true);
    expect(selectLoopStep(merged, 'C-08').id).toBe('CROP');
    expect(fertilizerNeedKgAiPerHa(merged.fields[0]!, 'C-08')).toEqual({ n: 40, p: 60, k: 60 });
    const analysis = executeV40SetupCommand(merged, {
      commandKey: 'analyze-after-skip', commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: merged.gameMinute,
    });
    expect(analysis.ok).toBe(true);
    expect(analysis.state.fields[0]).toMatchObject({ soilAnalyzed: false, soilAnalysisSkipped: false, stage: 'SOIL_ANALYSIS' });
  });

  it('відхиляє закупівлю, яка не відповідає кратності паковання', () => {
    const state = createInitialStateV40();
    const result = executeV40SetupCommand(state, {
      commandKey: 'buy-invalid', commandType: 'BUY_INPUT',
      payload: { inputId: 'HERB-01', quantity: 6 }, issuedAtGameMinute: 0,
    });
    expect(result).toMatchObject({ ok: false, code: 'INVALID_QUANTITY', state });
  });

  it('виконує культивацію підрядником як польову задачу та завершує її за розкладом', () => {
    let state = createInitialStateV40();
    const rent = executeV40SetupCommand(state, {
      commandKey: 'rent-till', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    state = rent.state;
    state.calendarDate = Array.from({ length: 31 }, (_, index) => `2026-03-${String(index + 1).padStart(2, '0')}`)
      .find((date) => !isRainBlocked(weatherForDate(state.seed, state.fields[0]!.oblastId, date)))!;

    const quote = quoteOperation(state, 'FIELD-01', 'TILL', 'CONTRACTOR');
    const started = executeV40FieldOperation(state, {
      commandKey: 'till-start', commandType: 'TILL_FIELD',
      payload: { fieldId: 'FIELD-01', executor: 'CONTRACTOR' }, issuedAtGameMinute: 0,
    });
    expect(quote.ok).toBe(true);
    expect(started.ok).toBe(true);
    expect(started.state.fields[0]?.cycle.costs.SERVICES).toBe(quote.feeUah);
    expect(started.events[0]).toMatch(/^Підрядник: Оранка · Поле старту · до \d+ \S+\.$/);
    expect(started.state.ledger.at(-1)?.description).toBe('Підрядник: Оранка · Поле старту');

    const finishMinute = quote.durationMinutes;
    const completed = advanceNonHomeFields(started.state, 0, finishMinute);
    expect(completed.fields[0]?.tilled).toBe(true);
    expect(completed.activeTasks).toHaveLength(0);
    expect(completed.eventLog.at(-1)).toContain('Поле старту культивовано.');
  });

  it('відкладає завершення оренди поля з посівом і завершує оренду порожнього поля', () => {
    const occupied = createInitialStateV40();
    occupied.fields[0]!.tenure = 'LEASED';
    occupied.fields[0]!.leaseUntilMinute = 60;
    occupied.fields[0]!.cropId = 'C-08';
    occupied.fields[0]!.stage = 'GROWING';
    occupied.fields[0]!.growthRemainingMinutes = assumptions.soybeanGrowthDurationGameMinutes;
    occupied.fields[0]!.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    const expiredOccupied = { ...occupied, gameMinute: 60 };
    const deferred = advanceNonHomeFields(expiredOccupied, 0, 60, new Set(), occupied);
    expect(deferred.fields[0]?.tenure).toBe('LEASED');
    expect(deferred.eventLog.some((entry) => entry.includes('після збирання'))).toBe(true);

    const empty = createInitialStateV40();
    empty.fields[0]!.tenure = 'LEASED';
    empty.fields[0]!.leaseUntilMinute = 60;
    const expiredEmpty = advanceNonHomeFields({ ...empty, gameMinute: 60 }, 0, 60, new Set(), empty);
    expect(expiredEmpty.fields[0]).toMatchObject({ tenure: 'NONE', leaseUntilMinute: null });
  });
});
