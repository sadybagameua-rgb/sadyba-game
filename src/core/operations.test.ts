import { describe, expect, it } from 'vitest';
import { quoteOperation } from './operations';
import { createInitialStateV40 } from './initialStateV40';
import { assumptions } from './config';
import { isRainBlocked, weatherForDate } from './weather';

function quoteState() {
  const state = createInitialStateV40(20260301, 'UA-32');
  const field = state.fields[0]!;
  field.tenure = 'LEASED';
  field.leaseUntilMinute = state.gameMinute + assumptions.parcelRentTermGameMinutes;
  return state;
}

describe('оцінка польових операцій', () => {
  it('повідомляє, що потрібна оренда, і оцінює підрядника після неї', () => {
    const state = quoteState();
    const field = state.fields[0]!;
    field.tenure = 'NONE';
    field.leaseUntilMinute = null;
    expect(quoteOperation(state, field.fieldId, 'TILL', 'CONTRACTOR').code).toBe('FIELD_NOT_RENTED');
    field.tenure = 'LEASED';
    field.leaseUntilMinute = state.gameMinute + assumptions.parcelRentTermGameMinutes;
    const quote = quoteOperation(state, field.fieldId, 'TILL', 'CONTRACTOR');
    expect(quote.ok).toBe(true);
    expect(quote.feeUah).toBeGreaterThan(0);
    expect(quote.durationMinutes % 15).toBe(0);
  });

  it('округлює тривалість після розрахунку точних годин роботи', () => {
    const state = quoteState();
    const field = state.fields[0]!;
    field.areaHa = 1.601;
    const quote = quoteOperation(state, field.fieldId, 'TILL', 'CONTRACTOR');
    expect(quote.hours).toBe(0.25);
    expect(quote.durationMinutes).toBe(270);
  });

  it('розрізняє зайвий агрегат від агрегату, заблокованого іншою задачею', () => {
    const state = quoteState();
    const field = state.fields[0]!;
    field.moisturePct = 32;
    state.calendarDate = Array.from({ length: 31 }, (_, index) =>
      `2026-03-${String(index + 1).padStart(2, '0')}`)
      .find((date) => !isRainBlocked(weatherForDate(state.seed, field.oblastId, date)))!;
    state.machines = [{
      unitId: 'IMPLEMENT-1', modelId: 'M-14', conditionPct: 100,
      engineHours: 0, hoursSinceTo250: 0,
    }];
    expect(quoteOperation(state, field.fieldId, 'TILL', 'OWN').code).toBe('NO_TRACTOR');

    state.activeTasks.push({
      taskId: 'busy-implement',
      kind: 'TILL',
      targetFieldId: 'OTHER-FIELD',
      durationMinutes: 60,
      remainingMinutes: 30,
      executor: 'OWN',
      machineUnitIds: ['IMPLEMENT-1'],
    });
    expect(quoteOperation(state, field.fieldId, 'TILL', 'OWN').code).toBe('MACHINE_BUSY');
  });

  it('враховує блокування власного оператора через кадрові правила', () => {
    const state = quoteState();
    const field = state.fields[0]!;
    field.moisturePct = 32;
    state.calendarDate = Array.from({ length: 31 }, (_, index) =>
      `2026-03-${String(index + 1).padStart(2, '0')}`)
      .find((date) => !isRainBlocked(weatherForDate(state.seed, field.oblastId, date)))!;
    state.machines = [
      { unitId: 'TRACTOR-1', modelId: 'M-03', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
      { unitId: 'IMPLEMENT-1', modelId: 'M-14', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    ];
    let operator = state.workers.find((worker) => worker.specialtyId === 'S-01');
    if (!operator) {
      state.workers.push({
        workerId: 'OPERATOR-S01',
        specialtyId: 'S-01',
        grade: 1,
        monthlySalaryUah: 0,
        hiredAtMinute: 0,
        workedHours: 0,
        fatiguePct: 0,
        training: null,
        moodPct: 70,
        overloadDays: 0,
        underpaidDays: 0,
        raise: null,
        notice: null,
        nextRaiseMinute: 0,
      });
      operator = state.workers.at(-1)!;
    }
    operator.training = { targetGrade: 2, untilMinute: 1440 };
    expect(quoteOperation(state, field.fieldId, 'TILL', 'OWN').code).toBe('WORKER_TRAINING');
  });

  it('дозволяє зібрати достиглу культуру поза календарним вікном збирання', () => {
    const state = quoteState();
    const field = state.fields[0]!;
    field.cropId = 'C-08';
    field.stage = 'READY';
    field.progressPct = 100;
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: 5,
    };
    field.moisturePct = 32;
    state.calendarDate = Array.from({ length: 31 }, (_, index) =>
      `2026-03-${String(index + 1).padStart(2, '0')}`)
      .find((date) => !isRainBlocked(weatherForDate(state.seed, field.oblastId, date)))!;

    const quote = quoteOperation(state, field.fieldId, 'HARVEST', 'CONTRACTOR');

    expect(quote.ok).toBe(true);
    expect(quote.code).not.toBe('OUTSIDE_HARVEST_WINDOW');
  });
});
