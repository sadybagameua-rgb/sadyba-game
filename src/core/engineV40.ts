import { getInput } from '../data/catalog';
import { assumptions } from './config';
import { dateForGameMinute } from './calendar';
import { applyCropDay } from './agronomy';
import { getField } from './fields';
import { fieldRentUah } from './lease';
import { weatherForDate } from './weather';
import type { CommandV40, FieldTaskV40, InputId, WorldStateV40 } from './types';

type SetupCommand = Extract<CommandV40, {
  commandType: 'BUY_INPUT' | 'RENT_FIELD' | 'ANALYZE_SOIL' | 'ADVISER_SET' | 'ADVISER_TIP_SEEN'
}>;

export interface CommandResultV40 {
  ok: boolean;
  code: string;
  state: WorldStateV40;
  events: string[];
}

function recordWorldEvent(state: WorldStateV40, message: string): void {
  const minuteOfDay = state.gameMinute % 1440;
  const time = `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;
  state.eventLog.push(`${state.calendarDate} ${time} — ${message}`);
}

function rejectV40(state: WorldStateV40, code: string): CommandResultV40 {
  return { ok: false, code, state, events: [] };
}

export function consumeInput(state: WorldStateV40, inputId: InputId, quantity: number): number {
  const stock = state.inputs[inputId];
  if (!Number.isFinite(quantity) || quantity <= 0 || stock.quantity < quantity) {
    throw new Error('INSUFFICIENT_INPUT');
  }
  const cost = Number((stock.valueUah * quantity / stock.quantity).toFixed(2));
  stock.quantity = Number((stock.quantity - quantity).toFixed(3));
  stock.valueUah = Number(Math.max(0, stock.valueUah - cost).toFixed(2));
  if (stock.quantity === 0) stock.valueUah = 0;
  return cost;
}

export function executeV40SetupCommand(
  current: WorldStateV40,
  command: SetupCommand,
): CommandResultV40 {
  if (current.processedCommandKeys.includes(command.commandKey)) {
    return { ok: true, code: 'IDEMPOTENT', state: current, events: [] };
  }
  if (current.isPaused) return rejectV40(current, 'GAME_PAUSED');
  const state = structuredClone(current);
  state.processedCommandKeys.push(command.commandKey);
  let event: string;

  if (command.commandType === 'BUY_INPUT') {
    const input = getInput(command.payload.inputId);
    const { quantity } = command.payload;
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity % input.packUnits !== 0) {
      return rejectV40(current, 'INVALID_QUANTITY');
    }
    const cost = Math.ceil(quantity * input.priceUahPerUnit);
    if (state.balance.UAH < cost) return rejectV40(current, 'INSUFFICIENT_FUNDS');
    state.balance.UAH -= cost;
    state.ledger.push({
      key: command.commandKey, minute: state.gameMinute, kind: 'EXPENSE', currency: 'UAH',
      amount: cost, description: `Закупівля: ${input.name} · ${quantity} ${input.unit}`,
    });
    state.inputs[command.payload.inputId].quantity += quantity;
    state.inputs[command.payload.inputId].valueUah += cost;
    event = `Закуплено ${input.name}: ${quantity} ${input.unit}.`;
  } else if (command.commandType === 'RENT_FIELD') {
    const field = getField(state, command.payload.fieldId);
    if (field.tenure === 'OWNED') return rejectV40(current, 'FIELD_ALREADY_RENTED');
    const renewal = field.tenure === 'LEASED';
    const renewalWindow = assumptions.fieldLeaseRenewWindowDays * 1440;
    if (renewal && (field.leaseUntilMinute === null
      || state.gameMinute < field.leaseUntilMinute - renewalWindow)) {
      return rejectV40(current, 'LEASE_NOT_RENEWABLE_YET');
    }
    const cost = fieldRentUah(field);
    if (state.balance.UAH < cost) return rejectV40(current, 'INSUFFICIENT_FUNDS');
    state.balance.UAH -= cost;
    state.ledger.push({
      key: command.commandKey, minute: state.gameMinute, kind: 'EXPENSE', currency: 'UAH',
      amount: cost, description: renewal ? 'Продовження оренди поля на рік' : 'Оренда поля на рік',
    });
    field.tenure = 'LEASED';
    field.leaseUntilMinute = (renewal ? field.leaseUntilMinute! : state.gameMinute)
      + assumptions.parcelRentTermGameMinutes;
    field.cycle.costs.RENT += cost;
    event = renewal ? `Оренду поля ${field.fieldId} продовжено на рік.` : `Поле ${field.fieldId} орендовано на рік.`;
  } else if (command.commandType === 'ANALYZE_SOIL') {
    const field = getField(state, command.payload.fieldId);
    if (field.tenure === 'NONE') return rejectV40(current, 'FIELD_NOT_RENTED');
    if (field.soilAnalyzed) return rejectV40(current, 'SOIL_ALREADY_ANALYZED');
    if (field.stage !== 'FALLOW') return rejectV40(current, 'FIELD_NOT_AVAILABLE');
    if (state.activeTasks.some((task) => task.kind !== 'DELIVERY' && task.targetFieldId === field.fieldId)) {
      return rejectV40(current, 'FIELD_BUSY');
    }
    if (state.balance.UAH < assumptions.soilAnalysisCostUah) return rejectV40(current, 'INSUFFICIENT_FUNDS');
    const taskId = `TASK-${state.gameMinute}-SOIL-${field.fieldId}`;
    const task: FieldTaskV40 = {
      taskId, kind: 'SOIL_ANALYSIS', targetFieldId: field.fieldId,
      durationMinutes: assumptions.soilSamplingDurationGameMinutes,
      remainingMinutes: assumptions.soilSamplingDurationGameMinutes, executor: 'CONTRACTOR',
    };
    const sequence = state.nextScheduledEventSequence++;
    state.scheduledEvents.push({
      eventId: `EVENT-${sequence}-${taskId}`,
      dueGameMinute: state.gameMinute + task.remainingMinutes,
      priority: 1, sequence, kind: 'TASK_COMPLETION', taskId,
    });
    state.scheduledEvents.sort((a, b) =>
      a.dueGameMinute - b.dueGameMinute || a.priority - b.priority || a.sequence - b.sequence);
    state.activeTasks.push(task);
    state.balance.UAH -= assumptions.soilAnalysisCostUah;
    state.ledger.push({
      key: command.commandKey, minute: state.gameMinute, kind: 'EXPENSE', currency: 'UAH',
      amount: assumptions.soilAnalysisCostUah, description: 'Аналіз ґрунту',
    });
    field.cycle.costs.SOIL += assumptions.soilAnalysisCostUah;
    field.stage = 'SOIL_ANALYSIS';
    event = `Аналіз ґрунту на ${field.fieldId} розпочато.`;
  } else if (command.commandType === 'ADVISER_SET') {
    state.adviser.enabled = command.payload.enabled;
    if (command.payload.resetSeen) state.adviser.seenTipIds = [];
    event = command.payload.enabled ? 'Поради агронома ввімкнено.' : 'Поради агронома вимкнено.';
  } else {
    if (!command.payload.tipId.trim()) return rejectV40(current, 'INVALID_TIP_ID');
    if (!state.adviser.seenTipIds.includes(command.payload.tipId)) {
      state.adviser.seenTipIds.push(command.payload.tipId);
    }
    event = 'Пораду агронома закрито.';
  }

  recordWorldEvent(state, event);
  return { ok: true, code: 'OK', state, events: [event] };
}

export function advanceNonHomeFields(
  current: WorldStateV40,
  fromMinute: number,
  toMinute: number,
): WorldStateV40 {
  if (toMinute <= fromMinute || current.fields.length < 2) return current;
  const state = structuredClone(current);
  for (const field of state.fields.slice(1)) {
    let minute = fromMinute;
    while (minute < toMinute) {
      const nextDay = (Math.floor(minute / 1440) + 1) * 1440;
      const nextMinute = Math.min(toMinute, nextDay);
      const elapsed = nextMinute - minute;
      if (field.stage === 'GROWING') {
        field.growthRemainingMinutes = Math.max(0, field.growthRemainingMinutes - elapsed);
        const totalGrowth = field.cropId === 'C-03'
          ? assumptions.barleyGrowthDurationGameMinutes
          : assumptions.soybeanGrowthDurationGameMinutes;
        field.progressPct = Number((((totalGrowth - field.growthRemainingMinutes) / totalGrowth) * 100).toFixed(1));
        if (field.growthRemainingMinutes === 0) field.stage = 'READY';
      }
      minute = nextMinute;
      if (minute === nextDay) {
        const day = weatherForDate(state.seed, field.oblastId, dateForGameMinute(minute));
        const result = applyCropDay(field, day);
        field.waterMm = result.field.waterMm;
        field.moisturePct = result.field.moisturePct;
        if (field.stage === 'GROWING' && result.field.growth) field.growth = result.field.growth;
      }
    }
  }
  return state;
}
