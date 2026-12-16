import { describe, expect, it } from 'vitest';
import { createInitialState } from './initialState';
import {
  deserializeSave, deserializeSaveV40, deserializeSaveV41, readStoredSave, serializeSave, serializeSaveV40, serializeSaveV41,
  validateState, validateStateV40, writeSaveAtomically,
} from './save';
import { createInitialStateV40 } from './initialStateV40';
import { migrateToV41, projectV41ToV40 } from './saveV41Migration';
import { executeV41TimeCommand } from './engineV41';
import { executeWorkerHireV41 } from './workerRisks';
import { selectFieldCatalog } from './data/fieldCatalog/selectFieldCatalog';
import { makeWorker } from '../testUtils/workerFixture';
import { executeCommand } from './engine';
import { marketPrice } from './market';

async function checksum(envelope: { state: unknown; checksumSha256: string }): Promise<string> {
  const payload = JSON.stringify({ ...envelope, checksumSha256: '' });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('каталог у збереженні', () => {
  it('читає стару паузу після перевірки контрольної суми й продовжує час', async () => {
    const initial = createInitialStateV40();
    const saves = [await serializeSave(createInitialState()), await serializeSaveV40(initial),
      await serializeSaveV41(migrateToV41(initial))];
    for (const save of saves) {
      for (const paused of [true, false]) {
        const envelope = JSON.parse(save) as { state: Record<string, unknown>; checksumSha256: string };
        envelope.state.isPaused = paused;
        envelope.state.timeScale = 24;
        envelope.checksumSha256 = await checksum(envelope);
        const restored = await deserializeSaveV41(JSON.stringify(envelope));
        expect(restored).not.toHaveProperty('isPaused');
        expect(restored).not.toHaveProperty('timeScale');
        const advanced = executeV41TimeCommand(restored, { commandKey: 'after-legacy-pause', commandType: 'ADVANCE_TIME',
          payload: { minutes: 15 }, issuedAtGameMinute: restored.gameMinute });
        expect(advanced.ok).toBe(true);
        expect(advanced.state.gameMinute).toBe(restored.gameMinute + 15);
        envelope.state.isPaused = !paused;
        await expect(deserializeSaveV41(JSON.stringify(envelope))).rejects.toThrow('SAVE_CHECKSUM_FAILED');
      }
    }
  });

  it('повідомляє шлях до некоректного поля під час серіалізації v41', async () => {
    const state = migrateToV41(createInitialStateV40());
    state.riskEvents.push({ eventId: 'invalid', kind: 'HAIL', targetId: 'FIELD-01',
      createdAtMinute: 0, deadlineMinute: 1440, severityPct: 10,
      options: [{ id: 'leave', label: 'Залишити', costUah: 0 }],
      defaultOptionId: 'leave', resolvedOptionId: null, resolvedAtMinute: null });
    await expect(serializeSaveV41(state)).rejects.toThrow('SAVE_VALIDATION_FAILED:riskEvents.0.options');
  });

  it('вказує порушений інваріант каси під час серіалізації v41', async () => {
    const state = migrateToV41(createInitialStateV40());
    state.balance.UAH += 1;
    await expect(serializeSaveV41(state)).rejects.toThrow('SAVE_VALIDATION_FAILED:balance:LEDGER_MISMATCH');
  });

  it('зберігає найняту заміну хворого працівника, не послаблюючи перевірку старих версій', async () => {
    const state = migrateToV41(createInitialStateV40());
    state.workers.push({ ...makeWorker({ workerId: 'sick', specialtyId: 'S-01' }), sickUntilMinute: 1440 });
    const hired = executeWorkerHireV41(state, { commandKey: 'hire-replacement', commandType: 'HIRE_WORKER',
      payload: { specialtyId: 'S-01', grade: 1 }, issuedAtGameMinute: 0 });
    expect(hired.ok).toBe(true);
    expect(hired.state.workers).toHaveLength(2);
    expect(await deserializeSaveV41(await serializeSaveV41(hired.state))).toEqual(hired.state);
    expect(validateStateV40(projectV41ToV40(hired.state))).toBe(false);
    hired.state.workers[1]!.workerId = hired.state.workers[0]!.workerId;
    await expect(serializeSaveV41(hired.state)).rejects.toThrow('SAVE_VALIDATION_FAILED:workers:INVARIANTS');
  });

  it('зберігає старий стартовий баланс і відхиляє непояснену зміну каси', async () => {
    const state = createInitialState(42);
    state.balance.UAH = 1_450_000;
    expect((await deserializeSave(await serializeSave(state))).balance.UAH).toBe(1_450_000);
    state.balance.UAH += 1;
    expect(validateState(state)).toBe(false);
  });

  it('перевіряє v39 без конверта та не ігнорує неправильну контрольну суму', async () => {
    const state = createInitialState(42);
    expect(await deserializeSaveV40(JSON.stringify(state))).toMatchObject({
      schemaVersion: 40, balance: state.balance,
      fields: [{ fieldId: 'FIELD-01', stage: 'FALLOW' }],
    });
    await expect(deserializeSaveV40(JSON.stringify({ ...state, balance: { ...state.balance, UAH: -1 } })))
      .rejects.toThrow('SAVE_VALIDATION_FAILED');
    await expect(deserializeSaveV40(JSON.stringify({ state, checksumSha256: 'invalid' })))
      .rejects.toThrow('SAVE_CHECKSUM_FAILED');
    await expect(deserializeSaveV40(JSON.stringify({ ...state, checksumSha256: 'invalid' })))
      .rejects.toThrow('SAVE_VALIDATION_FAILED');
  });

  it.each([38, 39])('відкриває v%i без втрати полів, грошей і запасів', async (version) => {
    const state = createInitialState(42);
    state.field = {
      ...state.field, leased: true, soilAnalyzed: true, cropId: 'C-08',
      stage: 'GROWING', progressPct: 37, growthRemainingMinutes: 12_345,
    };
    const parcel = selectFieldCatalog(state)[0]!;
    state.catalog.parcels[parcel.id] = { mode: 'owned', since: 0 };
    state.balance.UAH -= 12_500;
    state.ledger.push({
      key: 'legacy-expense', minute: 0, kind: 'EXPENSE', currency: 'UAH',
      amount: 12_500, description: 'Витрата до оновлення',
    });
    state.processedCommandKeys.push('legacy-expense');
    state.batches.push({
      batchId: 'legacy-batch', skuCode: 'SKU-26', quantityTons: 17.5, reservedTons: 2,
      moisturePct: 12, qualityPct: 96, harvestedAtMinute: 0, expiresAtMinute: 90_000,
      storageId: 'ST-LOCAL',
    });
    state.fuelStockLiters = 12.5;
    state.fuelMovements.push({
      movementId: 'legacy-fuel', minute: 0, direction: 'IN', liters: 12.5, reason: 'Початковий запас',
    });
    state.processedCommandKeys.push('legacy-fuel');
    state.feedStockKg = 72.5;

    const envelope = JSON.parse(await serializeSave(state)) as {
      state: Record<string, unknown> & { market?: unknown }; checksumSha256: string;
    };
    envelope.state.schemaVersion = version;
    if (version === 38) delete envelope.state.market;
    envelope.checksumSha256 = await checksum(envelope);

    const migrated = await deserializeSaveV40(JSON.stringify(envelope));

    expect(migrated.schemaVersion).toBe(40);
    expect(migrated.balance).toEqual(state.balance);
    expect(migrated.fields).toHaveLength(2);
    expect(migrated.fields[0]).toMatchObject({
      fieldId: 'FIELD-01', tenure: 'LEASED', cropId: 'C-08', stage: 'GROWING',
      progressPct: 37, growthRemainingMinutes: 12_345,
    });
    expect(migrated.fields.find((field) => field.fieldId === parcel.id)?.tenure).toBe('OWNED');
    expect(migrated.batches).toEqual([{ ...state.batches[0]!, cycleRef: null }]);
    expect(migrated).toMatchObject({ fuelStockLiters: 12.5, feedStockKg: 72.5 });
  });

  it('доповнює погоду та воду в проміжному збереженні v39', async () => {
    const state = createInitialState(42);
    const envelope = JSON.parse(await serializeSave(state)) as {
      state: Record<string, unknown> & { field: Record<string, unknown> }; checksumSha256: string;
    };
    delete envelope.state.weatherDay;
    delete envelope.state.field.waterMm;
    envelope.checksumSha256 = await checksum(envelope);
    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.weatherDay).toEqual(state.weatherDay);
    expect(restored.field.waterMm).toBe(48);
  });
  it.each([38, 39])('відкриває v%i без полів настрою і зберігає дані працівника', async (version) => {
    const initial = createInitialState(42);
    initial.workers = [makeWorker({ workerId: 'w1', specialtyId: 'S-01', monthlySalaryUah: 24000, workedHours: 100 })];
    const envelope = JSON.parse(await serializeSave(initial)) as {
      state: Record<string, unknown> & { workers: Record<string, unknown>[] }; checksumSha256: string;
    };
    envelope.state.schemaVersion = version;
    if (version === 38) delete envelope.state.market;
    for (const key of ['moodPct', 'overloadDays', 'underpaidDays', 'raise', 'notice', 'nextRaiseMinute']) delete envelope.state.workers[0]![key];
    envelope.checksumSha256 = await checksum(envelope);
    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.workers[0]).toMatchObject({ workerId: 'w1', workedHours: 100, moodPct: 70, overloadDays: 0, underpaidDays: 0, raise: null, notice: null, nextRaiseMinute: 0 });
  });
  it('відкриває v38 на поточну дату, продовжує гру і зберігає ринок', async () => {
    const initial = createInitialState(42);
    const advanced = executeCommand(initial, {
      commandKey: 'ДОБИ', commandType: 'ADVANCE_TIME',
      payload: { minutes: 3 * 1440 }, issuedAtGameMinute: initial.gameMinute,
    });
    expect(advanced.ok).toBe(true);
    const envelope = JSON.parse(await serializeSave(advanced.state)) as {
      state: Record<string, unknown>; checksumSha256: string;
    };
    envelope.state.schemaVersion = 38;
    delete envelope.state.market;
    delete envelope.state.legacyPriceTransition;
    envelope.checksumSha256 = await checksum(envelope);
    const restored = await deserializeSave(JSON.stringify(envelope));
    expect(restored.schemaVersion).toBe(39);
    expect(restored.calendarDate).toBe(advanced.state.calendarDate);
    expect(restored.balance).toEqual(advanced.state.balance);
    expect(restored.market.dayIndex).toBe(3);
    expect(restored.market.prices['SKU-55']).toBe(92.91);
    expect(marketPrice(restored, 'SKU-55')).toBe(56);
    const next = executeCommand(restored, {
      commandKey: 'ЩЕ-ДОБА', commandType: 'ADVANCE_TIME',
      payload: { minutes: 1440 }, issuedAtGameMinute: restored.gameMinute,
    });
    expect(next.ok).toBe(true);
    expect(next.state.market.dayIndex).toBe(4);
    expect(await deserializeSave(await serializeSave(next.state))).toEqual(next.state);
  });

  it.each([37, 36, 35])('мігрує працівників v%i та відкидає прапорець сезону', async (version) => {
    const state = createInitialState();
    state.workers = [
      makeWorker({ workerId: 'w1', specialtyId: 'S-01', grade: 3, monthlySalaryUah: 24000 }),
      makeWorker({ workerId: 'w2', specialtyId: 'S-02', grade: 3, monthlySalaryUah: 34000 }),
    ];
    const envelope = JSON.parse(await serializeSave(state)) as {
      state: Record<string, unknown> & { workers: Record<string, unknown>[] }; checksumSha256: string;
    };
    envelope.state.schemaVersion = version;
    envelope.state.seasonComplete = true;
    for (const worker of envelope.state.workers) {
      delete worker.hiredAtMinute;
      delete worker.workedHours;
      delete worker.fatiguePct;
      delete worker.training;
    }
    if (version !== 37) delete envelope.state.catalog;
    envelope.checksumSha256 = await checksum(envelope);
    const text = JSON.stringify(envelope);
    const storage = { getItem: (key: string) => key === 'sadyba.save.v37' ? text : null };
    const migrated = await deserializeSave(readStoredSave(storage, 'sadyba.save.v39', ['sadyba.save.v37'])!);
    expect(migrated.schemaVersion).toBe(39);
    expect(migrated).not.toHaveProperty('seasonComplete');
    expect(migrated.workers).toHaveLength(2);
    expect(migrated.workers.every((worker) => worker.hiredAtMinute === 0 && worker.workedHours === 0 && worker.fatiguePct === 0 && worker.training === null)).toBe(true);
    expect(storage.getItem('sadyba.save.v37')).toBe(text);
  });

  it('зберігає навчання і відхиляє некоректний стан працівника', async () => {
    const state = createInitialState();
    const worker = makeWorker({ workerId: 'w1', specialtyId: 'S-01', fatiguePct: 45, training: { targetGrade: 4, untilMinute: 1440 } });
    state.workers = [worker];
    expect(await deserializeSave(await serializeSave(state))).toEqual(state);
    expect(validateState({ ...state, workers: [{ ...worker, fatiguePct: 120 }] })).toBe(false);
    expect(validateState({ ...state, workers: [{ ...worker, hiredAtMinute: state.gameMinute + 1 }] })).toBe(false);
    expect(validateState({ ...state, workers: [{ ...worker, training: { targetGrade: 5, untilMinute: 1440 } }] })).toBe(false);
    expect(validateState({ ...state, workers: [{ ...worker, training: { targetGrade: 4, untilMinute: 0 } }] })).toBe(false);
    expect(validateState({ ...state, workers: [worker, { ...worker, workerId: 'w2' }] })).toBe(false);
    expect(validateState({ ...state, workers: [worker, { ...worker, specialtyId: 'S-02' }] })).toBe(false);
  });
  it('мігрує v36 із попереднього ключа, не змінюючи оригінал у сховищі', async () => {
    const state = createInitialState(42);
    const envelope = JSON.parse(await serializeSave(state)) as {
      state: Record<string, unknown>;
      checksumSha256: string;
    };
    envelope.state.schemaVersion = 36;
    delete envelope.state.catalog;
    envelope.checksumSha256 = await checksum(envelope);
    const original = JSON.stringify(envelope);
    const values = new Map<string, string>([['sadyba.save.v36', original]]);
    const storage = { getItem: (key: string) => values.get(key) ?? null };
    const saved = readStoredSave(storage, 'sadyba.save.v39', ['sadyba.save.v37', 'sadyba.save.v36']);

    expect(saved).toBe(original);
    expect(await deserializeSave(saved!)).toMatchObject({
      schemaVersion: 39,
      catalog: { worldSeed: 'sadyba-ua-v1:migration:42' },
    });
    expect(values.get('sadyba.save.v36')).toBe(original);
    expect(values.has('sadyba.save.v39')).toBe(false);
  });

  it('мігрує v36 до v39 з детермінованою конфігурацією каталогу', async () => {
    const state = createInitialState(42);
    state.scheduledEvents[0]!.eventId = 'CUSTOM-DAILY';
    state.scheduledEvents[0]!.sequence = 7;
    state.nextScheduledEventSequence = 8;
    const envelope = JSON.parse(await serializeSave(state)) as {
      state: Record<string, unknown> & { field: Record<string, unknown> };
      checksumSha256: string;
    };
    envelope.state.schemaVersion = 36;
    delete envelope.state.catalog;
    envelope.checksumSha256 = await checksum(envelope);

    const migrated = await deserializeSave(JSON.stringify(envelope));
    expect(migrated.schemaVersion).toBe(39);
    expect(migrated.scheduledEvents).toEqual(state.scheduledEvents);
    expect(migrated.nextScheduledEventSequence).toBe(8);
    expect(migrated.catalog).toEqual({
      generatorVersion: 'fieldgen-2',
      worldSeed: 'sadyba-ua-v1:migration:42',
      startOblastId: 'UA-32',
      parcels: {},
    });
  });

  it('зберігає конфігурацію в round-trip, не каталог геометрії', async () => {
    const state = createInitialState(42, 'UA-05');
    const restored = await deserializeSave(await serializeSave(state));
    expect(restored).toEqual(state);
    const { catalog, ...withoutCatalog } = state;
    const stateWithoutCatalog = { ...withoutCatalog, schemaVersion: 36 };
    const sizeDifference = JSON.stringify(state).length - JSON.stringify(stateWithoutCatalog).length;
    expect(sizeDifference).toBeGreaterThan(0);
    expect(sizeDifference).toBeLessThan(1024);
    expect(sizeDifference).toBe(JSON.stringify(catalog).length + ',"catalog":'.length);
  });

  it('зберігає орендовані й власні ділянки без зміни режимів каталогу', async () => {
    const state = createInitialState(42, 'UA-05');
    const catalog = selectFieldCatalog(state);
    const t1 = catalog.filter((field) => field.oblastId === 'UA-05' && field.tier === 'T1');
    const rented = t1[0]!;
    const owned = t1[1]!;
    state.catalog.parcels[rented.id] = { mode: 'rented', since: state.gameMinute };
    state.catalog.parcels[owned.id] = { mode: 'owned', since: state.gameMinute + 15 };

    const restored = await deserializeSave(await serializeSave(state));
    expect(restored.catalog.parcels).toEqual(state.catalog.parcels);
    const restoredCatalog = selectFieldCatalog(restored);
    expect(restoredCatalog.find(({ id }) => id === rented.id)?.mode).toBe('rented');
    expect(restoredCatalog.find(({ id }) => id === owned.id)?.mode).toBe('owned');
  });

  it('відхиляє зайві ключі в каталозі', () => {
    const state = createInitialState();
    expect(validateState({ ...state, catalog: { ...state.catalog, availability: {} } })).toBe(false);
    expect(validateState({ ...state, catalog: { ...state.catalog, parcels: {
      'UA-05-F0001': { mode: 'rented', since: 0, locked: true },
    } } })).toBe(false);
  });

  it('не змінює попередній сейв, якщо запис нового завершується помилкою', () => {
    const values = new Map<string, string>([['save', 'previous']]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key === 'save' && value === 'replacement') throw new Error('QUOTA_EXCEEDED');
        values.set(key, value);
      },
    };
    expect(() => writeSaveAtomically(storage, 'save', 'backup', 'replacement')).toThrow('QUOTA_EXCEEDED');
    expect(storage.getItem('save')).toBe('previous');
    expect(storage.getItem('backup')).toBe('previous');
  });

  it('не змінює основний сейв, якщо не вдалося записати резервну копію', () => {
    const values = new Map<string, string>([['save', 'previous']]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key === 'backup') throw new Error('QUOTA_EXCEEDED');
        values.set(key, value);
      },
    };
    expect(() => writeSaveAtomically(storage, 'save', 'backup', 'replacement')).toThrow('QUOTA_EXCEEDED');
    expect(storage.getItem('save')).toBe('previous');
  });
});
