import { describe, expect, it } from 'vitest';
import { calculateOfflineMinutes, executeCommand } from './engine';
import { createInitialState } from './initialState';
import { deserializeSave, serializeSave } from './save';
import { cropCatalog } from '../data/catalog';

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
    expect(state.batches[0]?.quantityTons).toBe(0);
    expect(state.batches.every((item) => item.quantityTons >= 0)).toBe(true);
    const ledgerNet = state.ledger.reduce((sum, item) => sum + (item.kind === 'INCOME' ? item.amount : -item.amount), 1_450_000);
    expect(state.balance.UAH).toBe(ledgerNet);
  });
});
