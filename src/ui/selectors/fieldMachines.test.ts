import { describe, expect, it } from 'vitest';
import { makeWorker } from '../../testUtils/workerFixture';
import { createInitialState } from '../../core/initialState';
import type { FieldTask, WorldState } from '../../core/types';
import { getMachine } from '../../data/catalog';
import { selectFieldMachines } from './fieldMachines';
import { workerIdentity } from './workerIdentity';

function fixture(): WorldState {
  const state = createInitialState();
  state.machines.push({ unitId: 'unit', modelId: 'M-06', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 });
  state.workers.push(makeWorker({ workerId: 'worker-s02', specialtyId: 'S-02', grade: 3, monthlySalaryUah: 24000 }));
  state.activeTask = {
    taskId: 'task', kind: 'HARVEST', targetFieldId: 'FIELD-01',
    durationMinutes: 100, remainingMinutes: 42, machineUnitId: 'unit',
  };
  return state;
}

describe('техніка на полі', () => {
  it('показує дані активної машини з каталогу й задачі', () => {
    const state = fixture();
    expect(selectFieldMachines(state, 'FIELD-01')).toEqual([{
      machineUnitId: 'unit', modelName: getMachine('M-06').name, operator: `${workerIdentity(state.seed, state.workers[0]!).fullName} · Комбайнер зернозбирального комбайна · розряд 3`, fuelPct: null,
      action: 'HARVEST', areaHa: state.field.areaHa, completedHa: expect.closeTo(state.field.areaHa * 0.58),
      remainingMinutes: 42, progressPct: 58,
    }]);
  });

  it('не показує підрядника, інше поле або відсутню задачу', () => {
    const state = fixture();
    expect(selectFieldMachines(state, 'FIELD-02')).toEqual([]);
    delete (state.activeTask as FieldTask).machineUnitId;
    expect(selectFieldMachines(state, 'FIELD-01')).toEqual([]);
    state.activeTask = null;
    expect(selectFieldMachines(state, 'FIELD-01')).toEqual([]);
  });

  it('не вигадує модель, якщо агрегат відсутній у парку', () => {
    const state = fixture();
    state.machines = [];
    expect(selectFieldMachines(state, 'FIELD-01')[0]?.modelName).toBeNull();
  });
});
