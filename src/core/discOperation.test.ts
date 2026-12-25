import { describe, expect, it } from 'vitest';
import { getMachine, getOperation, machineryCatalog } from '../data/catalog';
import { makeWorker } from '../testUtils/workerFixture';
import { advanceV40Time, executeV40FieldOperation } from './engineV40';
import { createInitialStateV40 } from './initialStateV40';
import { ownExecutorFor, quoteOperation } from './operations';
import { deserializeSaveV41, serializeSaveV41 } from './save';
import { migrateToV41 } from './saveV41Migration';
import { isRainBlocked, weatherForDate } from './weather';

function fixture() {
  const state = createInitialStateV40(20260301, 'UA-32');
  const field = state.fields[0]!;
  field.tenure = 'LEASED';
  field.leaseUntilMinute = 365 * 1440;
  state.machines = [
    { unitId: 'small-tractor', modelId: 'M-01', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'large-tractor', modelId: 'M-03', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'large-disc', modelId: 'M-13', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    { unitId: 'small-disc', modelId: 'M-19', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
  ];
  state.workers = [makeWorker({ workerId: 'operator', specialtyId: 'S-01' })];
  state.fuelStockLiters = 1000;
  state.processedCommandKeys.push('fixture-fuel');
  state.fuelMovements.push({ movementId: 'fixture-fuel', minute: state.gameMinute, direction: 'IN',
    liters: 1000, reason: 'Закупівля пального' });
  if (isRainBlocked(weatherForDate(state.seed, field.oblastId, state.calendarDate))) throw new Error('EXPECTED_DRY_FIXTURE');
  return state;
}

describe('дискування', () => {
  it('зберігає кількість моделей та характеристики обох борін', () => {
    expect(machineryCatalog).toHaveLength(30);
    expect(getMachine('M-01')).toMatchObject({ name: 'Жнивар Садиба 50', powerHp: 50, priceUah: 470000, fuelLitersPerHour: 10 });
    expect(getMachine('M-02')).toMatchObject({ name: 'Жнивар Нива 105', powerHp: 105, priceUah: 1300000, fuelLitersPerHour: 22 });
    expect(getMachine('M-03')).toMatchObject({ name: 'Жнивар Поле 190', powerHp: 190, priceUah: 2550000, fuelLitersPerHour: 40 });
    expect(getMachine('M-04')).toMatchObject({ name: 'Жнивар Обрій 340', powerHp: 340, priceUah: 11500000, fuelLitersPerHour: 71 });
    expect(getMachine('M-05')).toMatchObject({ name: 'Жнивар Титан 520 (гусеничний)', powerHp: 520, priceUah: 18500000, fuelLitersPerHour: 105 });
    expect(getMachine('M-13')).toMatchObject({ priceUah: 980000, tractorPowerHpMin: 180, workRateHaPerHour: 5.5 });
    expect(getMachine('M-19')).toMatchObject({ priceUah: 121000, tractorPowerHpMin: 45, workingWidthM: 1.8, workRateHaPerHour: 1.4 });
    expect(getOperation('DISC')).toMatchObject({ implementModelIds: ['M-19', 'M-13'], contractorFeeUahPerHa: 700 });
    expect(getOperation('DISC').source).toBeTruthy();
  });

  it('обирає малу борону першою та перевіряє вибрані агрегати й ресурси', () => {
    const state = fixture();
    const field = state.fields[0]!;
    const small = { tractorUnitId: 'small-tractor', implementUnitId: 'small-disc' };
    const big = { tractorUnitId: 'large-tractor', implementUnitId: 'large-disc' };
    expect(ownExecutorFor(state, 'DISC').implement?.unitId).toBe('small-disc');
    expect(quoteOperation(state, field.fieldId, 'DISC', 'OWN', undefined, undefined, undefined,
      { ...small, implementUnitId: 'large-disc' }).code).toBe('NO_TRACTOR_POWER');
    const smallQuote = quoteOperation(state, field.fieldId, 'DISC', 'OWN', undefined, undefined, undefined, small);
    const bigQuote = quoteOperation(state, field.fieldId, 'DISC', 'OWN', undefined, undefined, undefined, big);
    expect(smallQuote.ok).toBe(true);
    expect(bigQuote.ok).toBe(true);
    expect(smallQuote.durationMinutes).toBeGreaterThan(bigQuote.durationMinutes);
    expect(smallQuote.fuelLiters).toBeCloseTo(field.areaHa / 1.4 * 10, 3);
    state.fuelStockLiters = 0;
    expect(quoteOperation(state, field.fieldId, 'DISC', 'OWN', undefined, undefined, undefined, small).code).toBe('INSUFFICIENT_FUEL_STOCK');
    state.workers = [];
    expect(quoteOperation(state, field.fieldId, 'DISC', 'OWN', undefined, undefined, undefined, small).code).toBe('NO_OPERATOR');
  });

  it('зберігає активну роботу, списує пальне та завершує обробіток', async () => {
    const state = fixture();
    const selected = { tractorUnitId: 'small-tractor', implementUnitId: 'small-disc' };
    const quote = quoteOperation(state, 'FIELD-01', 'DISC', 'OWN', undefined, undefined, undefined, selected);
    const result = executeV40FieldOperation(state, {
      commandKey: 'disc', commandType: 'DISC_FIELD', payload: { fieldId: 'FIELD-01', executor: 'OWN', ...selected },
      issuedAtGameMinute: 0,
    });

    expect(result.ok).toBe(true);
    expect(result.state.fuelStockLiters).toBeCloseTo(state.fuelStockLiters - quote.fuelLiters, 3);
    const restored = await deserializeSaveV41(await serializeSaveV41(migrateToV41(result.state)));
    expect(restored.activeTasks[0]).toMatchObject({ kind: 'DISC', machineUnitIds: ['small-tractor', 'small-disc'] });
    const completed = advanceV40Time(result.state, Math.ceil(quote.durationMinutes / 15) * 15);
    expect(completed.ok).toBe(true);
    expect(completed.state.fields[0]?.tilled).toBe(true);
    expect(completed.state.activeTasks).toHaveLength(0);
  });

  it('читає стан v41 без нової операції', async () => {
    const state = migrateToV41(createInitialStateV40());
    const restored = await deserializeSaveV41(await serializeSaveV41(state));
    expect(restored).toEqual(state);
    expect(restored.schemaVersion).toBe(41);
  });

  it('не призначає хворого оператора, коли інший зайнятий', () => {
    const state = fixture();
    state.workers = [
      { ...makeWorker({ workerId: 'sick', specialtyId: 'S-01' }), sickUntilMinute: 1440 },
      makeWorker({ workerId: 'busy', specialtyId: 'S-01' }),
    ];
    state.activeTasks.push({
      taskId: 'other-task', kind: 'TILL', targetFieldId: 'OTHER', durationMinutes: 60,
      remainingMinutes: 60, executor: 'OWN', operatorWorkerId: 'busy',
    });
    const selected = { tractorUnitId: 'small-tractor', implementUnitId: 'small-disc' };
    expect(quoteOperation(state, 'FIELD-01', 'DISC', 'OWN', undefined, undefined, undefined, selected).code).toBe('WORKER_SICK');
    state.workers.push(makeWorker({ workerId: 'available', specialtyId: 'S-01' }));
    expect(quoteOperation(state, 'FIELD-01', 'DISC', 'OWN', undefined, undefined, undefined, selected))
      .toMatchObject({ ok: true, operatorWorkerId: 'available' });
  });
});
