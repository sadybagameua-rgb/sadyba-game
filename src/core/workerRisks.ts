import { getRisk, getSpecialty } from '../data/catalog';
import { assumptions } from './config';
import { dateForGameMinute } from './calendar';
import { uniform01 } from './random';
import { quoteOperation } from './operations';
import { continueMachineWorkWithContractor, taskOperation } from './machineRisks';
import { projectV41ForExecution, projectV41ToV39, mergeV39IntoV41 } from './saveV41Migration';
import { executeCommand } from './engine';
import type { Command, FieldTaskV40, WorldStateV41 } from './types';

export function workerFieldTasks(state: WorldStateV41, workerId: string): FieldTaskV40[] {
  return state.activeTasks.filter((task): task is FieldTaskV40 => task.kind !== 'DELIVERY'
    && task.executor === 'OWN' && task.operatorWorkerId === workerId);
}

export function addWorkerIllnessRisks(current: WorldStateV41, dayIndex: number): WorldStateV41 {
  const state = structuredClone(current);
  const definition = getRisk('WORKER_ILL');
  for (const worker of [...state.workers].sort((a, b) => a.workerId.localeCompare(b.workerId))) {
    if (state.riskEvents.filter((risk) => risk.resolvedOptionId === null).length >= assumptions.maxPendingRiskEvents
      || state.riskEvents.filter((risk) => Math.floor(risk.createdAtMinute / 1440) === dayIndex).length
        >= assumptions.maxNewRiskEventsPerDay) break;
    if (worker.sickUntilMinute && worker.sickUntilMinute > state.gameMinute) continue;
    if (uniform01(`${state.seed}:ill:${worker.workerId}:${dayIndex}`) >= definition.dailyChance.value) continue;
    const [min, max] = definition.sickDays.value;
    const days = min + Math.floor(uniform01(`${state.seed}:sick-days:${worker.workerId}:${dayIndex}`) * (max - min + 1));
    worker.sickStartedAtMinute = state.gameMinute;
    worker.sickUntilMinute = state.gameMinute + days * 1440;
    const tasks = workerFieldTasks(state, worker.workerId);
    const quotes = tasks.map((task) => {
      const operation = taskOperation(task);
      return operation ? quoteOperation(projectV41ForExecution(state), task.targetFieldId,
        operation, 'CONTRACTOR', task.cropId, task.taskId) : null;
    });
    state.riskEvents.push({
      eventId: `ill:${worker.workerId}:${dayIndex}`, kind: 'WORKER_ILL',
      createdAtMinute: state.gameMinute, deadlineMinute: state.gameMinute + assumptions.riskDecisionDeadlineDays * 1440,
      targetId: worker.workerId, severityPct: 0, defaultOptionId: 'wait',
      resolvedOptionId: null, resolvedAtMinute: null,
      options: [
        ...(quotes.length && quotes.every((quote) => quote !== null)
          ? [{ id: 'contractor', label: 'Роботи поля — підрядником',
            costUah: quotes.reduce((sum, quote) => sum + (quote?.feeUah ?? 0), 0) }] : []),
        { id: 'hire', label: 'Найняти заміну', costUah: 0 },
        { id: 'wait', label: 'Чекати', costUah: 0 },
      ],
    });
    state.eventLog.push(`${dateForGameMinute(state.gameMinute)} — Лікарняний: ${getSpecialty(worker.specialtyId).name}, ${days} діб. Роботи оператора призупинено.`);
  }
  return state;
}

export function continueWorkerWorkWithContractor(current: WorldStateV41, workerId: string) {
  const tasks = workerFieldTasks(current, workerId);
  if (!tasks.length) return { ok: false, code: 'FIELD_NOT_AVAILABLE', state: current, events: [] as string[] };
  let state = current;
  const events: string[] = [];
  for (const task of tasks) {
    const unitId = task.machineUnitIds?.[0] ?? task.machineUnitId;
    if (!unitId) throw new Error(`OPERATION_MACHINE_MISSING:${task.taskId}`);
    const result = continueMachineWorkWithContractor(state, unitId);
    if (!result.ok) return { ...result, state: current, events: [] };
    state = result.state;
    events.push(...result.events);
  }

  return { ok: true, code: 'OK', state, events };
}

export function executeWorkerHireV41(current: WorldStateV41, command: Extract<Command, { commandType: 'HIRE_WORKER' }>) {
  const result = executeCommand(projectV41ToV39(current), command);
  if (!result.ok) return { ...result, state: current };
  const state = mergeV39IntoV41(current, result.state);
  const hired = state.workers.find((worker) => !current.workers.some((previous) => previous.workerId === worker.workerId));
  if (hired) {
    for (const worker of current.workers.filter((worker) => worker.specialtyId === hired.specialtyId
      && worker.sickUntilMinute !== null && worker.sickUntilMinute > state.gameMinute)) {
      for (const task of workerFieldTasks(state, worker.workerId)) task.operatorWorkerId = hired.workerId;
    }
  }
  return { ...result, state };
}
