import { MARKET_IDS } from '../data/catalog';
import type { CommandV40, CommandV41, WorldStateV41 } from './types';

type StageOCommand = Exclude<CommandV41, { commandType: CommandV40['commandType'] }>;

export interface CommandResultV41 {
  ok: boolean;
  code: string;
  state: WorldStateV41;
  events: string[];
}

export function executeV41Command(current: WorldStateV41, command: StageOCommand): CommandResultV41 {
  const reject = (code: string): CommandResultV41 => ({ ok: false, code, state: current, events: [] });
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
      const risk = state.riskEvents.find((event) => event.eventId === command.payload.eventId);
      if (!risk) return reject('RISK_NOT_FOUND');
      if (risk.resolvedOptionId !== null) return reject('RISK_ALREADY_RESOLVED');
      if (!risk.options.some((option) => option.id === command.payload.optionId)) return reject('RISK_OPTION_NOT_FOUND');
      return reject('RISK_RESOLUTION_UNAVAILABLE');
    }
  }
  state.processedCommandKeys.push(command.commandKey);
  return { ok: true, code: 'OK', state, events: [] };
}
