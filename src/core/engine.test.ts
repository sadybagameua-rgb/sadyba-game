import { describe, expect, it } from 'vitest';
import { calculateOfflineMinutes, executeCommand } from './engine';
import { createInitialState } from './initialState';
import { deserializeSave, serializeSave } from './save';
import { cropCatalog, machineIds, machineryCatalog, resourceCatalog, specialtyIds, staffCatalog } from '../data/catalog';

function run(state: ReturnType<typeof createInitialState>, command: Parameters<typeof executeCommand>[1]) {
  const result = executeCommand(state, command);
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

describe('ядро SADYBA', () => {
  it('створює однаковий початковий світ для однакового seed і валідовує каталог', () => {
    expect(createInitialState(42)).toEqual(createInitialState(42));
    expect(cropCatalog.map((crop) => crop.id)).toEqual(['C-03', 'C-08']);
    expect(machineryCatalog.map((machine) => machine.id)).toEqual(machineIds);
    expect(staffCatalog.map((worker) => worker.id)).toEqual(specialtyIds);
    expect(resourceCatalog[0]?.priceUahPerLiter).toBe(56);
  });

  it('обмежує офлайн-дорахунок, округлює до 15 хвилин і поважає паузу', () => {
    const state = createInitialState();
    state.lastRealTimestamp = 1_000;
    expect(calculateOfflineMinutes(state, 13_500)).toBe(15);
    expect(calculateOfflineMinutes(state, 13_600)).toBe(15);
    state.isPaused = true;
    expect(calculateOfflineMinutes(state, 100_000)).toBe(0);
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

  it('мігрує збереження v27 до v28 без втрати основного стану', async () => {
    const state = createInitialState();
    const envelope = JSON.parse(await serializeSave(state));
    envelope.state.schemaVersion = 27;
    delete envelope.state.field.growthRemainingMinutes;
    delete envelope.state.machines;
    delete envelope.state.workers;
    delete envelope.state.payrollArrearsUah;
    delete envelope.state.seasonComplete;
    envelope.checksumSha256 = '';
    const payload = JSON.stringify(envelope);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(28);
    expect(restored.machines).toEqual([]);
    expect(restored.workers).toEqual([]);
    expect(restored.field.growthRemainingMinutes).toBe(0);
    expect(restored.balance.UAH).toBe(state.balance.UAH);
  });

  it('проходить повний сезон ячменю без боргу чи від’ємних запасів', () => {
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
    expect(state.seasonComplete).toBe(true);
    expect(state.batches[0]?.quantityTons).toBe(0);
    expect(state.batches.every((item) => item.quantityTons >= 0)).toBe(true);
    const ledgerNet = state.ledger.reduce((sum, item) => sum + (item.kind === 'INCOME' ? item.amount : -item.amount), 1_450_000);
    expect(state.balance.UAH).toBe(ledgerNet);
  });

  it('відкриває техніку та персонал після першого сезону й нараховує зарплату без мінусового балансу', () => {
    let state = createInitialState(42);
    state.seasonComplete = true;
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
    state = run(state, {
      commandKey: 'ARREARS-SALE', commandType: 'SELL_BATCH',
      payload: { batchId: 'ARREARS-BATCH', quantityTons: 4 },
      issuedAtGameMinute: state.gameMinute,
    });
    expect(state.payrollArrearsUah).toBe(0);
    expect(state.balance.UAH).toBe(5_400);
  });

  it('використовує власний комбайн лише з оператором, списує пальне та нараховує мотогодини', () => {
    let state = createInitialState(42);
    state.machines.push({ unitId: 'M-06-01', modelId: 'M-06', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
    state.workers.push({ workerId: 'W-S02', specialtyId: 'S-02', grade: 3, monthlySalaryUah: 34_000 });
    state.calendarDate = '2026-07-15';
    state.weather = 'CLEAR';
    state.field.cropId = 'C-03';
    state.field.stage = 'READY';

    state = run(state, {
      commandKey: 'OWN-HARVEST', commandType: 'HARVEST_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute,
    });
    expect(state.activeTask?.machineUnitId).toBe('M-06-01');
    expect(state.ledger.at(-1)?.description).toBe('Власне комбайнування: дизельне паливо');
    state = advance(state, 6 * 60);
    expect(state.machines[0]?.engineHours).toBeGreaterThan(5.8);
    expect(state.machines[0]?.hoursSinceTo250).toBeGreaterThan(5.8);
    expect(state.machines[0]?.conditionPct).toBeLessThan(100);
    expect(state.batches).toHaveLength(1);
  });

  it('обслуговує техніку лише коли ТО-250 належить і ремонтує знос окремою командою', () => {
    let state = createInitialState();
    state.seasonComplete = true;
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

  it('продовжує оренду на новий сезон лише у весняне вікно', () => {
    const state = createInitialState();
    state.seasonComplete = true;
    state.seasonYear = 2026;
    state.calendarDate = '2027-03-01';
    const next = run(state, {
      commandKey: 'NEXT-SEASON', commandType: 'START_NEXT_SEASON',
      payload: { year: 2027 }, issuedAtGameMinute: state.gameMinute,
    });
    expect(next.seasonComplete).toBe(false);
    expect(next.seasonYear).toBe(2027);
    expect(next.field.leased).toBe(true);
    expect(next.field.soilAnalyzed).toBe(false);
  });
});
