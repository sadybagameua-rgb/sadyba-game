import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { migrateToV41, projectV41ToV39 } from '../../core/saveV41Migration';
import { selectFleet } from './fleet';
import { selectMachineCard } from './machineCard';

describe('картка машини', () => {
  it('показує запас ходу, поточну роботу та стан ремонту', () => {
    const state = migrateToV41(createInitialStateV40());
    state.fuelStockLiters = 140;
    state.machines = [
      { unitId: 'tractor', modelId: 'M-01', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0, fault: null },
      { unitId: 'disc', modelId: 'M-19', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0, fault: null },
    ];
    const card = () => {
      const projected = projectV41ToV39(state);
      const tractor = selectFleet(projected, state).units.find((unit) => unit.unitId === 'tractor');
      if (!tractor) throw new Error('TRACTOR_MISSING');
      return selectMachineCard(projected, tractor, state);
    };
    expect(card()).toMatchObject({ status: 'idle', statusText: 'Вільний', fuelHours: 14, work: null });
    state.activeTasks.push({
      taskId: 'disc-task', kind: 'DISC', targetFieldId: 'FIELD-01', executor: 'OWN',
      durationMinutes: 600, remainingMinutes: 300, machineUnitIds: ['tractor', 'disc'],
    });
    expect(card()).toMatchObject({
      status: 'working', statusText: 'Працює',
      work: { operationName: 'Дискування', fieldName: 'Поле старту', rate: 1.4, progressPct: 50, endMinute: 300 },
    });
    state.activeTasks = [];
    state.machines[0]!.fault = { sinceMinute: 0, repairDays: 2, repairCostUah: 1000, taskId: 'repair', repairStartedAtMinute: 0 };
    expect(card()).toMatchObject({ status: 'broken', statusText: 'У ремонті', repairReadyMinute: 2880 });
  });
});
