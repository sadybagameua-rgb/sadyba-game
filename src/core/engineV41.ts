import { MARKET_IDS } from '../data/catalog';
import type { CommandV40, CommandV41, WorldStateV41 } from './types';
import { applyRiskDecision } from './riskDecision';
import { advanceV40Time } from './engineV40';
import { addMachineFaultRisks } from './machineRisks';
import { addWorkerIllnessRisks } from './workerRisks';
import { stepMarketSignals, checkPriceAlerts } from './marketSignals';
import { addDailyRisks, resolveExpiredRisks } from './risks';
import { mergeV40IntoV41, projectV41ForExecution } from './saveV41Migration';
import { executeLogisticsCommand, isLogisticsCommand, nextLogisticsMinute, stepLogistics } from './logistics';

type StageOCommand = Exclude<CommandV41, { commandType: CommandV40['commandType'] }>;

export interface CommandResultV41 {
  ok: boolean;
  code: string;
  state: WorldStateV41;
  events: string[];
}

export function executeV41TimeCommand(current: WorldStateV41, command: Extract<CommandV40, { commandType: 'ADVANCE_TIME' }>): CommandResultV41 {
  if (current.processedCommandKeys.includes(command.commandKey)) return { ok: true, code: 'IDEMPOTENT', state: current, events: [] };
  if (!Number.isFinite(command.payload.minutes) || command.payload.minutes <= 0) {
    const result = advanceV40Time(projectV41ForExecution(current), command.payload.minutes);
    return { ...result, state: current };
  }
  let state = current;
  const events: string[] = [];
  const target = current.gameMinute + command.payload.minutes;
  while (state.gameMinute < target) {
    state = resolveExpiredRisks(state, state.gameMinute);
    const nextDay = (Math.floor(state.gameMinute / 1440) + 1) * 1440;
    const deadline = Math.min(...state.riskEvents.filter((risk) => risk.resolvedOptionId === null
      && risk.deadlineMinute !== null && risk.deadlineMinute > state.gameMinute).map((risk) => risk.deadlineMinute!));
    // Логістика обробляє події з точними хвилинами всередині кроку; межа кроку — лише кінець роботи, після якої треба повернутися (сітка 15 хв).
    const logisticsDue = nextLogisticsMinute(state);
    const logisticsMinute = Number.isFinite(logisticsDue) ? state.gameMinute + Math.max(15, Math.ceil((logisticsDue - state.gameMinute) / 15) * 15) : Infinity;
    const previousMinute = state.gameMinute;
    const result = advanceV40Time(projectV41ForExecution(state),
      Math.min(target, nextDay, deadline, logisticsMinute) - state.gameMinute);
    if (!result.ok) return { ...result, state: current, events: [] };
    if (result.state.gameMinute <= state.gameMinute) throw new Error('TIME_ADVANCE_STALLED');
    state = addMachineFaultRisks(mergeV40IntoV41(state, result.state));
    events.push(...result.events);
    if (state.logistics) {
      state = { ...state, logistics: structuredClone(state.logistics), machines: structuredClone(state.machines),
        balance: { ...state.balance }, ledger: [...state.ledger], processedCommandKeys: [...state.processedCommandKeys], eventLog: [...state.eventLog] };
      events.push(...stepLogistics(state));
    }
    state = resolveExpiredRisks(state, state.gameMinute);
    if (state.gameMinute === nextDay) {
      const before = state.eventLog.length;
      state = stepMarketSignals(state, previousMinute, false);
      state = addWorkerIllnessRisks(state, Math.floor(state.gameMinute / 1440));
      state = addDailyRisks(state, Math.floor(state.gameMinute / 1440));
      state = checkPriceAlerts(state);
      events.push(...state.eventLog.slice(before));
    }
  }
  state.processedCommandKeys.push(command.commandKey);
  return { ok: true, code: 'OK', state, events };
}

export function executeV41Command(current: WorldStateV41, command: StageOCommand): CommandResultV41 {
  const reject = (code: string): CommandResultV41 => ({ ok: false, code, state: current, events: [] });
  if (isLogisticsCommand(command)) return executeLogisticsCommand(current, command);
  if (current.processedCommandKeys.includes(command.commandKey)) {
    return { ok: true, code: 'IDEMPOTENT', state: current, events: [] };
  }

  const state = structuredClone(current);
  switch (command.commandType) {
    case 'SET_PRICE_ALERT': {
      const { marketId, targetUahPerTon, direction } = command.payload;
      if (!MARKET_IDS.some((id) => id === marketId)
        || !Number.isFinite(targetUahPerTon) || targetUahPerTon <= 0
        || (direction !== 'ABOVE' && direction !== 'BELOW')) return reject('INVALID_PRICE_ALERT');
      const index = state.priceAlerts.findIndex((alert) => alert.marketId === marketId);
      if (index < 0 && state.priceAlerts.length >= 10) return reject('PRICE_ALERT_LIMIT');
      const alert = { marketId, targetUahPerTon, direction, createdAtMinute: state.gameMinute };
      if (index < 0) state.priceAlerts.push(alert);
      else state.priceAlerts[index] = alert;
      break;
    }
    case 'CLEAR_PRICE_ALERT': {
      const index = state.priceAlerts.findIndex((alert) => alert.marketId === command.payload.marketId);
      if (index < 0) return reject('PRICE_ALERT_NOT_FOUND');
      state.priceAlerts.splice(index, 1);
      break;
    }
    case 'WEEKLY_SUMMARY_SEEN': {
      const { weekIndex } = command.payload;
      if (!Number.isInteger(weekIndex) || weekIndex < state.weeklySummary.lastWeekIndex
        || weekIndex > Math.floor(state.gameMinute / (7 * 1440))) return reject('INVALID_WEEKLY_SUMMARY');
      state.weeklySummary.lastWeekIndex = weekIndex;
      break;
    }
    case 'RETURN_REPORT_SEEN':
      if (state.pendingReturnReport === null) return reject('RETURN_REPORT_NOT_FOUND');
      state.pendingReturnReport = null;
      break;
    case 'RESOLVE_RISK': {
      const result = applyRiskDecision(current, command.payload.eventId, command.payload.optionId);
      if (!result.ok) return result;
      result.state.processedCommandKeys.push(command.commandKey);
      return result;
    }
  }
  state.processedCommandKeys.push(command.commandKey);
  return { ok: true, code: 'OK', state, events: [] };
}
