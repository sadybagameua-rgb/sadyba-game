import type { LedgerEntry, WorldStateV41 } from '../../core/types';
import { projectV41ForExecution } from '../../core/saveV41Migration';
import { dateForGameMinute } from '../../core/calendar';
import { selectAdviserTip, type AdviserTip } from './adviser';
import { selectLoopStep } from './loopStep';
import { selectFieldVisualState } from './fieldVisual';
import { selectRiskTodo, selectMachineTodo, selectWorkerTodo } from './todoSources';
import { formatEventMessage } from './newsTicker';

function category(entry: LedgerEntry): string {
  const text = entry.description.toLocaleLowerCase('uk-UA');
  if (entry.kind === 'INCOME') return text.includes('достав') || text.includes('рейс') ? 'Доставки' : 'Продажі';
  if (/зарплат|оплати праці|лікарнян/.test(text)) return 'Зарплата й лікарняні';
  if (/оренд/.test(text)) return 'Оренда';
  if (/пальн/.test(text)) return 'Пальне';
  if (/підрядник|аналіз ґрунту/.test(text)) return 'Роботи';
  if (/закупів/.test(text)) return 'Матеріали';
  if (/технік|ремонт|обслугов|то-250/.test(text)) return 'Техніка';
  return 'Інше';
}

export function selectReportAdvice(state: WorldStateV41): AdviserTip | null {
  if (!state.adviser.enabled) return null;
  const execution = projectV41ForExecution(state);
  const field = execution.fields.find((field) => field.cropId) ?? execution.fields[0]!;
  const cropId = field.cropId ?? field.plannedCropId ?? 'C-03';
  const step = selectLoopStep(execution, cropId, field.fieldId, Boolean(field.plannedCropId));
  return selectAdviserTip(execution, step.id, cropId) ?? {
    id: `report-plan:${Math.floor(state.gameMinute / (7 * 1440))}`,
    text: 'Плануйте за календарем і касою. Наступну роботу краще підготувати до відкриття її вікна.',
    why: 'Календар збирає відомі строки, а гроші показують найближчі виплати.',
    ifNot: 'Непідготовлена робота може затриматися; нових штрафів за планування немає.',
  };
}

export function selectPeriodSummary(state: WorldStateV41, fromMinute: number, toMinute: number, startInclusive: boolean) {
  const contains = (minute: number) => (startInclusive ? minute >= fromMinute && minute < toMinute
    : minute > fromMinute && minute <= toMinute);
  const ledger = state.ledger.filter((entry) => entry.currency === 'UAH' && contains(entry.minute));
  const incomeUah = Number(ledger.filter((entry) => entry.kind === 'INCOME').reduce((sum, entry) => sum + entry.amount, 0).toFixed(2));
  const expenseUah = Number(ledger.filter((entry) => entry.kind === 'EXPENSE').reduce((sum, entry) => sum + entry.amount, 0).toFixed(2));
  const after = state.ledger.filter((entry) => entry.currency === 'UAH' && (startInclusive ? entry.minute >= toMinute : entry.minute > toMinute))
    .reduce((sum, entry) => sum + (entry.kind === 'INCOME' ? entry.amount : -entry.amount), 0);
  const cashToUah = Number((state.balance.UAH - after).toFixed(2));
  const categories = new Map<string, { label: string; kind: 'INCOME' | 'EXPENSE'; amountUah: number }>();
  for (const entry of ledger) {
    const label = category(entry);
    const key = `${entry.kind}:${label}`;
    const row = categories.get(key) ?? { label, kind: entry.kind, amountUah: 0 };
    row.amountUah = Number((row.amountUah + entry.amount).toFixed(2));
    categories.set(key, row);
  }
  const done = ledger.filter((entry) => entry.kind === 'INCOME').map((entry) => formatEventMessage(entry.description));
  for (const line of state.eventLog) {
    const match = /^(\d{4}-\d{2}-\d{2})(?: (\d{2}):(\d{2}))? — (.+)$/.exec(line);
    if (!match) continue;
    const minute = state.gameMinute - state.gameMinute % 1440
      + (Date.parse(`${match[1]}T00:00:00Z`) - Date.parse(`${state.calendarDate}T00:00:00Z`)) / 60_000
      + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
    if (!contains(minute) || !/завершено|посіяно|культивовано|оброблено|внесено|Зібрано/.test(match[4]!)) continue;
    done.push(formatEventMessage(match[4]!));
  }
  const execution = projectV41ForExecution(state);
  const threats = [...selectRiskTodo(state), ...selectMachineTodo(state), ...selectWorkerTodo(state)]
    .map((item) => `${item.title}: ${item.detail}`);
  for (const field of state.fields) {
    const visual = selectFieldVisualState(execution, field.fieldId);
    const causes = [visual.alerts.drought ? 'посуха' : '', visual.alerts.weeds ? 'бур’яни' : '',
      visual.alerts.frost ? 'заморозки' : ''].filter(Boolean);
    if (causes.length) threats.push(`${visual.title}: ${causes.join(', ')}.`);
  }
  return { fromMinute, toMinute, fromDate: dateForGameMinute(fromMinute), toDate: dateForGameMinute(startInclusive ? Math.max(fromMinute, toMinute - 1) : toMinute),
    ledger, incomeUah, expenseUah, categories: [...categories.values()], cashToUah,
    cashFromUah: Number((cashToUah - incomeUah + expenseUah).toFixed(2)), deltaCashUah: incomeUah - expenseUah,
    done, threats, advice: selectReportAdvice(state) };
}
