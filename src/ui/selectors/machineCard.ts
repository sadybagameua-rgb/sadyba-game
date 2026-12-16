import { fieldLabel } from '../../core/fields';
import { machineFieldTask, taskOperation } from '../../core/machineRisks';
import { machineRepairReadyMinute } from '../../core/machineWork';
import { quoteOperation } from '../../core/operations';
import { projectV41ForExecution } from '../../core/saveV41Migration';
import type { WorldState, WorldStateV41 } from '../../core/types';
import { getMachine, getOperation } from '../../data/catalog';
import type { FleetUnitView } from './fleet';

export function selectMachineCard(state: WorldState, unit: FleetUnitView, current?: WorldStateV41) {
  const machine = state.machines.find((item) => item.unitId === unit.unitId);
  if (!machine) return null;
  const task = current ? machineFieldTask(current, machine.unitId) : undefined;
  const operation = task && taskOperation(task);
  const field = current && task ? current.fields.find((item) => item.fieldId === task.targetFieldId) : undefined;
  const implement = current && task ? current.machines.find((item) => item.unitId !== machine.unitId
    && task.machineUnitIds?.includes(item.unitId) && getMachine(item.modelId).workRateHaPerHour !== undefined) : undefined;
  const fuelRate = getMachine(machine.modelId).fuelLitersPerHour;
  const risk = current?.riskEvents.find((item) =>
    item.kind === 'MACHINE_FAULT' && item.targetId === machine.unitId && item.resolvedOptionId === null);
  const quote = current && task && operation && risk ? quoteOperation(projectV41ForExecution(current), task.targetFieldId,
    operation, 'CONTRACTOR', task.cropId, task.taskId) : null;
  return {
    machine,
    status: unit.status,
    statusText: unit.statusText,
    repairReadyMinute: machineRepairReadyMinute(machine),
    fuelHours: fuelRate ? state.fuelStockLiters / fuelRate : null,
    risk,
    quote,
    work: current && task ? {
      operationName: operation ? getOperation(operation).name : 'Робота',
      fieldName: field ? fieldLabel(current, field) : null,
      rate: implement ? getMachine(implement.modelId).workRateHaPerHour ?? null : null,
      remainingMinutes: task.remainingMinutes,
      endMinute: current.gameMinute + task.remainingMinutes,
      progressPct: Math.round((1 - task.remainingMinutes / task.durationMinutes) * 100),
    } : null,
  };
}
