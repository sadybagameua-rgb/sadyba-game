import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from './initialStateV40';
import { migrateToV41, projectV41ForExecution } from './saveV41Migration';
import { creditMachineHours, machineFaultChance, rollMachineFault } from './machineWork';
import { executeV41TimeCommand } from './engineV41';
import { addMachineFaultRisks, executeMachineServiceV41 } from './machineRisks';
import { applyRiskDecision } from './riskDecision';
import { quoteOperation } from './operations';
import { uniform01 } from './random';
import { deserializeSaveV41, serializeSaveV41 } from './save';
import type { OwnedMachine } from './types';
import { isRainBlocked, weatherForDate } from './weather';
import { makeWorker } from '../testUtils/workerFixture';

const unit = (): OwnedMachine => ({ unitId: 'UNIT-1', modelId: 'M-03', conditionPct: 90,
  engineHours: 0, hoursSinceTo250: 0, fault: null });
function working() {
  const state = migrateToV41(createInitialStateV40());
  state.fields[0]!.tenure = 'LEASED';
  state.fields[0]!.leaseUntilMinute = 365 * 1440;
  state.machines.push({ ...unit(), fault: { sinceMinute: 0, repairDays: 1, repairCostUah: 14000, taskId: null } });
  state.activeTasks.push({ taskId: 'work', kind: 'TILL', targetFieldId: state.fields[0]!.fieldId,
    executor: 'OWN', durationMinutes: 180, remainingMinutes: 180, operationHours: 3, machineUnitIds: ['UNIT-1'] });
  return state;
}
function dryDay(state: ReturnType<typeof working>): void {
  const day = Array.from({ length: 31 }, (_, n) => n + 1)
    .find((n) => !isRainBlocked(weatherForDate(state.seed, state.fields[0]!.oblastId, `2026-03-${String(n).padStart(2, '0')}`)));
  if (!day) throw new Error('DRY_DAY_NOT_FOUND');
  state.gameMinute = (day - 1) * 1440;
  state.calendarDate = `2026-03-${String(day).padStart(2, '0')}`;
}
describe('мотогодини й поломки', () => {
  it('підвищує ризик через прострочене ТО й критичний настрій оператора', () => {
    const machine = unit();
    const worker = makeWorker({ workerId: 'W-1', specialtyId: 'S-01', moodPct: 80 });
    const good = machineFaultChance(machine, worker);
    worker.moodPct = 10;
    const critical = machineFaultChance(machine, worker);
    expect(critical).toBeGreaterThan(good);
    machine.hoursSinceTo250 = 250;
    expect(machineFaultChance(machine, worker)).toBe(critical);
    machine.hoursSinceTo250 = 251;
    expect(machineFaultChance(machine, worker)).toBeGreaterThan(critical);
  });
  it('подвоює лише знос після межі ТО-250', () => {
    const machine = unit();
    machine.hoursSinceTo250 = 249;
    creditMachineHours(machine, 2);
    expect(machine.conditionPct).toBeCloseTo(90 - 0.12 - 0.24);
    expect(machine.hoursSinceTo250).toBe(251);
  });
  it('має однаковий кидок і тривалість ремонту для тієї самої мотогодини', () => {
    const machine = unit();
    const seed = Array.from({ length: 10000 }, (_, n) => n)
      .find((n) => uniform01(`${n}:fault:UNIT-1:1`) < machineFaultChance(machine, undefined));
    if (seed === undefined) throw new Error('FAULT_SEED_NOT_FOUND');
    const first = unit();
    const second = unit();
    expect(rollMachineFault(first, undefined, seed, 1, 60)).toBe(true);
    expect(rollMachineFault(second, undefined, seed, 1, 60)).toBe(true);
    expect(first.fault).toEqual(second.fault);
    expect(first.fault?.repairDays).toBeGreaterThanOrEqual(1);
    expect(first.fault?.repairDays).toBeLessThanOrEqual(3);
  });
  it('не просуває зламану задачу і відновлює її лише після завершення ремонту', () => {
    const state = working();
    const paused = executeV41TimeCommand(state, { commandKey: 'hour', commandType: 'ADVANCE_TIME',
      payload: { minutes: 60 }, issuedAtGameMinute: 0 });
    expect(paused.state.activeTasks[0]?.remainingMinutes).toBe(180);
    expect(paused.state.machines[0]?.engineHours).toBe(0);
    const repaired = executeMachineServiceV41(paused.state, { commandKey: 'repair', commandType: 'SERVICE_MACHINE',
      payload: { unitId: 'UNIT-1', serviceType: 'REPAIR' }, issuedAtGameMinute: 60 });
    expect(repaired.ok).toBe(true);
    expect(repaired.state.machines[0]?.fault).not.toBeNull();
    const ready = executeV41TimeCommand(repaired.state, { commandKey: 'day', commandType: 'ADVANCE_TIME',
      payload: { minutes: 1440 }, issuedAtGameMinute: 60 });
    expect(ready.state.machines[0]?.fault).toBeNull();
    expect(ready.state.activeTasks[0]?.remainingMinutes).toBe(180);
  });
  it('ламається на тій самій мотогодині незалежно від розміру кроків часу', () => {
    const state = working();
    state.machines[0]!.fault = null;
    const seed = Array.from({ length: 10000 }, (_, n) => n)
      .find((n) => uniform01(`${n}:fault:UNIT-1:1`) < machineFaultChance(state.machines[0]!, undefined));
    if (seed === undefined) throw new Error('FAULT_SEED_NOT_FOUND');
    state.seed = seed;
    const whole = executeV41TimeCommand(state, { commandKey: 'whole', commandType: 'ADVANCE_TIME',
      payload: { minutes: 90 }, issuedAtGameMinute: 0 }).state;
    let split = structuredClone(state);
    for (let n = 0; n < 6; n += 1) split = executeV41TimeCommand(split, {
      commandKey: `split-${n}`, commandType: 'ADVANCE_TIME', payload: { minutes: 15 }, issuedAtGameMinute: split.gameMinute,
    }).state;
    expect(whole.machines[0]?.fault?.sinceMinute).toBe(60);
    expect(split.machines[0]?.fault).toEqual(whole.machines[0]?.fault);
    expect(split.activeTasks[0]?.remainingMinutes).toBe(120);
    expect(whole.activeTasks[0]?.remainingMinutes).toBe(120);
  });
  it('пропонує ремонт і реальну передачу решти роботи підряднику', () => {
    const state = addMachineFaultRisks(working());
    dryDay(state);
    const risk = state.riskEvents[0]!;
    expect(risk.defaultOptionId).toBe('repair');
    const task = state.activeTasks[0]!;
    const quote = quoteOperation(projectV41ForExecution(state), state.fields[0]!.fieldId, 'TILL', 'CONTRACTOR', undefined, task.taskId);
    const result = applyRiskDecision(state, risk.eventId, 'contractor');
    expect(quote.ok).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.state.balance.UAH).toBe(state.balance.UAH - quote.feeUah);
    expect(result.state.activeTasks[0]).toMatchObject({ executor: 'CONTRACTOR', remainingMinutes: quote.durationMinutes });
    state.balance.UAH = 0;
    state.riskEvents = [];
    expect(addMachineFaultRisks(state).riskEvents[0]?.defaultOptionId).toBe('wait');
  });
  it('відмовляє новій власній роботі зі зламаним комбайном', () => {
    const state = working();
    dryDay(state);
    state.activeTasks = [];
    state.fields[0]!.stage = 'READY';
    state.fields[0]!.cropId = 'C-03';
    state.machines[0]!.modelId = 'M-06';
    expect(quoteOperation(projectV41ForExecution(state), state.fields[0]!.fieldId, 'HARVEST', 'OWN').code).toBe('MACHINE_BROKEN');
  });
  it('зберігає час початку ремонту в строгому v41', async () => {
    const state = migrateToV41(createInitialStateV40());
    state.machines.push({ ...unit(), fault: { sinceMinute: 0, repairDays: 2, repairCostUah: 14000,
      taskId: 'repair', repairStartedAtMinute: 0 } });
    expect((await deserializeSaveV41(await serializeSaveV41(state))).machines[0]?.fault).toEqual(state.machines[0]?.fault);
  });
});
