import { describe, expect, it } from 'vitest';
import { makeWorker } from '../testUtils/workerFixture';
import { createInitialState } from './initialState';
import { executeCommand } from './engine';
import { evaluateMoodDay, expectedSalaryUah, isUnderpaid, raiseTargetUah } from './mood';
import { salaryForGrade } from './staffing';

describe('настрій працівників', () => {
  it('очікує підвищення за досвід і не змінює вхідний стан', () => {
    const state = createInitialState(42);
    state.workers = [makeWorker({ workerId: 'w1', specialtyId: 'S-01', workedHours: 500, monthlySalaryUah: salaryForGrade('S-01', 3), moodPct: 54, underpaidDays: 6 })];
    const before = structuredClone(state);
    const result = evaluateMoodDay(state);
    expect(state).toEqual(before);
    expect(isUnderpaid(state.workers[0]!)).toBe(true);
    expect(expectedSalaryUah(state.workers[0]!)).toBe(27600);
    expect(result.workers[0]?.raise?.requestedSalaryUah).toBe(raiseTargetUah(state.workers[0]!));
  });

  it('підвищує оклад без негайного списання і відхиляє повторну дію', () => {
    const state = createInitialState();
    const worker = makeWorker({ workerId: 'w1', specialtyId: 'S-01', raise: { requestedSalaryUah: 27600, sinceMinute: 0 } });
    state.workers = [worker];
    const result = executeCommand(state, { commandKey: 'raise', commandType: 'GRANT_RAISE', payload: { workerId: worker.workerId }, issuedAtGameMinute: state.gameMinute });
    expect(result.ok).toBe(true);
    expect(result.state.balance).toEqual(state.balance);
    expect(result.state.workers[0]).toMatchObject({ monthlySalaryUah: 27600, raise: null });
    const again = executeCommand(result.state, { commandKey: 'raise-again', commandType: 'GRANT_RAISE', payload: { workerId: worker.workerId }, issuedAtGameMinute: state.gameMinute });
    expect(again.code).toBe('NO_RAISE_REQUEST');
  });

  it('не звільняє працівника, який ще навчається', () => {
    const state = createInitialState();
    state.workers = [makeWorker({ workerId: 'w1', specialtyId: 'S-01', moodPct: 20, notice: { reason: 'PAY', untilMinute: 1 }, training: { targetGrade: 4, untilMinute: 5000 } })];
    state.gameMinute = 1440;
    expect(evaluateMoodDay(state).quitWorkerIds).toEqual([]);
    state.workers[0]!.training = null;
    expect(evaluateMoodDay(state).quitWorkerIds).toEqual([state.workers[0]!.workerId]);
  });
});
