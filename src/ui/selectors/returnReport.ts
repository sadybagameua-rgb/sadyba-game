import type { WorldStateV41 } from '../../core/types';
import { selectPeriodSummary } from './periodSummary';
import { selectTodo } from './todo';
import { fieldLabel } from './labels';

export function selectReturnReport(state: WorldStateV41) {
  const period = state.pendingReturnReport;
  if (!period) return null;
  const autoChoices = state.riskEvents.filter((risk) => risk.resolvedAtMinute !== null && risk.deadlineMinute !== null
    && risk.resolvedAtMinute >= risk.deadlineMinute && risk.resolvedAtMinute > period.fromMinute && risk.resolvedAtMinute <= period.toMinute)
    .map((risk) => {
      const field = state.fields.find((field) => field.fieldId === risk.targetId);
      const option = risk.options.find((option) => option.id === risk.resolvedOptionId);
      if (!option) throw new Error(`RISK_RESOLUTION_MISSING:${risk.eventId}`);
      const kind = { HAIL: 'Град', PEST: 'Шкідники', MACHINE_FAULT: 'Поломка', WORKER_ILL: 'Лікарняний', MARKET_NEWS: 'Новина' }[risk.kind];
      const loss = (risk.kind === 'HAIL' || risk.kind === 'PEST') ? Math.max(0, risk.severityPct) : 0;
      return `${kind}${field ? ` · ${fieldLabel(field, state)}` : ''}: ${option.label}${loss > 0 ? `, −${loss.toLocaleString('uk-UA')} %` : ''}.`;
    });
  return { ...selectPeriodSummary(state, period.fromMinute, period.toMinute, false),
    days: Math.floor((period.toMinute - period.fromMinute) / 1440),
    capped: period.toMinute - period.fromMinute >= 14 * 1440,
    autoChoices, waiting: selectTodo(state).slice(0, 3) };
}
