import { describe, expect, it } from 'vitest';
import { makeWorker } from '../testUtils/workerFixture';
import { calculateOfflineMinutes, executeCommand } from './engine';
import { assumptions } from './config';
import { marketPrice } from './market';
import { weatherKind } from './weather';
import { createInitialState } from './initialState';
import { selectStartParcelId } from './parcels';
import { selectFieldCatalog } from './data/fieldCatalog/selectFieldCatalog';
import { deserializeSave, serializeSave, validateState } from './save';
import { enqueueEvent, takeDueEvents } from './eventQueue';
import {
  animalCatalog, cropCatalog, machineIds, machineryCatalog, processedProductCatalog,
  processingRecipeCatalog, resourceCatalog, specialtyIds, staffCatalog,
} from '../data/catalog';

function run(
  state: ReturnType<typeof createInitialState>, command: Parameters<typeof executeCommand>[1],
  context?: Parameters<typeof executeCommand>[2],
) {
  const result = executeCommand(state, command, context);
  if (!result.ok) throw new Error(result.code);
  return result.state;
}

function advance(state: ReturnType<typeof createInitialState>, minutes: number) {
  return run(state, {
    commandKey: `TIME-${state.gameMinute}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes },
    issuedAtGameMinute: state.gameMinute,
  });
}

function purchaseFuel(state: ReturnType<typeof createInitialState>, liters = 100) {
  return run(state, {
    commandKey: `FUEL-PURCHASE-${state.gameMinute}-${state.fuelMovements.length}-${liters}`,
    commandType: 'BUY_FUEL',
    payload: { liters },
    issuedAtGameMinute: state.gameMinute,
  });
}

async function checksumForEnvelope(envelope: { checksumSha256: string }) {
  envelope.checksumSha256 = '';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('ядро SADYBA', () => {
  it('орендує й купує ділянки каталогу за довідковою ціною та перевіряє блокування', () => {
    let state = createInitialState(42, 'UA-05');
    let catalog = selectFieldCatalog(state);
    const t1 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T1')!;
    const t4 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T4')!;
    const t6 = catalog.find((field) => field.oblastId === 'UA-05' && field.tier === 'T6')!;
    const startId = selectStartParcelId(catalog, 'UA-05')!;
    const rent = {
      commandKey: 'PARCEL-RENT-T1', commandType: 'RENT_PARCEL' as const,
      payload: { parcelId: t1.id }, issuedAtGameMinute: state.gameMinute,
    };
    const amount = t1.rentRef!.totalUahYear!;

    expect(executeCommand(state, rent).code).toBe('FIELD_CATALOG_NOT_READY');
    expect(executeCommand(state, {
      ...rent, commandKey: 'PARCEL-RENT-BUSY', payload: { parcelId: startId },
    }, { catalog }).code).toBe('PARCEL_BUSY');
    expect(executeCommand(state, rent, { catalog }).code).toBe('OK');
    state = run(state, rent, { catalog });
    expect(state.balance.UAH).toBe(assumptions.startBalanceUah - amount);
    expect(state.ledger.at(-1)).toMatchObject({ kind: 'EXPENSE', amount, description: 'Оренда ділянки на рік', targetFieldId: t1.id });
    expect(state.catalog.parcels[t1.id]).toEqual({ mode: 'rented', since: state.gameMinute });
    expect(state.eventLog.filter((entry) => entry.includes('Ділянку орендовано на рік'))).toHaveLength(1);
    expect(executeCommand(state, rent, { catalog }).code).toBe('IDEMPOTENT');

    const t4Rent = { ...rent, commandKey: 'PARCEL-RENT-T4', payload: { parcelId: t4.id } };
    expect(executeCommand(state, t4Rent, { catalog }).code).toBe('TIER_LOCKED');
    const t6Buy = { ...rent, commandKey: 'PARCEL-BUY-T6', commandType: 'BUY_PARCEL' as const, payload: { parcelId: t6.id } };
    state.developmentStage = 3;
    catalog = selectFieldCatalog(state);
    expect(executeCommand(state, t6Buy, { catalog }).code).toBe('TIER_BUY_LATER');
    expect(executeCommand(state, { ...rent, commandKey: 'PARCEL-RENT-T6', payload: { parcelId: t6.id } }, { catalog }).ok).toBe(true);

    const buy = { ...rent, commandKey: 'PARCEL-BUY-RENTED', commandType: 'BUY_PARCEL' as const };
    const purchased = run(state, buy, { catalog });
    expect(purchased.catalog.parcels[t1.id]).toEqual({ mode: 'owned', since: state.gameMinute });
    expect(purchased.balance.UAH).toBe(state.balance.UAH - t1.priceRef!.totalUah!);

    const poor = structuredClone(state);
    poor.balance.UAH = 0;
    const poorField = selectFieldCatalog(poor).find((field) =>
      field.oblastId === 'UA-05' && field.tier === 'T1' && field.id !== t1.id)!;
    expect(executeCommand(poor, {
      ...rent, commandKey: 'PARCEL-POOR', payload: { parcelId: poorField.id },
    }, { catalog: selectFieldCatalog(poor) }).code)
      .toBe('INSUFFICIENT_FUNDS');
    const paused = structuredClone(state);
    paused.isPaused = true;
    expect(executeCommand(paused, { ...rent, commandKey: 'PARCEL-PAUSED' }, { catalog: selectFieldCatalog(paused) }).code)
      .toBe('GAME_PAUSED');
  });

  it('завершує лише оренду після ігрового року', () => {
    let state = createInitialState(42, 'UA-05');
    const catalog = selectFieldCatalog(state);
    const fields = catalog.filter((field) => field.oblastId === 'UA-05' && field.tier === 'T1');
    const rented = fields[0]!;
    const owned = fields[1]!;
    state.catalog.parcels[rented.id] = { mode: 'rented', since: state.gameMinute };
    state.catalog.parcels[owned.id] = { mode: 'owned', since: state.gameMinute };
    state = advance(state, assumptions.parcelRentTermGameMinutes);
    expect(state.catalog.parcels[rented.id]).toBeUndefined();
    expect(state.catalog.parcels[owned.id]?.mode).toBe('owned');
    expect(state.eventLog.some((entry) => entry.includes(`Строк оренди ділянки ${rented.id} завершився.`))).toBe(true);
  });

  it('обробляє чергу подій у детермінованому порядку та відхиляє дублікати', () => {
    const later = { eventId: 'EVENT-B', dueGameMinute: 60, priority: 1 as const, sequence: 2, kind: 'TASK_COMPLETION' as const, taskId: 'TASK-B' };
    const task = { eventId: 'EVENT-C', dueGameMinute: 30, priority: 1 as const, sequence: 3, kind: 'TASK_COMPLETION' as const, taskId: 'TASK-C' };
    const daily = { eventId: 'EVENT-A', dueGameMinute: 30, priority: 0 as const, sequence: 4, kind: 'DAILY_WORLD_UPDATE' as const };
    const queue = enqueueEvent(enqueueEvent(enqueueEvent([], later), task), daily);

    expect(queue.map((event) => event.eventId)).toEqual(['EVENT-A', 'EVENT-C', 'EVENT-B']);
    expect(takeDueEvents(queue, 30)).toEqual({ due: [daily, task], remaining: [later] });
    expect(() => enqueueEvent(queue, { ...later, eventId: 'EVENT-D' })).toThrow('INVALID_SCHEDULED_EVENT');
  });

  it('обліковує закупівлю дизеля, перевіряє місткість і зберігає рухи пального', async () => {
    let state = createInitialState();
    state = purchaseFuel(state, 100);

    expect(state.fuelStockLiters).toBe(100);
    expect(state.fuelMovements).toEqual([{
      movementId: state.processedCommandKeys.at(-1),
      minute: state.gameMinute,
      direction: 'IN',
      liters: 100,
      reason: 'Закупівля дизельного пального SKU-55',
    }]);
    expect(state.ledger.at(-1)?.amount).toBe(9291);

    const restored = await deserializeSave(await serializeSave(state));
    expect(restored.fuelStockLiters).toBe(100);
    expect(restored.fuelMovements).toEqual(state.fuelMovements);
    expect(validateState({ ...restored, fuelStockLiters: 99 })).toBe(false);
    expect(executeCommand(state, {
      commandKey: 'OVERFILL-FUEL-TANK',
      commandType: 'BUY_FUEL',
      payload: { liters: assumptions.fuelStoreCapacityLiters },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('STORAGE_CAPACITY_EXCEEDED');
  });

  it('плавно переводить ціни старого сейву та зберігає початок переходу', async () => {
    const original = createInitialState();
    const envelope = JSON.parse(await serializeSave(original));
    envelope.state.schemaVersion = 38;
    delete envelope.state.market;
    delete envelope.state.legacyPriceTransition;
    envelope.checksumSha256 = await checksumForEnvelope(envelope);
    let restored = await deserializeSave(JSON.stringify(envelope));
    restored.poultryHouseOwned = true;
    restored.animals.push({ batchId: 'HENS-OLD', animalId: 'A-07', heads: 50, healthPct: 100, ageDays: 140 });
    restored.batches.push({
      batchId: 'BARLEY-OLD', skuCode: 'SKU-21', quantityTons: 1, reservedTons: 0,
      moisturePct: 14, qualityPct: 100, harvestedAtMinute: restored.gameMinute,
      expiresAtMinute: restored.gameMinute + 100_000, storageId: 'ST-LOCAL',
    });
    restored = purchaseFuel(restored, 100);
    expect(restored.ledger.at(-1)?.amount).toBe(5600);
    restored = run(restored, {
      commandKey: 'OLD-FEED', commandType: 'BUY_ANIMAL_RESOURCE',
      payload: { skuCode: 'SKU-60', quantity: 1000 }, issuedAtGameMinute: restored.gameMinute,
    });
    expect(restored.ledger.at(-1)?.amount).toBe(11800);
    restored = run(restored, {
      commandKey: 'OLD-WATER', commandType: 'BUY_ANIMAL_RESOURCE',
      payload: { skuCode: 'SKU-59', quantity: 1 }, issuedAtGameMinute: restored.gameMinute,
    });
    expect(restored.ledger.at(-1)?.amount).toBe(45);
    restored.eggBatches.push({
      batchId: 'EGG-OLD', quantityThousands: 1,
      harvestedAtMinute: restored.gameMinute, expiresAtMinute: restored.gameMinute + 20_000,
    });
    restored = run(restored, {
      commandKey: 'OLD-EGGS', commandType: 'SELL_EGGS',
      payload: { batchId: 'EGG-OLD', quantityThousands: 1 }, issuedAtGameMinute: restored.gameMinute,
    });
    expect(restored.ledger.at(-1)?.amount).toBe(4200);
    restored = run(restored, {
      commandKey: 'OLD-BARLEY', commandType: 'SELL_BATCH',
      payload: { batchId: 'BARLEY-OLD', quantityTons: 1 }, issuedAtGameMinute: restored.gameMinute,
    });
    expect(restored.ledger.at(-1)?.amount).toBe(7100);
    restored = await deserializeSave(await serializeSave(restored));
    restored = advance(restored, 10 * 24 * 60);
    const intermediatePrice = marketPrice(restored, 'SKU-55');
    expect(intermediatePrice).toBeGreaterThan(56);
    expect(intermediatePrice).toBeLessThan(restored.market.prices['SKU-55']);
    restored = purchaseFuel(restored, 100);
    expect(restored.ledger.at(-1)?.amount).toBe(Math.ceil(100 * intermediatePrice));
    restored = advance(restored, 20 * 24 * 60);
    const finalPrice = restored.market.prices['SKU-55'];
    restored = purchaseFuel(restored, 100);
    expect(restored.ledger.at(-1)?.amount).toBe(Math.ceil(100 * finalPrice));
  });

  it('створює однаковий початковий світ для однакового seed і валідовує каталог', () => {
    const initial = createInitialState(42);
    expect(initial).toEqual(createInitialState(42));
    expect(initial.scheduledEvents[0]?.kind).toBe('DAILY_WORLD_UPDATE');
    expect(cropCatalog.map((crop) => crop.id)).toEqual(['C-03', 'C-08']);
    expect(machineryCatalog.map((machine) => machine.id)).toEqual(machineIds);
    expect(staffCatalog.map((worker) => worker.id)).toEqual(specialtyIds);
    expect(animalCatalog.map((animal) => animal.id)).toHaveLength(12);
    expect(resourceCatalog[0]?.priceUah).toBe(92.91);
    expect(processingRecipeCatalog[0]?.assumption).toBe('ASSUMPTION');
    expect(processedProductCatalog).toHaveLength(2);
  });

  it('обмежує офлайн-дорахунок, округлює до 15 хвилин і поважає паузу', () => {
    const state = createInitialState();
    state.lastRealTimestamp = 1_000;
    expect(calculateOfflineMinutes(state, 13_500)).toBe(15);
    expect(calculateOfflineMinutes(state, 13_600)).toBe(15);
    state.timeScale = 2;
    expect(calculateOfflineMinutes(state, 13_500)).toBe(30);
    state.timeScale = 24;
    expect(calculateOfflineMinutes(state, 13_500)).toBe(360);
    state.isPaused = true;
    expect(calculateOfflineMinutes(state, 100_000)).toBe(0);
  });

  it('змінює швидкість симуляції навіть на паузі та зберігає масштаб часу', async () => {
    let state = createInitialState();
    state = run(state, {
      commandKey: 'PAUSE-SCALE',
      commandType: 'TOGGLE_PAUSE',
      payload: { isPaused: true },
      issuedAtGameMinute: state.gameMinute,
    });
    state = run(state, {
      commandKey: 'SET-SCALE-5',
      commandType: 'SET_TIME_SCALE',
      payload: { timeScale: 5 },
      issuedAtGameMinute: state.gameMinute,
    });
    expect(state.timeScale).toBe(5);
    expect(state.eventLog.at(-1)).toBe('2026-03-01 00:00 — Швидкість симуляції: 5x.');
    expect(executeCommand(state, {
      commandKey: 'PAUSED-ADVANCE',
      commandType: 'ADVANCE_TIME',
      payload: { minutes: 75 },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('GAME_PAUSED');

    state = run(state, {
      commandKey: 'RESUME-SCALE',
      commandType: 'TOGGLE_PAUSE',
      payload: { isPaused: false },
      issuedAtGameMinute: state.gameMinute,
    });
    const restored = await deserializeSave(await serializeSave(state));
    expect(advance(restored, 75).gameMinute).toBe(state.gameMinute + 75);
    expect(restored.timeScale).toBe(5);
  });

  it('ставить на чесну паузу і не змінює час', () => {
    const initial = createInitialState();
    const paused = executeCommand(initial, {
      commandKey: 'TEST-pause', commandType: 'TOGGLE_PAUSE',
      payload: { isPaused: true }, issuedAtGameMinute: initial.gameMinute,
    }).state;
    expect(executeCommand(paused, {
      commandKey: 'TIME', commandType: 'ADVANCE_TIME',
      payload: { minutes: 15 }, issuedAtGameMinute: paused.gameMinute,
    }).code).toBe('GAME_PAUSED');
  });

  it('відтворює однакову послідовність команд без системного годинника в рушії', () => {
    const initial = createInitialState(42);
    initial.lastRealTimestamp = 1_000;
    const advanceCommand = {
      commandKey: 'REPLAY-TICK',
      commandType: 'ADVANCE_TIME' as const,
      payload: { minutes: 24 * 60 },
      issuedAtGameMinute: initial.gameMinute,
    };
    const pauseCommand = {
      commandKey: 'REPLAY-PAUSE',
      commandType: 'TOGGLE_PAUSE' as const,
      payload: { isPaused: true },
      issuedAtGameMinute: initial.gameMinute + 24 * 60,
    };

    const first = run(run(initial, advanceCommand), pauseCommand);
    const second = run(run(initial, advanceCommand), pauseCommand);

    expect(first).toEqual(second);
    expect(first.lastRealTimestamp).toBe(1_000);
  });

  it('показує прогрес задачі, відновлює його зі збереження та завершує вчасно', async () => {
    let state = createInitialState();
    state.developmentStage = 2;
    state.unlockedRegions.push('R-02');
    state.machines.push({ unitId: 'M-22-01', modelId: 'M-22', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    state.workers.push(makeWorker({ workerId: 'W-S04', specialtyId: 'S-04', grade: 1, monthlySalaryUah: 0 }));
    state.batches.push({
      batchId: 'QUEUED-CARGO', skuCode: 'SKU-21', quantityTons: 1, reservedTons: 0,
      moisturePct: 14, qualityPct: 95, harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + 100_000, storageId: 'ST-LOCAL',
    });
    state = purchaseFuel(state);
    const startMinute = state.gameMinute;
    state = run(state, {
      commandKey: 'QUEUED-DELIVERY', commandType: 'DELIVER_BATCH',
      payload: { batchId: 'QUEUED-CARGO', quantityTons: 1, routeId: 'RT-01' },
      issuedAtGameMinute: state.gameMinute,
    });

    expect(state.scheduledEvents).toHaveLength(2);
    const restored = await deserializeSave(await serializeSave(state));
    const partial = advance(restored, 75);
    expect(partial.activeTask?.durationMinutes).toBe(288);
    expect(partial.activeTask?.remainingMinutes).toBe(213);
    const resumed = await deserializeSave(await serializeSave(partial));
    expect(resumed.activeTask).toEqual(partial.activeTask);
    expect((resumed.activeTask!.durationMinutes - resumed.activeTask!.remainingMinutes)
      / resumed.activeTask!.durationMinutes * 100).toBeCloseTo(26.04, 1);
    const completed = advance(restored, 5 * 60);
    expect(completed.gameMinute).toBe(startMinute + 5 * 60);
    expect(completed.activeTask).toBeNull();
    expect(completed.scheduledEvents).toHaveLength(1);
    expect(completed.scheduledEvents[0]?.kind).toBe('DAILY_WORLD_UPDATE');
    expect(completed.ledger.find((entry) => entry.key.startsWith('SALE-DELIVERY-'))?.minute)
      .toBe(startMinute + 288);
  });

  it('виконує та переплановує добовий світовий цикл опівночі', () => {
    let state = createInitialState();
    state.poultryHouseOwned = true;
    state.animals.push({ batchId: 'MIDNIGHT-HENS', animalId: 'A-07', heads: 50, healthPct: 100, ageDays: 140 });
    state.feedStockKg = 1000;
    state.waterStockCubicMeters = 10;

    state = advance(state, 24 * 60);

    expect(state.gameMinute).toBe(1440);
    expect(state.calendarDate).toBe('2026-03-02');
    expect(state.feedStockKg).toBe(994);
    expect(state.waterStockCubicMeters).toBe(9.9875);
    expect(state.eggBatches).toHaveLength(1);
    expect(state.eventLog).toContain(
      `2026-03-02 00:00 — Добове оновлення: ${{ CLEAR: 'ясно', RAIN: 'дощ', SNOW: 'сніг' }[weatherKind(state.weatherDay)]} · ${Math.round(state.weatherDay.tMaxC)} / ${Math.round(state.weatherDay.tMinC)} °C, опади ${state.weatherDay.rainMm.toFixed(1)} мм, вологість ґрунту ${state.field.moisturePct} %.`,
    );
    expect(state.scheduledEvents).toEqual([{
      eventId: 'EVENT-1-DAILY-2880',
      dueGameMinute: 2880,
      priority: 0,
      sequence: 1,
      kind: 'DAILY_WORLD_UPDATE',
    }]);
  });

  it('дозволяє зберігати світ на паузі', () => {
    const initial = createInitialState();
    const paused = run(initial, {
      commandKey: 'PAUSE', commandType: 'TOGGLE_PAUSE',
      payload: { isPaused: true }, issuedAtGameMinute: initial.gameMinute,
    });
    const result = executeCommand(paused, {
      commandKey: 'SAVE', commandType: 'SAVE_STATE',
      payload: { slotId: 'main' }, issuedAtGameMinute: paused.gameMinute,
    });
    expect(result.ok).toBe(true);
    expect(result.state.isPaused).toBe(true);
    expect(result.stateDiff.processedCommandKeys).toContain('SAVE');
  });

  it('ідемпотентно обробляє повторний commandKey', () => {
    const initial = createInitialState();
    const rented = executeCommand(initial, {
      commandKey: 'RENT-1', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: initial.gameMinute,
    }).state;
    const repeated = executeCommand(rented, {
      commandKey: 'RENT-1', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: rented.gameMinute,
    });
    expect(repeated.code).toBe('IDEMPOTENT');
    expect(repeated.state.balance.UAH).toBe(rented.balance.UAH);
  });

  it('не допускає продажу більше нaявної партії', () => {
    const initial = createInitialState();
    initial.batches.push({
      batchId: 'B-1', skuCode: 'SKU-21', quantityTons: 10, reservedTons: 0,
      moisturePct: 14, qualityPct: 95, harvestedAtMinute: 100,
      expiresAtMinute: 100000, storageId: 'ST-LOCAL',
    });
    const result = executeCommand(initial, {
      commandKey: 'SELL-1', commandType: 'SELL_BATCH',
      payload: { batchId: 'B-1', quantityTons: 11 }, issuedAtGameMinute: initial.gameMinute,
    });
    expect(result.code).toBe('INVALID_QUANTITY');
  });

  it('зберігає і відновлює checksum SHA-256', async () => {
    const initial = createInitialState();
    const text = await serializeSave(initial);
    expect(await deserializeSave(text)).toEqual(initial);
  });

  it('відхиляє пошкоджений checksum', async () => {
    const text = await serializeSave(createInitialState());
    const envelope = JSON.parse(text);
    envelope.checksumSha256 = '0'.repeat(64);
    await expect(deserializeSave(JSON.stringify(envelope))).rejects.toThrow('SAVE_CHECKSUM_FAILED');
  });

  it('мігрує збереження v27 до v39 без втрати основного стану', async () => {
    const state = createInitialState();
    const envelope = JSON.parse(await serializeSave(state));
    envelope.state.schemaVersion = 27;
    delete envelope.state.field.growthRemainingMinutes;
    delete envelope.state.machines;
    delete envelope.state.workers;
    delete envelope.state.payrollArrearsUah;
    delete envelope.state.seasonComplete;
    delete envelope.state.poultryHouseOwned;
    delete envelope.state.animals;
    delete envelope.state.feedStockKg;
    delete envelope.state.waterStockCubicMeters;
    delete envelope.state.eggBatches;
    delete envelope.state.processingPlantOwned;
    delete envelope.state.processedBatches;
    delete envelope.state.processedTonsToday;
    delete envelope.state.processingDay;
    envelope.checksumSha256 = '';
    const payload = JSON.stringify(envelope);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(39);
    expect(restored.catalog.startOblastId).toBe('UA-32');
    expect(restored.catalog.worldSeed).toBe(`sadyba-ua-v1:migration:${state.seed}`);
    expect(restored.catalog.parcels).toEqual({});
    expect(restored.machines).toEqual([]);
    expect(restored.workers).toEqual([]);
    expect(restored.fuelStockLiters).toBe(0);
    expect(restored.fuelMovements).toEqual([]);
    expect(restored.field.growthRemainingMinutes).toBe(0);
    expect(restored.balance.UAH).toBe(state.balance.UAH);
    expect(restored.poultryHouseOwned).toBe(false);
    expect(restored.eggBatches).toEqual([]);
    expect(restored.processingPlantOwned).toBe(false);
    expect(restored.processedBatches).toEqual([]);
  });

  it('мігрує збереження v28 до v39 із порожнім пташиним господарством', async () => {
    const state = createInitialState();
    const envelope = JSON.parse(await serializeSave(state));
    envelope.state.schemaVersion = 28;
    delete envelope.state.poultryHouseOwned;
    delete envelope.state.animals;
    delete envelope.state.feedStockKg;
    delete envelope.state.waterStockCubicMeters;
    delete envelope.state.eggBatches;
    delete envelope.state.processingPlantOwned;
    delete envelope.state.processedBatches;
    delete envelope.state.processedTonsToday;
    delete envelope.state.processingDay;
    envelope.checksumSha256 = '';
    const payload = JSON.stringify(envelope);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(39);
    expect(restored.animals).toEqual([]);
    expect(restored.feedStockKg).toBe(0);
  });

  it('мігрує збереження v29 до v39 без втрати тваринницького стану', async () => {
    const state = createInitialState();
    state.poultryHouseOwned = true;
    state.animals.push({ batchId: 'HEN-V29', animalId: 'A-07', heads: 50, healthPct: 96, ageDays: 150 });
    state.feedStockKg = 200;
    state.eggBatches.push({
      batchId: 'EGG-V29', quantityThousands: 0.04,
      harvestedAtMinute: state.gameMinute, expiresAtMinute: state.gameMinute + 20_000,
    });
    const envelope = JSON.parse(await serializeSave(state));
    envelope.state.schemaVersion = 29;
    delete envelope.state.processingPlantOwned;
    delete envelope.state.processedBatches;
    delete envelope.state.processedTonsToday;
    delete envelope.state.processingDay;
    envelope.checksumSha256 = '';
    const payload = JSON.stringify(envelope);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(39);
    expect(restored.animals).toEqual(state.animals);
    expect(restored.eggBatches).toEqual(state.eggBatches);
    expect(restored.processingPlantOwned).toBe(false);
  });

  it('мігрує v30 до v39 і зберігає активну доставку з резервом вантажу та подією', async () => {
    const original = createInitialState();
    const legacyEnvelope = JSON.parse(await serializeSave(original));
    legacyEnvelope.state.schemaVersion = 30;
    delete legacyEnvelope.state.unlockedRegions;
    delete legacyEnvelope.state.developmentStage;
    delete legacyEnvelope.state.deliveredTonsTotal;
    legacyEnvelope.checksumSha256 = '';
    const legacyPayload = JSON.stringify(legacyEnvelope);
    const legacyDigest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(legacyPayload));
    legacyEnvelope.checksumSha256 = [...new Uint8Array(legacyDigest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const migrated = await deserializeSave(JSON.stringify(legacyEnvelope));
    expect(migrated.schemaVersion).toBe(39);
    expect(migrated.unlockedRegions).toEqual(['R-01']);
    expect(migrated.developmentStage).toBe(1);
    expect(migrated.deliveredTonsTotal).toBe(0);

    let state = createInitialState();
    state.developmentStage = 2;
    state.unlockedRegions.push('R-02');
    state.machines.push({ unitId: 'M-22-01', modelId: 'M-22', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    state.workers.push(makeWorker({ workerId: 'W-S04', specialtyId: 'S-04', grade: 1, monthlySalaryUah: 0 }));
    state.batches.push({
      batchId: 'SAVE-CARGO', skuCode: 'SKU-26', quantityTons: 7, reservedTons: 0,
      moisturePct: 12, qualityPct: 90, harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + 100_000, storageId: 'ST-LOCAL',
    });
    state = purchaseFuel(state);
    state = run(state, {
      commandKey: 'SAVE-DISPATCH', commandType: 'DELIVER_BATCH',
      payload: { batchId: 'SAVE-CARGO', quantityTons: 7, routeId: 'RT-01' },
      issuedAtGameMinute: state.gameMinute,
    });
    const restored = await deserializeSave(await serializeSave(state));
    expect(restored.activeTask).toEqual(state.activeTask);
    expect(restored.batches[0]?.reservedTons).toBe(7);
    expect(validateState({ ...restored, batches: [{ ...restored.batches[0]!, reservedTons: 0 }] })).toBe(false);
  });

  it('мігрує v31 з активною задачею й відновлює її тривалість', async () => {
    let active = createInitialState();
    active.field.leased = true;
    active.field.soilAnalyzed = false;
    active = run(active, {
      commandKey: 'LEGACY-ACTIVE-SOIL',
      commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' },
      issuedAtGameMinute: active.gameMinute,
    });
    const envelope = JSON.parse(await serializeSave(active));
    envelope.state.schemaVersion = 31;
    delete envelope.state.activeTask.durationMinutes;
    delete envelope.state.scheduledEvents;
    delete envelope.state.nextScheduledEventSequence;
    delete envelope.state.timeScale;
    envelope.checksumSha256 = '';
    const payload = JSON.stringify(envelope);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(39);
    expect(restored.timeScale).toBe(1);
    expect(restored.scheduledEvents).toHaveLength(2);
    expect(restored.scheduledEvents.find((event) => event.kind === 'DAILY_WORLD_UPDATE')?.dueGameMinute).toBe(1440);
    expect(restored.scheduledEvents.find((event) => event.kind === 'TASK_COMPLETION')?.dueGameMinute)
      .toBe(active.gameMinute + active.activeTask!.remainingMinutes);
    expect(restored.activeTask?.durationMinutes).toBe(active.activeTask?.remainingMinutes);
  });

  it('мігрує v33 із legacy-подією без priority та відновлює тривалість задачі', async () => {
    let state = createInitialState();
    state.field.leased = true;
    state = run(state, {
      commandKey: 'LEGACY-V33-SOIL',
      commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' },
      issuedAtGameMinute: state.gameMinute,
    });
    const envelope = JSON.parse(await serializeSave(state));
    envelope.state.schemaVersion = 33;
    envelope.state.timeScale = 5;
    delete envelope.state.activeTask.durationMinutes;
    envelope.state.scheduledEvents = envelope.state.scheduledEvents
      .filter((event: { kind: string }) => event.kind === 'TASK_COMPLETION')
      .map((event: Record<string, unknown>) => {
        const legacyEvent = { ...event };
        delete legacyEvent.priority;
        return legacyEvent;
      });
    delete envelope.state.nextScheduledEventSequence;
    envelope.checksumSha256 = await checksumForEnvelope(envelope);

    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(39);
    expect(restored.timeScale).toBe(5);
    expect(restored.scheduledEvents).toHaveLength(2);
    expect(restored.scheduledEvents.find((event) => event.kind === 'DAILY_WORLD_UPDATE')?.dueGameMinute).toBe(1440);
    expect(restored.scheduledEvents.find((event) => event.kind === 'TASK_COMPLETION')?.dueGameMinute)
      .toBe(state.gameMinute + state.activeTask!.remainingMinutes);
    expect(restored.activeTask?.durationMinutes).toBe(state.activeTask?.remainingMinutes);
  });

  it('мігрує v35 до порожнього паливного складу без втрати активної задачі', async () => {
    let state = createInitialState();
    state.field.leased = true;
    state = run(state, {
      commandKey: 'LEGACY-V35-SOIL',
      commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' },
      issuedAtGameMinute: state.gameMinute,
    });
    const envelope = JSON.parse(await serializeSave(state));
    envelope.state.schemaVersion = 35;
    delete envelope.state.fuelStockLiters;
    delete envelope.state.fuelMovements;
    envelope.checksumSha256 = await checksumForEnvelope(envelope);

    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(39);
    expect(restored.fuelStockLiters).toBe(0);
    expect(restored.fuelMovements).toEqual([]);
    expect(restored.activeTask).toEqual(state.activeTask);
  });

  it('мігрує v30 до v39 із початковими регіоном і стадією розвитку', async () => {
    const state = createInitialState();
    const envelope = JSON.parse(await serializeSave(state));
    envelope.state.schemaVersion = 30;
    delete envelope.state.unlockedRegions;
    delete envelope.state.developmentStage;
    delete envelope.state.deliveredTonsTotal;
    envelope.checksumSha256 = '';
    const payload = JSON.stringify(envelope);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(39);
    expect(restored.unlockedRegions).toEqual(['R-01']);
    expect(restored.developmentStage).toBe(1);
    expect(restored.deliveredTonsTotal).toBe(0);
  });

  it('відкриває курник, споживає денний корм і воду та дає змогу продати яйця', () => {
    let state = createInitialState();
    state = run(state, {
      commandKey: 'HEN-HOUSE', commandType: 'BUILD_POULTRY_HOUSE',
      payload: { infrastructureId: 'INF-11' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(executeCommand(state, {
      commandKey: 'TOO-MANY-HENS', commandType: 'BUY_LAYERS',
      payload: { heads: 3001 }, issuedAtGameMinute: state.gameMinute,
    }).code).toBe('INVALID_ANIMAL_COUNT');
    state = run(state, {
      commandKey: 'HENS', commandType: 'BUY_LAYERS',
      payload: { heads: 50 }, issuedAtGameMinute: state.gameMinute,
    });
    state = run(state, {
      commandKey: 'FEED', commandType: 'BUY_ANIMAL_RESOURCE',
      payload: { skuCode: 'SKU-60', quantity: 1000 }, issuedAtGameMinute: state.gameMinute,
    });
    state = run(state, {
      commandKey: 'WATER', commandType: 'BUY_ANIMAL_RESOURCE',
      payload: { skuCode: 'SKU-59', quantity: 10 }, issuedAtGameMinute: state.gameMinute,
    });
    state = advance(state, 24 * 60);
    expect(state.feedStockKg).toBe(994);
    expect(state.waterStockCubicMeters).toBe(9.9875);
    expect(state.eggBatches[0]?.quantityThousands).toBe(0.0425);

    const eggPrice = marketPrice(state, 'SKU-64');
    state = run(state, {
      commandKey: 'EGG-SALE', commandType: 'SELL_EGGS',
      payload: { batchId: state.eggBatches[0]!.batchId, quantityThousands: 0.0425 },
      issuedAtGameMinute: state.gameMinute,
    });
    expect(state.eggBatches).toEqual([]);
    expect(state.ledger.at(-1)?.amount).toBe(Number((0.0425 * eggPrice).toFixed(2)));
    expect(state.ledger.reduce((sum, entry) => sum + (entry.kind === 'INCOME' ? entry.amount : -entry.amount), 0))
      .toBeCloseTo(state.balance.UAH - assumptions.startBalanceUah);
  });

  it('знижує здоров’я за нестачі корму, але не створює від’ємних запасів', () => {
    let state = createInitialState();
    state.poultryHouseOwned = true;
    state.animals.push({ batchId: 'HERD-1', animalId: 'A-07', heads: 50, healthPct: 100, ageDays: 140 });
    state = advance(state, 24 * 60);
    expect(state.animals[0]?.healthPct).toBe(98);
    expect(state.feedStockKg).toBe(0);
    expect(state.waterStockCubicMeters).toBe(0);
    expect(state.eggBatches).toEqual([]);
  });

  it('вимагає пташник для придбання поголів’я, обмежує корм і відновлює здоров’я', () => {
    let state = createInitialState();
    expect(executeCommand(state, {
      commandKey: 'HENS-WITHOUT-HOUSE', commandType: 'BUY_LAYERS',
      payload: { heads: 1 }, issuedAtGameMinute: state.gameMinute,
    }).code).toBe('POULTRY_HOUSE_REQUIRED');
    state.poultryHouseOwned = true;
    state.animals.push({ batchId: 'HERD-1', animalId: 'A-07', heads: 50, healthPct: 98, ageDays: 140 });
    expect(executeCommand(state, {
      commandKey: 'TOO-MUCH-FEED', commandType: 'BUY_ANIMAL_RESOURCE',
      payload: { skuCode: 'SKU-60', quantity: assumptions.feedStoreCapacityKg + 1 },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('STORAGE_CAPACITY_EXCEEDED');
    state.feedStockKg = 100;
    state.waterStockCubicMeters = 1;
    state = advance(state, 24 * 60);
    expect(state.animals[0]?.healthPct).toBe(98.5);
  });

  it('списує яйця рівно в момент завершення терміну придатності', () => {
    const state = createInitialState();
    state.eggBatches.push({
      batchId: 'EGG-EXPIRY', quantityThousands: 1,
      harvestedAtMinute: state.gameMinute, expiresAtMinute: state.gameMinute + 15,
    });
    const next = advance(state, 15);
    expect(next.eggBatches).toEqual([]);
    expect(next.eventLog.at(-1)).toContain('Зіпсувалися яйця');
  });

  it('переробляє сою в олію та шрот у межах денної потужності й продає вихід', async () => {
    let state = createInitialState();
    state.batches.push({
      batchId: 'SOY-RAW', skuCode: 'SKU-26', quantityTons: 8, reservedTons: 0,
      moisturePct: 12, qualityPct: 95, harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + 100_000, storageId: 'ST-LOCAL',
    });
    state = run(state, {
      commandKey: 'MILL', commandType: 'BUILD_PROCESSING_PLANT',
      payload: { recipeId: 'PR-01' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(executeCommand(state, {
      commandKey: 'NO-OPERATOR', commandType: 'PROCESS_SOYBEANS',
      payload: { batchId: 'SOY-RAW', quantityTons: 1 }, issuedAtGameMinute: state.gameMinute,
    }).code).toBe('PROCESSING_OPERATOR_REQUIRED');
    state.workers.push(makeWorker({ workerId: 'OPERATOR-S29', specialtyId: 'S-29', grade: 3, monthlySalaryUah: 30_500 }));
    state.field.previousCropId = 'C-08';
    state = run(state, {
      commandKey: 'PROCESS-SOY', commandType: 'PROCESS_SOYBEANS',
      payload: { batchId: 'SOY-RAW', quantityTons: 5 }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.batches[0]?.quantityTons).toBe(3);
    expect(state.processedTonsToday).toBe(5);
    expect(state.processedBatches.map((batch) => [batch.skuCode, batch.quantityTons])).toEqual([
      ['SKU-74', 0.9], ['SKU-75', 3.85],
    ]);
    expect(executeCommand(state, {
      commandKey: 'OVER-CAPACITY', commandType: 'PROCESS_SOYBEANS',
      payload: { batchId: 'SOY-RAW', quantityTons: 1 }, issuedAtGameMinute: state.gameMinute,
    }).code).toBe('DAILY_PROCESSING_CAPACITY_EXCEEDED');

    state = run(state, {
      commandKey: 'SELL-OIL', commandType: 'SELL_PROCESSED_PRODUCT',
      payload: { batchId: state.processedBatches[0]!.batchId, quantityTons: 0.9 },
      issuedAtGameMinute: state.gameMinute,
    });
    state = run(state, {
      commandKey: 'SELL-MEAL', commandType: 'SELL_PROCESSED_PRODUCT',
      payload: { batchId: state.processedBatches[0]!.batchId, quantityTons: 3.85 },
      issuedAtGameMinute: state.gameMinute,
    });
    expect(state.processedBatches).toEqual([]);
    expect(state.ledger.at(-2)?.amount).toBe(53_010);
    expect(state.ledger.at(-1)?.amount).toBe(80_850);
    expect(await deserializeSave(await serializeSave(state))).toEqual(state);

    state = advance(state, 24 * 60);
    expect(state.processingDay).not.toBe(state.calendarDate);
    state = run(state, {
      commandKey: 'PROCESS-NEXT-DAY', commandType: 'PROCESS_SOYBEANS',
      payload: { batchId: 'SOY-RAW', quantityTons: 1 }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.processedTonsToday).toBe(1);
    expect(state.processingDay).toBe(state.calendarDate);
    state = run(state, {
      commandKey: 'PROCESS-LAST-SOY', commandType: 'PROCESS_SOYBEANS',
      payload: { batchId: 'SOY-RAW', quantityTons: 2 }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.batches[0]?.quantityTons).toBe(0);
  });

  it('вирощує й продає ячмінь та сіє знову без сезонного скидання', () => {
    let state = createInitialState(42);
    state = run(state, {
      commandKey: 'RENT', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute,
    });
    state = run(state, {
      commandKey: 'SOIL', commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute,
    });
    state = advance(state, 12 * 60);
    while (state.calendarDate < '2026-03-05') state = advance(state, 24 * 60);
    while (state.weather === 'RAIN') state = advance(state, 24 * 60);

    state = run(state, {
      commandKey: 'SOW', commandType: 'SOW_CROP',
      payload: { fieldId: 'FIELD-01', cropId: 'C-03' }, issuedAtGameMinute: state.gameMinute,
    });
    state = advance(state, 24 * 60);
    while (state.field.stage !== 'READY' || state.calendarDate < '2026-07-15' || state.weather === 'RAIN') {
      state = advance(state, 24 * 60);
      if (state.calendarDate > '2026-08-20') throw new Error('HARVEST_WINDOW_MISSED');
    }

    state = run(state, {
      commandKey: 'HARVEST', commandType: 'HARVEST_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute,
    });
    state = advance(state, 48 * 60);
    expect(state.batches).toHaveLength(1);
    const batch = state.batches[0];
    if (!batch) throw new Error('HARVEST_BATCH_MISSING');
    state = run(state, {
      commandKey: 'SELL', commandType: 'SELL_BATCH',
      payload: { batchId: batch.batchId, quantityTons: batch.quantityTons },
      issuedAtGameMinute: state.gameMinute,
    });

    expect(state.balance.UAH).toBeGreaterThan(0);
    expect(state.field.leased).toBe(true);
    expect(state.field.soilAnalyzed).toBe(true);
    expect(state.batches[0]?.quantityTons).toBe(0);
    expect(state.batches.every((item) => item.quantityTons >= 0)).toBe(true);
    const ledgerNet = state.ledger.reduce<number>((sum, item) => sum + (item.kind === 'INCOME' ? item.amount : -item.amount), assumptions.startBalanceUah);
    expect(state.balance.UAH).toBe(ledgerNet);
    while (state.calendarDate < '2027-03-05' || state.weather === 'RAIN') state = advance(state, 24 * 60);
    state = run(state, {
      commandKey: 'SOW-AGAIN', commandType: 'SOW_CROP',
      payload: { fieldId: 'FIELD-01', cropId: 'C-03' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.field.leased).toBe(true);
    expect(state.field.soilAnalyzed).toBe(true);
    expect(state.activeTask?.kind).toBe('SOWING');
  });

  it('дозволяє техніку та персонал від початку і нараховує зарплату без мінусового балансу', () => {
    let state = createInitialState(42);
    state.unlockedUiTabs.push('UI-04', 'UI-10');
    state = run(state, {
      commandKey: 'BUY-MINI', commandType: 'BUY_MACHINE',
      payload: { machineId: 'M-01' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.machines[0]?.conditionPct).toBe(100);

    state = run(state, {
      commandKey: 'HIRE-TRACTOR', commandType: 'HIRE_WORKER',
      payload: { specialtyId: 'S-01', grade: 3 }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.workers[0]?.monthlySalaryUah).toBe(24_000);
    while (state.calendarDate < '2026-04-01') state = advance(state, 24 * 60);
    expect(state.balance.UAH).toBe(1_006_000);
    expect(state.ledger.at(-1)?.description).toBe('Місячний фонд оплати праці');

    state.balance.UAH = 1_000;
    while (state.calendarDate < '2026-05-01') state = advance(state, 24 * 60);
    expect(state.balance.UAH).toBe(0);
    expect(state.payrollArrearsUah).toBe(23_000);
    state = advance(state, 24 * 60);
    expect(state.payrollArrearsUah).toBe(23_000);
    state.batches.push({
      batchId: 'ARREARS-BATCH', skuCode: 'SKU-21', quantityTons: 4, reservedTons: 0,
      moisturePct: 14, qualityPct: 100, harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + 100_000, storageId: 'ST-LOCAL',
    });
    const barleyPrice = marketPrice(state, 'C-03');
    state = run(state, {
      commandKey: 'ARREARS-SALE', commandType: 'SELL_BATCH',
      payload: { batchId: 'ARREARS-BATCH', quantityTons: 4 },
      issuedAtGameMinute: state.gameMinute,
    });
    expect(state.payrollArrearsUah).toBe(0);
    expect(state.balance.UAH).toBe(Number((4 * barleyPrice).toFixed(2)) - 23_000);
  });

  it('використовує власний комбайн лише з оператором, списує пальне та нараховує мотогодини', () => {
    let state = createInitialState(42);
    state.machines.push({ unitId: 'M-06-01', modelId: 'M-06', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    state.workers.push(makeWorker({ workerId: 'W-S02', specialtyId: 'S-02', grade: 3, monthlySalaryUah: 34_000 }));
    state.calendarDate = '2026-07-15';
    state.weather = 'CLEAR';
    state.field.cropId = 'C-03';
    state.field.stage = 'READY';

    expect(executeCommand(state, {
      commandKey: 'OWN-HARVEST-NO-FUEL', commandType: 'HARVEST_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute,
    }).code).toBe('INSUFFICIENT_FUEL_STOCK');
    state = purchaseFuel(state, 200);
    state = run(state, {
      commandKey: 'OWN-HARVEST', commandType: 'HARVEST_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.activeTask?.kind).toBe('HARVEST');
    if (state.activeTask?.kind !== 'HARVEST') throw new Error('HARVEST_TASK_MISSING');
    expect(state.activeTask.machineUnitId).toBe('M-06-01');
    expect(state.fuelMovements.at(-1)?.direction).toBe('OUT');
    expect(state.fuelMovements.at(-1)?.liters).toBe(114.706);
    expect(state.fuelStockLiters).toBe(85.294);
    state = advance(state, 6 * 60);
    expect(state.machines[0]?.engineHours).toBeGreaterThan(5.8);
    expect(state.machines[0]?.hoursSinceTo250).toBeGreaterThan(5.8);
    expect(state.machines[0]?.conditionPct).toBeLessThan(100);
    expect(state.batches).toHaveLength(1);
  });

  it('підвищує рівень за коштами та порогом доставки', () => {
    let state = createInitialState();
    const poorState = structuredClone(state);
    poorState.balance.UAH = 0;
    expect(executeCommand(poorState, {
      commandKey: 'STAGE-2-POOR', commandType: 'UPGRADE_DEVELOPMENT_STAGE',
      payload: { stage: 2 }, issuedAtGameMinute: poorState.gameMinute,
    }).code).toBe('INSUFFICIENT_FUNDS');
    state = run(state, {
      commandKey: 'STAGE-2', commandType: 'UPGRADE_DEVELOPMENT_STAGE',
      payload: { stage: 2 }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.developmentStage).toBe(2);
    expect(state.unlockedRegions).toContain('R-02');
    state.deliveredTonsTotal = 19.999;
    expect(executeCommand(state, {
      commandKey: 'STAGE-3-TOO-EARLY', commandType: 'UPGRADE_DEVELOPMENT_STAGE',
      payload: { stage: 3 }, issuedAtGameMinute: state.gameMinute,
    }).code).toBe('DELIVERY_MILESTONE_REQUIRED');
    state.deliveredTonsTotal = 20;
    state = run(state, {
      commandKey: 'STAGE-3', commandType: 'UPGRADE_DEVELOPMENT_STAGE',
      payload: { stage: 3 }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.developmentStage).toBe(3);
    expect(state.ledger.slice(-2).map((entry) => entry.amount)).toEqual([500_000, 800_000]);
  });

  it('резервує вантаж, списує пальне й завершує рейс із виручкою та мотогодинами', () => {
    let state = createInitialState();
    state.developmentStage = 2;
    state.unlockedRegions.push('R-02');
    state.machines.push({ unitId: 'M-22-01', modelId: 'M-22', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    state.workers.push(makeWorker({ workerId: 'W-S04', specialtyId: 'S-04', grade: 1, monthlySalaryUah: 0 }));
    state.field.previousCropId = 'C-03';
    state.batches.push({
      batchId: 'FREIGHT-1', skuCode: 'SKU-21', quantityTons: 10, reservedTons: 0,
      moisturePct: 14, qualityPct: 95, harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + 100_000, storageId: 'ST-LOCAL',
    });
    state = purchaseFuel(state);
    const balanceBefore = state.balance.UAH;

    state = run(state, {
      commandKey: 'FREIGHT-DISPATCH', commandType: 'DELIVER_BATCH',
      payload: { batchId: 'FREIGHT-1', quantityTons: 6, routeId: 'RT-01' },
      issuedAtGameMinute: state.gameMinute,
    });
    expect(state.batches[0]?.reservedTons).toBe(6);
    expect(state.activeTask?.kind).toBe('DELIVERY');
    expect(state.fuelMovements.at(-1)?.direction).toBe('OUT');
    expect(state.fuelMovements.at(-1)?.liters).toBe(57.6);
    expect(state.fuelStockLiters).toBe(42.4);

    state = run(state, {
      commandKey: 'SELL-UNRESERVED', commandType: 'SELL_BATCH',
      payload: { batchId: 'FREIGHT-1', quantityTons: 4 },
      issuedAtGameMinute: state.gameMinute,
    });
    state = advance(state, 6 * 60);
    expect(state.activeTask).toBeNull();
    expect(state.batches[0]?.quantityTons).toBe(0);
    expect(state.batches[0]?.reservedTons).toBe(0);
    expect(state.deliveredTonsTotal).toBe(6);
    expect(state.machines[0]?.engineHours).toBeCloseTo(4.8);
    expect(state.ledger.some((entry) => entry.kind === 'INCOME' && entry.key.startsWith('SALE-DELIVERY-'))).toBe(true);
    expect(state.balance.UAH).toBeGreaterThan(balanceBefore);
  });

  it('не дозволяє відправити рейс без розблокованого маршруту, вантажівки чи водія', () => {
    const state = createInitialState();
    expect(executeCommand(state, {
      commandKey: 'LOCKED-ROUTE', commandType: 'DELIVER_BATCH',
      payload: { batchId: 'MISSING', quantityTons: 1, routeId: 'RT-01' },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('ROUTE_LOCKED');
    state.developmentStage = 2;
    state.unlockedRegions.push('R-02');
    expect(executeCommand(state, {
      commandKey: 'NO-TRUCK', commandType: 'DELIVER_BATCH',
      payload: { batchId: 'MISSING', quantityTons: 1, routeId: 'RT-01' },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('FREIGHT_TRUCK_REQUIRED');
    state.machines.push({ unitId: 'M-22-01', modelId: 'M-22', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    expect(executeCommand(state, {
      commandKey: 'NO-DRIVER', commandType: 'DELIVER_BATCH',
      payload: { batchId: 'MISSING', quantityTons: 1, routeId: 'RT-01' },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('DRIVER_REQUIRED');
    state.workers.push(makeWorker({ workerId: 'W-S04', specialtyId: 'S-04', grade: 1, monthlySalaryUah: 0 }));
    state.batches.push({
      batchId: 'CAPACITY-CARGO', skuCode: 'SKU-21', quantityTons: 25, reservedTons: 0,
      moisturePct: 14, qualityPct: 95, harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + 100_000, storageId: 'ST-LOCAL',
    });
    expect(executeCommand(state, {
      commandKey: 'OVER-TRUCK-CAPACITY', commandType: 'DELIVER_BATCH',
      payload: { batchId: 'CAPACITY-CARGO', quantityTons: 21, routeId: 'RT-01' },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('TRUCK_PAYLOAD_EXCEEDED');
    expect(executeCommand(state, {
      commandKey: 'NO-FUEL', commandType: 'DELIVER_BATCH',
      payload: { batchId: 'CAPACITY-CARGO', quantityTons: 20, routeId: 'RT-01' },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('INSUFFICIENT_FUEL_STOCK');
    state.balance.UAH = 1_000;
    expect(executeCommand(state, {
      commandKey: 'FUEL-UNAFFORDABLE', commandType: 'BUY_FUEL',
      payload: { liters: 100 },
      issuedAtGameMinute: state.gameMinute,
    }).code).toBe('INSUFFICIENT_FUNDS');
  });

  it('обслуговує техніку лише коли ТО-250 належить і ремонтує знос окремою командою', () => {
    let state = createInitialState();
    state = run(state, {
      commandKey: 'BUY-TRACTOR', commandType: 'BUY_MACHINE',
      payload: { machineId: 'M-01' }, issuedAtGameMinute: state.gameMinute,
    });
    let machine = state.machines[0];
    if (!machine) throw new Error('MACHINE_MISSING');
    expect(executeCommand(state, {
      commandKey: 'EARLY-TO', commandType: 'SERVICE_MACHINE',
      payload: { unitId: machine.unitId, serviceType: 'TO250' }, issuedAtGameMinute: state.gameMinute,
    }).code).toBe('TO250_NOT_DUE');
    machine.conditionPct = 60;
    state = run(state, {
      commandKey: 'REPAIR', commandType: 'SERVICE_MACHINE',
      payload: { unitId: machine.unitId, serviceType: 'REPAIR' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.machines[0]?.conditionPct).toBe(90);
    machine = state.machines[0];
    if (!machine) throw new Error('MACHINE_MISSING_AFTER_REPAIR');
    machine.hoursSinceTo250 = 250;
    state = run(state, {
      commandKey: 'TO-250', commandType: 'SERVICE_MACHINE',
      payload: { unitId: machine.unitId, serviceType: 'TO250' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.machines[0]?.hoursSinceTo250).toBe(0);
    expect(state.ledger.slice(-2).map((entry) => entry.amount)).toEqual([14_000, 9_500]);
  });

  it('засіває зібране поле знову без продовження оренди', () => {
    const state = createInitialState();
    state.field.leased = true;
    state.field.soilAnalyzed = true;
    state.field.previousCropId = 'C-03';
    state.calendarDate = '2027-03-15';
    state.weather = 'CLEAR';
    const next = run(state, {
      commandKey: 'SOW-AGAIN', commandType: 'SOW_CROP',
      payload: { fieldId: 'FIELD-01', cropId: 'C-03' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(next.field.leased).toBe(true);
    expect(next.field.soilAnalyzed).toBe(true);
    expect(next.activeTask?.kind).toBe('SOWING');
  });
});
