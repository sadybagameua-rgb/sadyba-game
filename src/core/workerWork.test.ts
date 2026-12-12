import { describe, expect, it } from 'vitest';
import { assumptions } from './config';
import { getRisk } from '../data/catalog';
import { createInitialStateV40 } from './initialStateV40';
import { dateForGameMinute } from './calendar';
import { migrateToV41, mergeV40IntoV41, projectV41ForExecution, projectV41ToV40 } from './saveV41Migration';
import { workerWorkRate } from './workerWork';
import { operationDurationMinutes, quoteOperation } from './operations';
import { dispatchV40 } from './dispatchV40';
import { addWorkerIllnessRisks, executeWorkerHireV41 } from './workerRisks';
import { executeV41TimeCommand } from './engineV41';
import { applyRiskDecision } from './riskDecision';
import { uniform01 } from './random';
import { isRainBlocked, weatherForDate } from './weather';
import { makeWorker } from '../testUtils/workerFixture';
import { serializeSaveV41, deserializeSaveV41 } from './save';

function working() {
  const state = migrateToV41(createInitialStateV40());
  const field = state.fields[0]!;
  field.tenure = 'LEASED';
  field.leaseUntilMinute = 365 * 1440;
  field.moisturePct = 32;
  field.waterMm = 0.32 * assumptions.soilWaterCapacityMm;
  const day = Array.from({ length: 31 }, (_, index) => index)
    .find((index) => !isRainBlocked(weatherForDate(state.seed, field.oblastId, dateForGameMinute(index * 1440))));
  if (day === undefined) throw new Error('DRY_DAY_NOT_FOUND');
  state.gameMinute = day * 1440;
  state.calendarDate = dateForGameMinute(state.gameMinute);
  state.market.dayIndex = day;
  state.scheduledEvents[0]!.dueGameMinute = (day + 1) * 1440;
  state.machines = [
    { unitId: 'tractor', modelId: 'M-03', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0, fault: null },
    { unitId: 'implement', modelId: 'M-14', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0, fault: null },
  ];
  state.workers = [{ ...makeWorker({ workerId: 'operator', specialtyId: 'S-01', monthlySalaryUah: 30_000 }), sickUntilMinute: null }];
  state.fuelStockLiters = 1000;
  state.processedCommandKeys.push('fixture-fuel');
  state.fuelMovements.push({ movementId: 'fixture-fuel', minute: state.gameMinute, direction: 'IN',
    liters: 1000, reason: 'Закупівля пального' });
  return state;
}

