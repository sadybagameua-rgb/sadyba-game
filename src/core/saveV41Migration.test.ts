import { describe, expect, it } from 'vitest';
import { makeWorker } from '../testUtils/workerFixture';
import { createInitialStateV40 } from './initialStateV40';
import { deserializeSaveV41, serializeSaveV40, serializeSaveV41, validateStateV41 } from './save';
import { mergeV39IntoV41, migrateToV41, projectV41ToV39 } from './saveV41Migration';

describe('міграція v40 у v41', () => {
  it('зберігає стан і починає ризики та звіти без минулих подій', () => {
    const state = createInitialStateV40();
    state.gameMinute = 22 * 1440;
    Object.assign(state.fields[0]!, {
      cropId: 'C-03', stage: 'GROWING', growthRemainingMinutes: 12345,
      growth: {
        sownAtMinute: 0, sumEtcMm: 10, sumEtaMm: 8, frostLossPct: 0, lateLossPct: 0,
        weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: 1,
      },
    });
    state.machines.push({ unitId: 'tractor', modelId: 'M-02', conditionPct: 90, engineHours: 30, hoursSinceTo250: 30 });
    const migrated = migrateToV41(state);
    expect(migrated.schemaVersion).toBe(41);
    expect(migrated.balance).toEqual(state.balance);
    expect(migrated.fields[0]).toMatchObject({ ...state.fields[0], riskLossPct: 0, pestScoutedAtMinute: null });
    expect(migrated.fields[0]?.growthRemainingMinutes).toBe(12345);
    expect(migrated.machines[0]).toEqual({ ...state.machines[0], fault: null });
    expect(migrated.weeklySummary.lastWeekIndex).toBe(3);
    expect(migrated.riskEvents).toEqual([]);
    expect(migrated.priceAlerts).toEqual([]);
    expect(migrated.marketShocks).toEqual([]);
    expect(migrated.pendingReturnReport).toBeNull();
    migrated.fields[0]!.cycle.no += 1;
    expect(migrated.fields[0]!.cycle.no).not.toBe(state.fields[0]!.cycle.no);
  });

  it('зберігає нові дані після проєкції й обробки v39', () => {
    const state = migrateToV41(createInitialStateV40());
    state.machines.push({ unitId: 'tractor', modelId: 'M-02', conditionPct: 90, engineHours: 30, hoursSinceTo250: 30,
      fault: { sinceMinute: 0, repairDays: 2, repairCostUah: 14_000, taskId: null } });
    state.workers.push({ ...makeWorker({ workerId: 'worker', specialtyId: 'S-01' }), sickUntilMinute: 1440 });
    state.fields[0]!.riskLossPct = 18;
    state.riskEvents.push({
      eventId: 'HAIL:0:FIELD-01', kind: 'HAIL', createdAtMinute: 0, deadlineMinute: 1440,
      targetId: 'FIELD-01', severityPct: 18, options: [
        { id: 'wait', label: 'Зачекати', costUah: 0 },
        { id: 'feed', label: 'Підживити', costUah: 100 },
      ],
      defaultOptionId: 'wait', resolvedOptionId: null, resolvedAtMinute: null,
    });
    const projected = projectV41ToV39(state);
    expect(projected.machines[0]).toMatchObject({ fault: state.machines[0]?.fault });
    expect(projected.workers[0]).toMatchObject({ sickUntilMinute: 1440 });
    const result = mergeV39IntoV41(state, projected);
    expect(result.fields[0]?.riskLossPct).toBe(18);
    expect(result.machines[0]?.fault).toEqual(state.machines[0]?.fault);
    expect(result.workers[0]?.sickUntilMinute).toBe(1440);
    expect(result.riskEvents).toEqual(state.riskEvents);
    projected.machines[0]!.fault = null;
    projected.workers[0]!.sickUntilMinute = null;
    const recovered = mergeV39IntoV41(state, projected);
    expect(recovered.machines[0]?.fault).toBeNull();
    expect(recovered.workers[0]?.sickUntilMinute).toBeNull();
    expect(recovered.riskEvents).toEqual(state.riskEvents);
  });

  it('завантажує v40 і зберігає v41 з перевіркою цілісності та строгими полями', async () => {
    const original = createInitialStateV40();
    const migrated = await deserializeSaveV41(await serializeSaveV40(original));
    const serialized = await serializeSaveV41(migrated);
    expect(await deserializeSaveV41(serialized)).toEqual(migrated);
    expect(validateStateV41({ ...migrated, unexpected: true })).toBe(false);
    expect(validateStateV41({ ...migrated, balance: { ...migrated.balance, unexpected: true } })).toBe(false);
    expect(validateStateV41({
      ...migrated, fields: [{ ...migrated.fields[0], unexpected: true }],
    })).toBe(false);
    const tampered = JSON.parse(serialized);
    tampered.state.balance.UAH += 1;
    await expect(deserializeSaveV41(JSON.stringify(tampered))).rejects.toThrow('SAVE_CHECKSUM_FAILED');
  });
});
