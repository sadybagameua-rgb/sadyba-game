import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { migrateToV41, projectV41ForExecution } from '../../core/saveV41Migration';
import { executeV41Command, executeV41TimeCommand } from '../../core/engineV41';
import { serializeSaveV41, deserializeSaveV41 } from '../../core/save';
import { selectWeeklySummary, selectAutoReport } from './weeklySummary';
import { selectReturnReport } from './returnReport';
import { selectAdviserEventTip, TIPS } from './adviser';

describe('тиждень і повернення', () => {
  it('рахує категорії й касу саме тижня, не наступні угоди', () => {
    const initial = migrateToV41(createInitialStateV40());
    const advanced = executeV41TimeCommand(initial, { commandKey: 'week-time', commandType: 'ADVANCE_TIME',
      payload: { minutes: 8 * 1440 }, issuedAtGameMinute: 0 });
    expect(advanced.ok).toBe(true);
    const state = advanced.state;
    state.ledger = [
      { key: 'seed', minute: 0, kind: 'EXPENSE', currency: 'UAH', amount: 100, description: 'Закупівля насіння' },
      { key: 'sale', minute: 6 * 1440, kind: 'INCOME', currency: 'UAH', amount: 300, description: 'Продано урожай' },
      { key: 'later', minute: 7 * 1440, kind: 'EXPENSE', currency: 'UAH', amount: 50, description: 'Оренда' },
    ];
    state.balance.UAH = 1150;
    const before = structuredClone(state);
    const week = selectWeeklySummary(state, 0);
    expect(week).toMatchObject({ incomeUah: 300, expenseUah: 100, cashFromUah: 1000, cashToUah: 1200 });
    expect(week.categories).toContainEqual({ label: 'Матеріали', kind: 'EXPENSE', amountUah: 100 });
    expect(state).toEqual(before);
    expect(selectAutoReport(state, false, false)).toBeNull();
    expect(selectAutoReport(state, true, true)).toBeNull();
    expect(selectAutoReport(state, true, false)).toBe('weekly');
    const seen = executeV41Command(state, { commandKey: 'seen', commandType: 'WEEKLY_SUMMARY_SEEN',
      payload: { weekIndex: 1 }, issuedAtGameMinute: state.gameMinute });
    expect(seen.ok).toBe(true);
    expect(selectAutoReport(seen.state, true, false)).toBeNull();
  });

  it('зберігає непереглянутий звіт і показує автоматичний наслідок без радника', async () => {
    const initial = migrateToV41(createInitialStateV40());
    const advanced = executeV41TimeCommand(initial, { commandKey: 'return-time', commandType: 'ADVANCE_TIME',
      payload: { minutes: 9 * 1440 }, issuedAtGameMinute: 0 });
    expect(advanced.ok).toBe(true);
    const state = advanced.state;
    state.pendingReturnReport = { fromMinute: 0, toMinute: state.gameMinute };
    state.adviser.enabled = false;
    state.riskEvents = [{ eventId: 'hail', kind: 'HAIL', createdAtMinute: 1440, deadlineMinute: 2880,
      targetId: state.fields[0]!.fieldId, severityPct: 18, options: [{ id: 'leave', label: 'Залишити як є', costUah: 0 },
        { id: 'restore', label: 'Відновити посів', costUah: 0 }],
      defaultOptionId: 'leave', resolvedOptionId: 'leave', resolvedAtMinute: 2880 }];
    const restored = await deserializeSaveV41(await serializeSaveV41(state));
    expect(selectAutoReport(restored, true, false)).toBe('return');
    expect(selectReturnReport(restored)).toMatchObject({ days: 9, advice: null });
    expect(selectReturnReport(restored)?.autoChoices[0]).toContain('−18 %');
    const seen = executeV41Command(restored, { commandKey: 'return-seen', commandType: 'RETURN_REPORT_SEEN',
      payload: {}, issuedAtGameMinute: state.gameMinute });
    expect(seen.ok).toBe(true);
    expect(selectReturnReport(seen.state)).toBeNull();
  });

  it('кожна порада має коротке пояснення; реакція на подію не повторюється', () => {
    for (const tip of Object.values(TIPS)) {
      expect(tip.why.length).toBeGreaterThan(0);
      expect(tip.ifNot.length).toBeGreaterThan(0);
      expect(tip.why.length).toBeLessThanOrEqual(140);
      expect(tip.ifNot.length).toBeLessThanOrEqual(140);
    }
    const state = migrateToV41(createInitialStateV40());
    const risk = { eventId: 'news', kind: 'MARKET_NEWS' as const, createdAtMinute: 0, deadlineMinute: 1440,
      targetId: 'C-03', severityPct: 5, options: [{ id: 'ignore', label: 'Не реагувати', costUah: 0 }],
      defaultOptionId: 'ignore', resolvedOptionId: null, resolvedAtMinute: null };
    expect(selectAdviserEventTip(projectV41ForExecution(state), risk)?.id).toBe('risk:news');
    state.adviser.seenTipIds.push('risk:news');
    expect(selectAdviserEventTip(projectV41ForExecution(state), risk)).toBeNull();
  });
});
