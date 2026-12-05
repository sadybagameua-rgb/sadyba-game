import { describe, expect, it } from 'vitest';
import { makeWorker } from '../testUtils/workerFixture';
import { executeCommand } from './engine';
import { finalSettlementUah, nextPayrollDate, salaryForGrade, checkFireWorker } from './staffing';
import { createInitialState } from './initialState';
import { createStaffedState } from '../testUtils/staffingFixture';

describe('staffing core', () => {
  it('звільняє працівника з остаточним розрахунком і унеможливлює повтор найму ідемпотентно', () => {
    const state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    const settlement = finalSettlementUah(state, worker);
    expect(state.calendarDate).toBe('2026-03-15');
    expect(settlement).toBe(10_838.71);

    const fired = executeCommand(state, {
      commandKey: 'fire-s01', commandType: 'FIRE_WORKER',
      payload: { workerId: worker.workerId }, issuedAtGameMinute: state.gameMinute,
    });
    expect(fired.ok).toBe(true);
    expect(fired.state.workers.some((item) => item.workerId === worker.workerId)).toBe(false);
    const entries = fired.state.ledger.filter((item) => item.description.startsWith('Остаточний розрахунок'));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.amount).toBe(settlement);
    expect(fired.state.eventLog.filter((item) => item.includes('Звільнено'))).toHaveLength(1);

    expect(executeCommand(fired.state, {
      commandKey: 'fire-s01', commandType: 'FIRE_WORKER',
      payload: { workerId: worker.workerId }, issuedAtGameMinute: fired.state.gameMinute,
    }).code).toBe('IDEMPOTENT');
  });

  it('не створює розрахунок на перше число і перевіряє борг та зайнятість', () => {
    const state = createInitialState();
    state.workers = [makeWorker({ workerId: 'WORKER-S-01-1', specialtyId: 'S-01', grade: 3, monthlySalaryUah: 24000 })];
    const worker = state.workers[0]!;
    expect(finalSettlementUah(state, worker)).toBe(0);
    expect(checkFireWorker(state, worker.workerId)).toBeNull();

    state.payrollArrearsUah = 100;
    expect(checkFireWorker(state, worker.workerId)).toBe('PAYROLL_ARREARS_OUTSTANDING');

    const busy = createInitialState();
    busy.workers = [
      makeWorker({ workerId: 'WORKER-S-02-1', specialtyId: 'S-02', grade: 3, monthlySalaryUah: 24000 }),
      makeWorker({ workerId: 'WORKER-S-04-1', specialtyId: 'S-04', grade: 3, monthlySalaryUah: 24000 }),
    ];
    busy.machines = [
      { unitId: 'M-06-01', modelId: 'M-06', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
      { unitId: 'M-22-01', modelId: 'M-22', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    ];
    busy.activeTask = { taskId: 'h', kind: 'HARVEST', targetFieldId: 'FIELD-01', durationMinutes: 1, remainingMinutes: 1, machineUnitId: 'M-06-01' };
    expect(checkFireWorker(busy, 'WORKER-S-02-1')).toBe('WORKER_BUSY');
    busy.activeTask = { taskId: 'd', kind: 'DELIVERY', durationMinutes: 1, remainingMinutes: 1, batchId: 'B', quantityTons: 1, routeId: 'RT-01', salePriceUahPerTon: 1, truckUnitId: 'M-22-01', operationHours: 1 };
    expect(checkFireWorker(busy, 'WORKER-S-04-1')).toBe('WORKER_BUSY');
  });

  it('розраховує наступну виплату, зарплату й повторний найм', () => {
    expect(nextPayrollDate('2026-03-15')).toBe('2026-04-01');
    expect(nextPayrollDate('2026-12-31')).toBe('2027-01-01');
    expect(salaryForGrade('S-01', 3)).toBe(24000);

    const fired = createStaffedState();
    const worker = fired.workers.find((item) => item.specialtyId === 'S-01')!;
    const result = executeCommand(fired, { commandKey: 'fire-s01', commandType: 'FIRE_WORKER', payload: { workerId: worker.workerId }, issuedAtGameMinute: fired.gameMinute });
    expect(result.ok).toBe(true);
    const hired = executeCommand(result.state, { commandKey: 'hire-s01-new', commandType: 'HIRE_WORKER', payload: { specialtyId: 'S-01', grade: 3 }, issuedAtGameMinute: result.state.gameMinute });
    expect(hired.ok).toBe(true);
  });

  it('блокує сервіс зайнятої машини і веде щомісячну виплату після звільнення', () => {
    const state = createStaffedState();
    state.activeTask = { taskId: 'h', kind: 'HARVEST', targetFieldId: 'FIELD-01', durationMinutes: 1, remainingMinutes: 1, machineUnitId: 'M-06-01' };
    const service = executeCommand(state, { commandKey: 'service-busy', commandType: 'SERVICE_MACHINE', payload: { unitId: 'M-06-01', serviceType: 'REPAIR' }, issuedAtGameMinute: state.gameMinute });
    expect(service.code).toBe('MACHINE_BUSY');

    state.activeTask = null;
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    const fired = executeCommand(state, { commandKey: 'fire-payroll', commandType: 'FIRE_WORKER', payload: { workerId: worker.workerId }, issuedAtGameMinute: state.gameMinute });
    const advanced = executeCommand(fired.state, { commandKey: 'advance-april', commandType: 'ADVANCE_TIME', payload: { minutes: 24_480 }, issuedAtGameMinute: fired.state.gameMinute });
    expect(advanced.state.calendarDate).toBe('2026-04-01');
    const payrollEntry = advanced.state.ledger.find((item) => item.key === 'PAYROLL-2026-04');
    expect(payrollEntry?.amount).toBe(advanced.state.workers.reduce((sum, item) => sum + item.monthlySalaryUah, 0));
  });
});
