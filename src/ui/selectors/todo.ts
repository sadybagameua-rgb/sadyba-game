import type { Command, CommandV40, WorldStateV41 } from '../../core/types';
import { getCrop } from '../../data/catalog';
import type { ActionAvailability } from './action';
import { selectFieldTodo, selectGoalTodo, selectMachineTodo, selectMarketTodo, selectMoneyTodo, selectRiskTodo, selectWeeklyTodo, selectWorkerTodo } from './todoSources';

export interface TodoItem {
  id: string;
  kind: 'FIELD' | 'RISK' | 'MACHINE' | 'WORKER' | 'MARKET' | 'MONEY' | 'GOAL' | 'WEEKLY';
  title: string;
  detail: string;
  urgency: 'NOW' | 'SOON' | 'LATER';
  dueText: string | null;
  primary: { label: string; attr: string; commands?: (CommandV40 | Extract<Command, { commandType: 'SERVICE_MACHINE' }>)[]; route?: string } & ActionAvailability;
  mapTarget: { fieldId?: string; yard?: true } | null;
}

function priority(item: TodoItem, state: WorldStateV41): number {
  if (item.kind === 'RISK') {
    const risk = state.riskEvents.find((event) => `risk:${event.eventId}` === item.id);
    return risk?.deadlineMinute !== null && risk?.deadlineMinute !== undefined
      && risk.deadlineMinute - state.gameMinute <= 1440 ? 0 : 2;
  }
  if (item.kind === 'FIELD') {
    const field = state.fields.find((entry) => entry.fieldId === item.mapTarget?.fieldId);
    const cropId = field?.plannedCropId ?? field?.cropId;
    if (cropId) {
      const crop = getCrop(cropId);
      const window = field?.stage === 'READY' ? crop.harvestWindow : crop.sowingWindow;
      const today = state.calendarDate.slice(5);
      const end = Date.parse(`${state.calendarDate.slice(0, 4)}-${window.end}T00:00:00Z`);
      if (today >= window.start && today <= window.end
        && end - Date.parse(`${state.calendarDate}T00:00:00Z`) <= 3 * 86400000) return 1;
    }
    return 3;
  }
  if (item.kind === 'MACHINE') return item.id.startsWith('fault:') && item.mapTarget?.fieldId ? 2 : 5;
  if (item.kind === 'WORKER') return item.id.startsWith('ill:') || item.id.startsWith('notice:') ? 2 : 5;
  if (item.kind === 'MARKET' || item.kind === 'MONEY') return 4;
  if (item.kind === 'WEEKLY') return 6;
  if (item.id === 'goal:second-field') return 6;
  return 7;
}

export function selectTodo(state: WorldStateV41, selectedFieldId?: string | null): TodoItem[] {
  const items = [
    ...selectFieldTodo(state), ...selectRiskTodo(state), ...selectMachineTodo(state),
    ...selectWorkerTodo(state), ...selectMarketTodo(state), ...selectGoalTodo(state),
    ...selectMoneyTodo(state), ...selectWeeklyTodo(state),
  ];
  return items.sort((a, b) => priority(a, state) - priority(b, state)
    || Number(b.mapTarget?.fieldId === selectedFieldId && Boolean(selectedFieldId))
      - Number(a.mapTarget?.fieldId === selectedFieldId && Boolean(selectedFieldId))
    || a.id.localeCompare(b.id)).slice(0, 6);
}
