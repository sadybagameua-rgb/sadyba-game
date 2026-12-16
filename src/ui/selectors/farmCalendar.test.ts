import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { migrateToV41 } from '../../core/saveV41Migration';
import { getCrop } from '../../data/catalog';
import { dateForGameMinute } from '../../core/calendar';
import { selectFarmCalendar, selectUndatedCalendar } from './farmCalendar';
import { makeWorker } from '../../testUtils/workerFixture';

describe('календар господарства', () => {
  it('порожній без відомих цілей, робіт і платежів', () => {
    expect(selectFarmCalendar(migrateToV41(createInitialStateV40()))).toEqual([]);
  });

  it('вікна двох культур походять із даних і сортуються без минулих дат', () => {
    const state = migrateToV41(createInitialStateV40());
    state.fields[0]!.plannedCropId = 'C-03';
    state.fields.push({ ...structuredClone(state.fields[0]!), fieldId: 'second', plannedCropId: 'C-08' });
    const days = selectFarmCalendar(state, 180);
    for (const [fieldId, cropId] of [['FIELD-01', 'C-03'], ['second', 'C-08']] as const) {
      const crop = getCrop(cropId);
      const day = days.find((day) => day.date.endsWith(crop.sowingWindow.end));
      expect(day?.entries.some((entry) => entry.id === `window:${fieldId}:2026:end`)).toBe(true);
    }
    expect(days.map((day) => day.date)).toEqual(days.map((day) => day.date).sort());
    expect(days.every((day) => day.date >= state.calendarDate)).toBe(true);
  });

  it('показує оренду, зарплату й фактичний залишок росту', () => {
    const state = migrateToV41(createInitialStateV40());
    const field = state.fields[0]!;
    Object.assign(field, { tenure: 'LEASED', leaseUntilMinute: 40 * 1440, cropId: 'C-03', stage: 'GROWING', growthRemainingMinutes: 10 * 1440 });
    state.workers = [{ ...makeWorker({ workerId: 'worker', specialtyId: 'S-01' }), sickUntilMinute: null }];
    const days = selectFarmCalendar(state);
    expect(days.find((day) => day.date === dateForGameMinute(40 * 1440))?.entries.some((entry) => entry.kind === 'LEASE')).toBe(true);
    expect(days.find((day) => day.date === dateForGameMinute(10 * 1440))?.entries.some((entry) => entry.kind === 'MATURITY')).toBe(true);
    expect(days.some((day) => day.entries.some((entry) => entry.kind === 'PAYROLL'))).toBe(true);
  });

  it('не вигадує дату незапущеного ремонту й рахує ТО тільки з наявної роботи', () => {
    const state = migrateToV41(createInitialStateV40());
    state.machines = [{ unitId: 'tractor', modelId: 'M-03', conditionPct: 80, engineHours: 249, hoursSinceTo250: 249, fault: null }];
    state.activeTasks = [{ taskId: 'till', kind: 'TILL', targetFieldId: 'FIELD-01', executor: 'OWN',
      durationMinutes: 300, remainingMinutes: 300, operationHours: 5, machineUnitIds: ['tractor'] }];
    expect(selectFarmCalendar(state).some((day) => day.entries.some((entry) => entry.kind === 'TO250'))).toBe(true);
    state.machines[0]!.fault = { sinceMinute: 0, repairDays: 2, repairCostUah: 14_000, taskId: 'till' };
    expect(selectFarmCalendar(state).some((day) => day.entries.some((entry) => entry.kind === 'TASK'))).toBe(false);
    expect(selectUndatedCalendar(state)[0]!.detail).toContain('після початку ремонту');
  });

  it('сигнал лишається без дати, а день завершення вікна включено навіть опівдні', () => {
    const state = migrateToV41(createInitialStateV40());
    state.priceAlerts = [{ marketId: 'C-03', direction: 'ABOVE', targetUahPerTon: 7000, createdAtMinute: 0 }];
    expect(selectUndatedCalendar(state)[0]!.kind).toBe('PRICE_ALERT');
    const end = getCrop('C-03').sowingWindow.end;
    const day = Array.from({ length: 366 }, (_, day) => day).find((day) => dateForGameMinute(day * 1440).slice(5) === end)!;
    state.gameMinute = day * 1440 + 720;
    state.calendarDate = dateForGameMinute(state.gameMinute);
    state.fields[0]!.plannedCropId = 'C-03';
    expect(selectFarmCalendar(state)[0]!.entries.some((entry) => entry.id.endsWith(':end'))).toBe(true);
  });
});
