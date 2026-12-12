import { assumptions } from './config';
import { fieldLabel } from './fields';
import { quoteOperation } from './operations';
import { projectV41ForExecution, projectV41ToV39, mergeV39IntoV41 } from './saveV41Migration';
import { executeCommand } from './engine';
import { checkServiceMachineFor } from './fleet';
import type { Command, FieldTaskV40, OperationId, WorldStateV41 } from './types';

export function machineFieldTask(state: WorldStateV41, unitId: string): FieldTaskV40 | undefined {
  return state.activeTasks.find((task): task is FieldTaskV40 => task.kind !== 'DELIVERY'
    && task.executor === 'OWN' && (task.machineUnitIds?.includes(unitId) === true || task.machineUnitId === unitId));
}

export function taskOperation(task: FieldTaskV40): OperationId | null {
  return task.kind === 'SOWING' ? 'SOW' : task.kind === 'SOIL_ANALYSIS' || task.kind === 'PEST_SCOUT' ? null : task.kind;
}

export function addMachineFaultRisks(current: WorldStateV41): WorldStateV41 {
  const candidates = current.machines.filter((machine) => machine.fault
    && !current.riskEvents.some((risk) => risk.eventId === `fault:${machine.unitId}:${machine.fault!.sinceMinute}`));
  if (!candidates.length) return current;
  const state = structuredClone(current);
  for (const machine of candidates.sort((a, b) => a.fault!.sinceMinute - b.fault!.sinceMinute || a.unitId.localeCompare(b.unitId))) {
    const fault = machine.fault!;
    const day = Math.floor(state.gameMinute / 1440);
    if (state.riskEvents.filter((risk) => risk.resolvedOptionId === null).length >= assumptions.maxPendingRiskEvents
      || state.riskEvents.filter((risk) => Math.floor(risk.createdAtMinute / 1440) === day).length >= assumptions.maxNewRiskEventsPerDay) continue;
    const task = machineFieldTask(state, machine.unitId);
    const operation = task && taskOperation(task);
    const quote = task && operation ? quoteOperation(projectV41ForExecution(state), task.targetFieldId, operation,
      'CONTRACTOR', task.cropId, task.taskId) : null;
    state.riskEvents.push({
      eventId: `fault:${machine.unitId}:${fault.sinceMinute}`, kind: 'MACHINE_FAULT',
      createdAtMinute: state.gameMinute, deadlineMinute: state.gameMinute + assumptions.riskDecisionDeadlineDays * 1440,
      targetId: machine.unitId, severityPct: 0, resolvedOptionId: null, resolvedAtMinute: null,
      defaultOptionId: state.balance.UAH >= fault.repairCostUah ? 'repair' : 'wait',
      options: [
        { id: 'repair', label: `Ремонт своїми силами · ${fault.repairDays} діб`, costUah: fault.repairCostUah },
        ...(quote ? [{ id: 'contractor', label: 'Доробити підрядником', costUah: quote.feeUah }] : []),
        { id: 'wait', label: 'Зачекати', costUah: 0 },
      ],
    });
  }
  return state;
}

export function executeMachineServiceV41(
  current: WorldStateV41, command: Extract<Command, { commandType: 'SERVICE_MACHINE' }>,
) {
  const machine = current.machines.find((unit) => unit.unitId === command.payload.unitId);
  const busy = current.activeTasks.some((task) => task.kind === 'DELIVERY'
    ? task.truckUnitId === command.payload.unitId
    : task.machineUnitId === command.payload.unitId || task.machineUnitIds?.includes(command.payload.unitId));
  const code = checkServiceMachineFor(machine, busy, current.balance.UAH, command.payload.serviceType);
  if (code && !current.processedCommandKeys.includes(command.commandKey)) return { ok: false, code, state: current, events: [] as string[] };
  const result = executeCommand(projectV41ToV39(current), command);
  return { ...result, state: result.ok ? mergeV39IntoV41(current, result.state) : current };
}

export function continueMachineWorkWithContractor(current: WorldStateV41, unitId: string) {
  const reject = (code: string) => ({ ok: false, code, state: current, events: [] as string[] });
  const task = machineFieldTask(current, unitId);
  const operation = task && taskOperation(task);
  if (!task || !operation || task.remainingMinutes <= 0) return reject('FIELD_NOT_AVAILABLE');
  const quote = quoteOperation(projectV41ForExecution(current), task.targetFieldId, operation, 'CONTRACTOR', task.cropId, task.taskId);
  if (!quote.ok) return reject(quote.code ?? 'OPERATION_BLOCKED');
  const state = structuredClone(current);
  const active = state.activeTasks.find((entry): entry is FieldTaskV40 => entry.kind !== 'DELIVERY' && entry.taskId === task.taskId);
  const field = state.fields.find((entry) => entry.fieldId === task.targetFieldId);
  if (!active || !field) throw new Error('FIELD_TASK_NOT_FOUND');
  state.balance.UAH -= quote.feeUah;
  field.cycle.costs.SERVICES += quote.feeUah;
  const message = `${fieldLabel(state, field)} · решту роботи доробить підрядник.`;
  state.ledger.push({ key: `contractor:${task.taskId}:${state.gameMinute}`, minute: state.gameMinute,
    kind: 'EXPENSE', currency: 'UAH', amount: quote.feeUah, description: message, targetFieldId: field.fieldId });
  active.executor = 'CONTRACTOR';
  active.durationMinutes = quote.durationMinutes;
  active.remainingMinutes = quote.durationMinutes;
  active.operationHours = quote.hours;
  delete active.machineUnitIds;
  delete active.machineUnitId;
  delete active.operatorWorkerId;
  state.scheduledEvents = state.scheduledEvents.map((event) => event.kind === 'TASK_COMPLETION' && event.taskId === task.taskId
    ? { ...event, dueGameMinute: state.gameMinute + quote.durationMinutes } : event);
  return { ok: true, code: 'OK', state, events: [message] };
}
