import { describe, expect, it } from 'vitest';
import { makeWorker } from '../testUtils/workerFixture';
import { machineryCatalog, getMachine } from '../data/catalog';
import { createInitialState } from './initialState';
import { busyMachineUnitIds, busyWorkerIds, canHitch, checkBuyMachine, impliedWorkSpeedKph, machineKind } from './fleet';
import { checkHireWorker } from './staffing';
import { executeCommand } from './engine';
import { assumptions } from './config';

describe('fleet core', () => {
  it('виводить швидкість лише за відомою шириною й продуктивністю', () => {
    expect(impliedWorkSpeedKph(getMachine('M-13'))).toBe(9.2);
    expect(impliedWorkSpeedKph(getMachine('M-14'))).toBe(8);
    expect(impliedWorkSpeedKph(getMachine('M-15'))).toBe(8);
    expect(impliedWorkSpeedKph(getMachine('M-17'))).toBe(4.6);
    expect(impliedWorkSpeedKph(getMachine('M-11'))).toBeNull();
    expect(impliedWorkSpeedKph(getMachine('M-02'))).toBeNull();
  });
  it('узгоджує найм і купівлю з рушієм без сезонного шлюзу', () => {
    for (const balance of [0, assumptions.startBalanceUah, 10_000_000]) {
      const state = createInitialState();
      state.balance.UAH = balance;
      const buy = executeCommand(state, { commandKey: 'buy', commandType: 'BUY_MACHINE', payload: { machineId: 'M-01' }, issuedAtGameMinute: state.gameMinute });
      const hire = executeCommand(state, { commandKey: 'hire', commandType: 'HIRE_WORKER', payload: { specialtyId: 'S-01', grade: 3 }, issuedAtGameMinute: state.gameMinute });
      expect(buy.code).toBe(checkBuyMachine(state, 'M-01') ?? 'OK');
      expect(hire.code).toBe(checkHireWorker(state, 'S-01', 3) ?? 'OK');
    }
  });
  it('розподіляє всі 30 машин за видами', () => {
    const counts = { tractor: 0, harvester: 0, implement: 0, truck: 0, loader: 0, other: 0 };
    for (const machine of machineryCatalog) counts[machineKind(machine)] += 1;
    expect(counts).toEqual({ tractor: 5, harvester: 5, implement: 11, truck: 5, loader: 2, other: 2 });
  });

  it('перевіряє сумісність агрегатів', () => {
    expect(canHitch(getMachine('M-02'), getMachine('M-17'))).toBe(true);
    expect(canHitch(getMachine('M-02'), getMachine('M-11'))).toBe(false);
    expect(canHitch(getMachine('M-03'), getMachine('M-12'))).toBe(false);
    expect(canHitch(getMachine('M-04'), getMachine('M-12'))).toBe(true);
  });

  it('визначає зайняті машини й працівників', () => {
    const state = createInitialState();
    state.machines = [
      { unitId: 'M-06-01', modelId: 'M-06', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
      { unitId: 'M-22-01', modelId: 'M-22', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    ];
    state.workers = [
      makeWorker({ workerId: 'WORKER-S-02-1', specialtyId: 'S-02', grade: 3, monthlySalaryUah: 24000 }),
      makeWorker({ workerId: 'WORKER-S-04-1', specialtyId: 'S-04', grade: 3, monthlySalaryUah: 24000 }),
    ];
    state.activeTask = {
      taskId: 'harvest', kind: 'HARVEST', targetFieldId: 'FIELD-01', durationMinutes: 2880,
      remainingMinutes: 2880, machineUnitId: 'M-06-01',
    };
    expect([...busyMachineUnitIds(state)]).toEqual(['M-06-01']);
    expect([...busyWorkerIds(state)]).toEqual(['WORKER-S-02-1']);
    state.activeTask = {
      taskId: 'delivery', kind: 'DELIVERY', durationMinutes: 60, remainingMinutes: 60,
      batchId: 'B-1', quantityTons: 1, routeId: 'RT-01', salePriceUahPerTon: 1,
      truckUnitId: 'M-22-01', operationHours: 1,
    };
    expect([...busyMachineUnitIds(state)]).toEqual(['M-22-01']);
    expect([...busyWorkerIds(state)]).toEqual(['WORKER-S-04-1']);
  });
});
