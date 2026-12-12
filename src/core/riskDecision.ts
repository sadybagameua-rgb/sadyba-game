import { getRisk } from '../data/catalog';
import { dateForGameMinute } from './calendar';
import { fieldLabel } from './fields';
import { dispatchV40 } from './dispatchV40';
import { mergeV40IntoV41, projectV41ForExecution } from './saveV41Migration';
import type { WorldStateV41 } from './types';
import { continueMachineWorkWithContractor, executeMachineServiceV41 } from './machineRisks';
import { continueWorkerWorkWithContractor } from './workerRisks';
import { fieldRiskPlan, pestData } from './riskChoices';

export function applyRiskDecision(current: WorldStateV41, eventId: string, optionId: string) {
  const reject = (code: string) => ({ ok: false, code, state: current, events: [] as string[] });
  const risk = current.riskEvents.find((event) => event.eventId === eventId);
  if (!risk) return reject('RISK_NOT_FOUND');
  if (risk.resolvedOptionId !== null) return reject('RISK_ALREADY_RESOLVED');
  let option = risk.options.find((item) => item.id === optionId);
  if (!option) return reject('RISK_OPTION_NOT_FOUND');
  if (current.isPaused) return reject('GAME_PAUSED');
  if (option.commands?.some((command) => command.commandType === 'ADVANCE_TIME')) return reject('RISK_OPTION_UNAVAILABLE');
  const field = current.fields.find((item) => item.fieldId === risk.targetId);
  if ((risk.kind === 'HAIL' || risk.kind === 'PEST') && !field) return reject('FIELD_NOT_FOUND');
  const machineDecision = risk.kind === 'MACHINE_FAULT' && ['repair', 'contractor', 'wait'].includes(optionId);
  const workerDecision = risk.kind === 'WORKER_ILL' && ['contractor', 'hire', 'wait'].includes(optionId);
  const newsDecision = risk.kind === 'MARKET_NEWS' && ['sell', 'alert', 'ignore'].includes(optionId);
  const scoutDecision = risk.kind === 'PEST' && optionId === 'scout';
  const fieldDecision = (risk.kind === 'HAIL' && ['replant', 'foliar'].includes(optionId))
    || (risk.kind === 'PEST' && optionId === 'spray');
  if (fieldDecision && risk.kind === 'PEST') {
    if (!field?.cropId || !pestData(current, risk).scouted) return reject('RISK_SCOUT_REQUIRED');
    if (risk.severityPct <= 0) return reject('PEST_BELOW_THRESHOLD');
  }
  const plan = fieldDecision ? fieldRiskPlan(current, risk, optionId) : null;
  if (plan?.code) return reject(plan.code);
  if (plan) option = { ...option, commands: plan.commands, costUah: plan.costUah };
  if (current.balance.UAH < option.costUah) return reject('INSUFFICIENT_FUNDS');
  if (!option.commands?.length && option.id !== risk.defaultOptionId && !machineDecision && !workerDecision && !newsDecision && !scoutDecision) return reject('RISK_OPTION_UNAVAILABLE');
  if (!option.commands?.length && option.costUah > 0 && !machineDecision && !workerDecision) return reject('RISK_OPTION_UNAVAILABLE');

  let state = plan?.state ?? structuredClone(current);
  const events: string[] = [];
  if (scoutDecision) {
    if (!field?.cropId || field.stage !== 'GROWING') return reject('FIELD_NOT_AVAILABLE');
    if (pestData(current, risk).scouted) return reject('RISK_ALREADY_SCOUTED');
    if (current.activeTasks.some((task) => task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId)) return reject('FIELD_BUSY');
    const duration = pestData(current, risk).data.scoutingMinutes.value;
    const taskId = `scout:${eventId}`;
    state.activeTasks.push({ taskId, kind: 'PEST_SCOUT', targetFieldId: field.fieldId,
      durationMinutes: duration, remainingMinutes: duration, executor: 'CONTRACTOR' });
    const sequence = state.nextScheduledEventSequence++;
    state.scheduledEvents.push({ eventId: `EVENT-${sequence}-${taskId}`, dueGameMinute: state.gameMinute + duration,
      priority: 1, sequence, kind: 'TASK_COMPLETION', taskId });
    state.scheduledEvents.sort((a, b) => a.dueGameMinute - b.dueGameMinute || a.priority - b.priority || a.sequence - b.sequence);
    const message = `${fieldLabel(state, field)} · розпочато безоплатний огляд шкідників, 2 год.`;
    state.eventLog.push(`${dateForGameMinute(state.gameMinute)} — ${message}`);
    return { ok: true, code: 'OK', state, events: [message] };
  }
  if (workerDecision && optionId === 'contractor') {
    if (!risk.targetId) return reject('WORKER_NOT_FOUND');
    const result = continueWorkerWorkWithContractor(state, risk.targetId);
    if (!result.ok) return reject(result.code);
    state = result.state;
    events.push(...result.events);
  }
  if (machineDecision && optionId !== 'wait') {
    if (!risk.targetId) return reject('MACHINE_NOT_FOUND');
    const result = optionId === 'repair' ? executeMachineServiceV41(state, {
      commandKey: `risk-repair:${eventId}`, commandType: 'SERVICE_MACHINE',
      payload: { unitId: risk.targetId, serviceType: 'REPAIR' }, issuedAtGameMinute: state.gameMinute,
    }) : continueMachineWorkWithContractor(state, risk.targetId);
    if (!result.ok) return reject(result.code);
    state = result.state;
    events.push(...result.events);
  }
  for (const command of option.commands ?? []) {
    const result = dispatchV40(projectV41ForExecution(state), command);
    if (!result.ok) return reject(result.code);
    state = mergeV40IntoV41(state, result.state);
    events.push(...result.events);
  }
  const target = state.fields.find((item) => item.fieldId === risk.targetId);
  let appliedLoss = 0;
  if (target && target.cycle.openedAtMinute <= risk.createdAtMinute && (risk.kind === 'HAIL' || risk.kind === 'PEST')) {
    const foliar = risk.kind === 'HAIL' && option.commands?.some((command) => command.commandType === 'FERTILIZE_FIELD');
    appliedLoss = optionId === 'replant' || optionId === 'spray' ? 0
      : risk.severityPct * (foliar ? getRisk('HAIL').foliarLossMultiplier.value : 1);
    target.riskLossPct = Math.min(90, target.riskLossPct + Math.max(0, appliedLoss));
  }
  const resolved = state.riskEvents.find((event) => event.eventId === eventId)!;
  resolved.resolvedOptionId = optionId;
  resolved.resolvedAtMinute = state.gameMinute;
  const message = `${target ? `${fieldLabel(state, target)} · ` : ''}Рішення: ${option.label}.${appliedLoss > 0 ? ` Ризики −${appliedLoss.toLocaleString('uk-UA')} %.` : ''}`;
  const minute = state.gameMinute % 1440;
  state.eventLog.push(`${dateForGameMinute(state.gameMinute)} ${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')} — ${message}`);
  events.push(message);
  const unresolved = state.riskEvents.filter((event) => event.resolvedOptionId === null);
  const resolvedEvents = state.riskEvents.filter((event) => event.resolvedOptionId !== null).slice(-60);
  state.riskEvents = [...unresolved, ...resolvedEvents].sort((a, b) => a.createdAtMinute - b.createdAtMinute || a.eventId.localeCompare(b.eventId));
  return { ok: true, code: 'OK', state, events };
}
