import type { FieldTask, SpecialtyId, WorldState } from '../../core/types';
import { getMachine, getSpecialty } from '../../data/catalog';
import { taskDone } from './taskProgress';
import { activeFieldMachineTask } from '../fieldConstants';
import { workerIdentity } from './workerIdentity';

export interface FieldMachineCard {
  machineUnitId: string;
  modelName: string | null;
  operator: string | null;
  fuelPct: null;
  action: FieldTask['kind'];
  completedHa: number;
  areaHa: number;
  remainingMinutes: number;
  progressPct: number;
}

export function selectFieldMachines(state: WorldState, fieldId: string): FieldMachineCard[] {
  const task = activeFieldMachineTask(state, fieldId);
  if (!task || !task.machineUnitId) return [];
  const machine = state.machines.find((item) => item.unitId === task.machineUnitId);
  const done = taskDone(task);
  const machineName = machine ? getMachine(machine.modelId).name : null;
  const operator = machine ? (() => {
    const specialtyId = getMachine(machine.modelId).specialtyId as SpecialtyId;
    const worker = state.workers.find((item) => item.specialtyId === specialtyId);
    if (!worker) return null;
    return `${workerIdentity(state.seed, worker).fullName} · ${getSpecialty(specialtyId).name} · розряд ${worker.grade}`;
  })() : null;
  return [{
    machineUnitId: task.machineUnitId,
    modelName: machineName,
    operator,
    fuelPct: null,
    action: task.kind,
    completedHa: state.field.areaHa * done,
    areaHa: state.field.areaHa,
    remainingMinutes: task.remainingMinutes,
    progressPct: Math.round(done * 100),
  }];
}
