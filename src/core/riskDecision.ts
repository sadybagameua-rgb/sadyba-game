import { getRisk } from '../data/catalog';
import { dateForGameMinute } from './calendar';
import { fieldLabel } from './fields';
import { dispatchV40 } from './dispatchV40';
import { mergeV40IntoV41, projectV41ToV40 } from './saveV41Migration';
import type { WorldStateV41 } from './types';
import { continueMachineWorkWithContractor, executeMachineServiceV41 } from './machineRisks';
import { continueWorkerWorkWithContractor } from './workerRisks';

export function applyRiskDecision(current: WorldStateV41, eventId: string, optionId: string) {
  const reject = (code: string) => ({ ok: false, code, state: current, events: [] as string[] });
  const risk = current.riskEvents.find((event) => event.eventId === eventId);
  if (!risk) return reject('RISK_NOT_FOUND');
  if (risk.resolvedOptionId !== null) return reject('RISK_ALREADY_RESOLVED');
  const option = risk.options.find((item) => item.id === optionId);
  if (!option) return reject('RISK_OPTION_NOT_FOUND');
  if (current.isPaused) return reject('GAME_PAUSED');
  if (current.balance.UAH < option.costUah) return reject('INSUFFICIENT_FUNDS');
  if (option.commands?.some((command) => command.commandType === 'ADVANCE_TIME')) return reject('RISK_OPTION_UNAVAILABLE');
  const field = current.fields.find((item) => item.fieldId === risk.targetId);
  if ((risk.kind === 'HAIL' || risk.kind === 'PEST') && !field) return reject('FIELD_NOT_FOUND');
  const machineDecision = risk.kind === 'MACHINE_FAULT' && ['repair', 'contractor', 'wait'].includes(optionId);
  const workerDecision = risk.kind === 'WORKER_ILL' && ['contractor', 'hire', 'wait'].includes(optionId);
  if (!option.commands?.length && option.id !== risk.defaultOptionId && !machineDecision && !workerDecision) return reject('RISK_OPTION_UNAVAILABLE');
  if (!option.commands?.length && option.costUah > 0 && !machineDecision && !workerDecision) return reject('RISK_OPTION_UNAVAILABLE');

  let state = structuredClone(current);
  const events: string[] = [];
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
    const result = dispatchV40(projectV41ToV40(state), command);
    if (!result.ok) return reject(result.code);
    state = mergeV40IntoV41(state, result.state);
    events.push(...result.events);
  }
  const target = state.fields.find((item) => item.fieldId === risk.targetId);
  if (target && (risk.kind === 'HAIL' || risk.kind === 'PEST')) {
    const foliar = risk.kind === 'HAIL' && option.commands?.some((command) => command.commandType === 'FERTILIZE_FIELD');
    const loss = risk.severityPct * (foliar ? getRisk('HAIL').foliarLossMultiplier.value : 1);
    target.riskLossPct = Math.min(90, target.riskLossPct + Math.max(0, loss));
  }
  const resolved = state.riskEvents.find((event) => event.eventId === eventId)!;
  resolved.resolvedOptionId = optionId;
  resolved.resolvedAtMinute = state.gameMinute;
  const message = `${target ? `${fieldLabel(state, target)} · ` : ''}Рішення: ${option.label}.`;
  const minute = state.gameMinute % 1440;
  state.eventLog.push(`${dateForGameMinute(state.gameMinute)} ${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')} — ${message}`);
  events.push(message);
  const unresolved = state.riskEvents.filter((event) => event.resolvedOptionId === null);
  const resolvedEvents = state.riskEvents.filter((event) => event.resolvedOptionId !== null).slice(-60);
  state.riskEvents = [...unresolved, ...resolvedEvents].sort((a, b) => a.createdAtMinute - b.createdAtMinute || a.eventId.localeCompare(b.eventId));
  return { ok: true, code: 'OK', state, events };
}