describe('робота й лікарняний оператора', () => {
  it('ділить базову тривалість на настрій і лінійну втому; задача відповідає оцінці', () => {
    const state = working();
    const worker = state.workers[0]!;
    worker.moodPct = 40;
    worker.fatiguePct = assumptions.fatigueBlockPct / 2;
    const rate = assumptions.moodWorkRate.low * (1 + assumptions.fatigueWorkRateAtBlock) / 2;
    expect(workerWorkRate(worker)).toBeCloseTo(rate);
    const fieldId = state.fields[0]!.fieldId;
    const quote = quoteOperation(projectV41ForExecution(state), fieldId, 'TILL', 'OWN');
    expect(quote.ok).toBe(true);
    expect(quote.durationMinutes).toBe(Math.ceil(operationDurationMinutes('TILL', state.fields[0]!.areaHa, 'OWN') / rate));
    const result = dispatchV40(projectV41ForExecution(state), {
      commandKey: 'till', commandType: 'TILL_FIELD', payload: { fieldId, executor: 'OWN' },
      issuedAtGameMinute: state.gameMinute,
    });
    expect(result.ok).toBe(true);
    expect(result.state.activeTasks[0]!.durationMinutes).toBe(quote.durationMinutes);
  });

  it('не дозволяє нову роботу хворому й зупиняє вже запущену', () => {
    const state = working();
    state.workers[0]!.sickUntilMinute = state.gameMinute + 1440;
    expect(quoteOperation(projectV41ForExecution(state), state.fields[0]!.fieldId, 'TILL', 'OWN').code).toBe('WORKER_SICK');
    state.activeTasks.push({ taskId: 'task', kind: 'TILL', executor: 'OWN', targetFieldId: state.fields[0]!.fieldId,
      durationMinutes: 180, remainingMinutes: 180, operationHours: 3,
      machineUnitIds: ['tractor', 'implement'], operatorWorkerId: 'operator' });
    const result = executeV41TimeCommand(state, { commandKey: 'tick', commandType: 'ADVANCE_TIME',
      payload: { minutes: 60 }, issuedAtGameMinute: state.gameMinute });
    expect(result.ok).toBe(true);
    expect(result.state.activeTasks[0]!.remainingMinutes).toBe(180);
    expect(result.state.workers[0]!.workedHours).toBe(0);
  });

  it('детерміновано створює лікарняний і не перевищує ліміт подій', () => {
    const state = working();
    state.gameMinute = 1440;
    const seed = Array.from({ length: 10000 }, (_, index) => index)
      .find((value) => uniform01(`${value}:ill:operator:1`) < getRisk('WORKER_ILL').dailyChance.value);
    if (seed === undefined) throw new Error('ILLNESS_SEED_NOT_FOUND');
    state.seed = seed;
    const result = addWorkerIllnessRisks(state, 1);
    expect(result).toEqual(addWorkerIllnessRisks(state, 1));
    expect(result.workers[0]!.sickUntilMinute).toBeGreaterThan(state.gameMinute);
    expect(result.riskEvents[0]!.defaultOptionId).toBe('wait');
    expect(addWorkerIllnessRisks(result, 1).riskEvents).toHaveLength(1);
  });

  it('найм заміни передає незавершену задачу здоровому оператору', () => {
    const state = working();
    state.workers[0]!.sickUntilMinute = state.gameMinute + 1440;
    state.activeTasks.push({ taskId: 'task', kind: 'TILL', executor: 'OWN', targetFieldId: state.fields[0]!.fieldId,
      durationMinutes: 180, remainingMinutes: 180, machineUnitIds: ['tractor'], operatorWorkerId: 'operator' });
    const result = executeWorkerHireV41(state, { commandKey: 'hire', commandType: 'HIRE_WORKER',
      payload: { specialtyId: 'S-01', grade: 3 }, issuedAtGameMinute: state.gameMinute });
    expect(result.ok).toBe(true);
    expect(result.state.workers).toHaveLength(2);
    const task = result.state.activeTasks[0]!;
    if (task.kind === 'DELIVERY') throw new Error('FIELD_TASK_EXPECTED');
    expect(task.operatorWorkerId).toBe(result.state.workers[1]!.workerId);
  });

  it('рішення передає залишок підряднику, а не виконує роботу хворим', () => {
    const state = working();
    state.activeTasks.push({ taskId: 'task', kind: 'TILL', executor: 'OWN', targetFieldId: state.fields[0]!.fieldId,
      durationMinutes: 180, remainingMinutes: 90, machineUnitIds: ['tractor'], operatorWorkerId: 'operator' });
    state.riskEvents.push({ eventId: 'ill', kind: 'WORKER_ILL', targetId: 'operator', createdAtMinute: state.gameMinute,
      deadlineMinute: state.gameMinute + 1440, severityPct: 0, defaultOptionId: 'wait',
      resolvedAtMinute: null, resolvedOptionId: null,
      options: [{ id: 'contractor', label: 'Доробити підрядником', costUah: 0 }, { id: 'wait', label: 'Чекати', costUah: 0 }] });
    const result = applyRiskDecision(state, 'ill', 'contractor');
    expect(result.ok).toBe(true);
    const task = result.state.activeTasks[0]!;
    if (task.kind === 'DELIVERY') throw new Error('FIELD_TASK_EXPECTED');
    expect(task.executor).toBe('CONTRACTOR');
    expect(result.state.balance.UAH).toBeLessThan(state.balance.UAH);
  });

  it('оплачує лише перші п’ять днів і віднімає хворобу від окладу без подвійної оплати', () => {
    const state = migrateToV41(createInitialStateV40());
    const seed = Array.from({ length: 1000 }, (_, index) => index).find((value) =>
      Array.from({ length: 31 }, (_, day) => day + 1)
        .every((day) => uniform01(`${value}:ill:operator:${day}`) >= getRisk('WORKER_ILL').dailyChance.value));
    if (seed === undefined) throw new Error('HEALTHY_SEED_NOT_FOUND');
    state.seed = seed;
    state.workers = [{ ...makeWorker({ workerId: 'operator', specialtyId: 'S-01', monthlySalaryUah: 30_000 }),
      sickUntilMinute: 7 * 1440, sickStartedAtMinute: 0 }];
    const result = executeV41TimeCommand(state, { commandKey: 'month', commandType: 'ADVANCE_TIME',
      payload: { minutes: 31 * 1440 }, issuedAtGameMinute: 0 });
    expect(result.ok).toBe(true);
    const payroll = result.state.ledger.filter((entry) => entry.key.startsWith('PAYROLL-'));
    expect(payroll.filter((entry) => entry.description.startsWith('Лікарняні:')).reduce((sum, entry) => sum + entry.amount, 0)).toBe(3500);
    expect(payroll.reduce((sum, entry) => sum + entry.amount, 0)).toBe(26_500);
  });

  it('зберігає незавершений облік лікарняних у сейві й після старих команд', async () => {
    const state = working();
    Object.assign(state.workers[0]!, { sickUntilMinute: state.gameMinute + 1440,
      sickStartedAtMinute: state.gameMinute, sickSalaryDeductionUah: 1000, sickPayPendingUah: 700 });
    const restored = await deserializeSaveV41(await serializeSaveV41(state));
    expect(restored.workers).toEqual(state.workers);
    expect(mergeV40IntoV41(state, projectV41ToV40(state)).workers).toEqual(state.workers);
  });
});
