import type { FieldTask, WorldState } from '../../core/types';
import { getMachine } from '../../data/catalog';
import { taskDone } from './taskProgress';

export interface FieldMachineCard {
  machineUnitId: string;
  modelName: string | null;
  operator: null;
  fuelPct: null;
  action: FieldTask['kind'];
  completedHa: number;
  areaHa: number;
  remainingMinutes: number;
  progressPct: number;
}

export function selectFieldMachines(state: WorldState, fieldId: string): FieldMachineCard[] {
  const task = state.activeTask;
  if (!task || task.kind === 'DELIVERY' || task.targetFieldId !== fieldId
    || state.field.fieldId !== fieldId || !task.machineUnitId) return [];
  const machine = state.machines.find((item) => item.unitId === task.machineUnitId);
  const done = taskDone(task);
  return [{
    machineUnitId: task.machineUnitId,
    modelName: machine ? getMachine(machine.modelId).name : null,
    operator: null,
    fuelPct: null,
    action: task.kind,
    completedHa: state.field.areaHa * done,
    areaHa: state.field.areaHa,
    remainingMinutes: task.remainingMinutes,
    progressPct: Math.round(done * 100),
  }];
}
