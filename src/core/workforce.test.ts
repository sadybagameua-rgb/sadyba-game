import { describe, expect, it } from 'vitest';
import { createStaffedState } from '../testUtils/staffingFixture';
import { makeWorker } from '../testUtils/workerFixture';
import { specialtyIds } from '../data/catalog';
import { createInitialState } from './initialState';
import { executeCommand } from './engine';
import { checkTrainWorker, creditOperatorHours, finalSettlementUah, salaryForGrade, trainingEndMinute } from './staffing';
import type { Command, WorldState } from './types';

function run(state: WorldState, command: Command): WorldState {
  const result = executeCommand(state, command);
  if (!result.ok) throw new Error(result.code);
  return result.state;
}

describe('навантаження та навчання працівників', () => {
  it('фіксує дату найму та нульові показники', () => {
    const state = createInitialState();
    const hired = run(state, { commandKey: 'hire', commandType: 'HIRE_WORKER', payload: { specialtyId: 'S-01', grade: 3 }, issuedAtGameMinute: state.gameMinute });
    expect(hired.workers[0]).toMatchObject({ hiredAtMinute: state.gameMinute, workedHours: 0, fatiguePct: 0, training: null });
  });

  it('враховує години жнив і блокує виснаженого оператора, не витрачаючи ресурси', () => {
    let state = createStaffedState();
    state.calendarDate = '2026-07-20';
    state.field.cropId = 'C-03';
    state.field.stage = 'READY';
    state.field.soilAnalyzed = true;
    state.weather = 'CLEAR';
    state = run(state, { commandKey: 'fuel', commandType: 'BUY_FUEL', payload: { liters: 200 }, issuedAtGameMinute: state.gameMinute });
    const worker = state.workers.find((item) => item.specialtyId === 'S-02')!;
    worker.fatiguePct = 85;
    const command: Command = { commandKey: 'harvest', commandType: 'HARVEST_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute };
    const before = structuredClone(state);
    expect(executeCommand(state, command).code).toBe('WORKER_EXHAUSTED');
    expect(state).toEqual(before);
    worker.training = { targetGrade: 4, untilMinute: trainingEndMinute(state.gameMinute) };
    expect(executeCommand(state, command).code).toBe('WORKER_TRAINING');
    worker.training = null;
    worker.fatiguePct = 0;
    state = run(state, command);
    state = run(state, { commandKey: 'advance', commandType: 'ADVANCE_TIME', payload: { minutes: 360 }, issuedAtGameMinute: state.gameMinute });
    expect(state.workers.find((item) => item.specialtyId === 'S-02')).toMatchObject({ workedHours: 5.88, fatiguePct: 44.1 });
  });

  it('навчає один раз, завершує опівночі і змінює оклад лише після навчання', () => {
    let state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    const command: Command = { commandKey: 'train', commandType: 'TRAIN_WORKER', payload: { workerId: worker.workerId }, issuedAtGameMinute: state.gameMinute };
    const end = trainingEndMinute(state.gameMinute);
    const oldBalance = state.balance.UAH;
    state = run(state, command);
    expect(state.balance.UAH).toBe(oldBalance - salaryForGrade('S-01', 4));
    expect(state.ledger.filter((entry) => entry.key === 'train')).toHaveLength(1);
    expect(state.workers.find((item) => item.workerId === worker.workerId)).toMatchObject({ grade: 3, monthlySalaryUah: 24000, training: { targetGrade: 4, untilMinute: end } });
    expect(executeCommand(state, command).code).toBe('IDEMPOTENT');
    expect(checkTrainWorker(state, worker.workerId)).toBe('WORKER_TRAINING');
    expect(executeCommand(state, { commandKey: 'fire', commandType: 'FIRE_WORKER', payload: { workerId: worker.workerId }, issuedAtGameMinute: state.gameMinute }).code).toBe('WORKER_BUSY');
    state = run(state, { commandKey: 'advance-training', commandType: 'ADVANCE_TIME', payload: { minutes: end - state.gameMinute }, issuedAtGameMinute: state.gameMinute });
    expect(state.workers.find((item) => item.workerId === worker.workerId)).toMatchObject({ grade: 4, monthlySalaryUah: 26160, training: null });
    expect(state.eventLog.filter((event) => event.includes('Навчання завершено'))).toHaveLength(1);
  });

  it('нараховує втому за рейси, блокує четвертий і відновлює працівника опівночі', () => {
    let state = createStaffedState();
    state.developmentStage = 2;
    state.unlockedRegions.push('R-02');
    state.batches.push({
      batchId: 'freight', skuCode: 'SKU-21', quantityTons: 50, reservedTons: 0,
      moisturePct: 14, qualityPct: 95, harvestedAtMinute: state.gameMinute,
      expiresAtMinute: state.gameMinute + 100_000, storageId: 'ST-LOCAL',
    });
    state = run(state, { commandKey: 'fuel-trips', commandType: 'BUY_FUEL', payload: { liters: 500 }, issuedAtGameMinute: state.gameMinute });
    for (let trip = 0; trip < 3; trip += 1) {
      state = run(state, { commandKey: `trip-${trip}`, commandType: 'DELIVER_BATCH', payload: { batchId: 'freight', quantityTons: 10, routeId: 'RT-01' }, issuedAtGameMinute: state.gameMinute });
      state = run(state, { commandKey: `time-${trip}`, commandType: 'ADVANCE_TIME', payload: { minutes: 300 }, issuedAtGameMinute: state.gameMinute });
      expect(state.workers.find((item) => item.specialtyId === 'S-04')?.fatiguePct).toBe(Math.min(100, 36 * (trip + 1)));
    }
    const command: Command = { commandKey: 'trip-4', commandType: 'DELIVER_BATCH', payload: { batchId: 'freight', quantityTons: 10, routeId: 'RT-01' }, issuedAtGameMinute: state.gameMinute };
    expect(executeCommand(state, command).code).toBe('WORKER_EXHAUSTED');
    const untilMidnight = 1440 - state.gameMinute % 1440;
    state = run(state, { commandKey: 'midnight', commandType: 'ADVANCE_TIME', payload: { minutes: untilMidnight }, issuedAtGameMinute: state.gameMinute });
    expect(state.workers.find((item) => item.specialtyId === 'S-04')?.fatiguePct).toBe(60);
    expect(executeCommand(state, { ...command, issuedAtGameMinute: state.gameMinute }).ok).toBe(true);
  });

  it('узгоджує перевірку навчання з рушієм для всіх спеціальностей', () => {
    for (const specialtyId of specialtyIds) {
      for (const grade of [3, 5] as const) {
        const state = createInitialState();
        const worker = makeWorker({ workerId: 'worker', specialtyId, grade });
        state.workers.push(worker);
        const code = checkTrainWorker(state, worker.workerId);
        const result = executeCommand(state, { commandKey: 'train', commandType: 'TRAIN_WORKER', payload: { workerId: worker.workerId }, issuedAtGameMinute: state.gameMinute });
        expect(result.code).toBe(code ?? 'OK');
      }
    }
  });

  it('відхиляє навчання без коштів і на найвищому розряді', () => {
    const state = createInitialState();
    const worker = makeWorker({ workerId: 'w', specialtyId: 'S-01' });
    state.workers.push(worker);
    state.balance.UAH = 0;
    expect(checkTrainWorker(state, 'w')).toBe('INSUFFICIENT_FUNDS');
    worker.grade = 5;
    expect(checkTrainWorker(state, 'w')).toBe('GRADE_MAX');
  });

  it('обмежує втому і розраховує звільнення з дати найму', () => {
    const state = createInitialState();
    const worker = makeWorker({ workerId: 'worker', specialtyId: 'S-04', monthlySalaryUah: 31000, hiredAtMinute: 2 * 1440 });
    state.workers.push(worker);
    creditOperatorHours(state, 'S-04', 20);
    expect(worker.fatiguePct).toBe(100);
    state.calendarDate = '2026-03-15';
    expect(finalSettlementUah(state, worker)).toBe(12000);
    state.calendarDate = '2026-04-15';
    expect(finalSettlementUah(state, worker)).toBe(Number((31000 * 14 / 30).toFixed(2)));
  });
});
