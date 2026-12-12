import { describe, expect, it } from 'vitest';
import { executeV41Command } from './engineV41';
import { createInitialStateV40 } from './initialStateV40';
import { migrateToV41 } from './saveV41Migration';

describe('команди v41', () => {
  it('встановлює, змінює та видаляє ціновий сигнал без повторного застосування', () => {
    const state = migrateToV41(createInitialStateV40());
    const set = {
      commandKey: 'set-alert', commandType: 'SET_PRICE_ALERT' as const,
      payload: { marketId: 'C-03' as const, targetUahPerTon: 7000, direction: 'ABOVE' as const },
      issuedAtGameMinute: 0,
    };
    const first = executeV41Command(state, set);
    expect(first.ok).toBe(true);
    expect(state.priceAlerts).toEqual([]);
    expect(first.state.priceAlerts).toMatchObject([{ marketId: 'C-03', targetUahPerTon: 7000 }]);
    expect(executeV41Command(first.state, set).state).toEqual(first.state);
    const changed = executeV41Command(first.state, {
      ...set, commandKey: 'change-alert', payload: { ...set.payload, targetUahPerTon: 7500 },
    });
    expect(changed.state.priceAlerts).toHaveLength(1);
    expect(changed.state.priceAlerts[0]?.targetUahPerTon).toBe(7500);
    const cleared = executeV41Command(changed.state, {
      commandKey: 'clear-alert', commandType: 'CLEAR_PRICE_ALERT',
      payload: { marketId: 'C-03' }, issuedAtGameMinute: 0,
    });
    expect(cleared.state.priceAlerts).toEqual([]);
  });

  it('відхиляє некоректну ціну без зміни стану', () => {
    const state = migrateToV41(createInitialStateV40());
    const result = executeV41Command(state, {
      commandKey: 'invalid-alert', commandType: 'SET_PRICE_ALERT',
      payload: { marketId: 'C-03', targetUahPerTon: 0, direction: 'ABOVE' },
      issuedAtGameMinute: 0,
    });
    expect(result.code).toBe('INVALID_PRICE_ALERT');
    expect(result.state).toBe(state);
    expect(state.processedCommandKeys).not.toContain('invalid-alert');
  });

  it('позначає переглянуті звіти й не дозволяє позначити майбутній тиждень', () => {
    const state = migrateToV41(createInitialStateV40());
    state.pendingReturnReport = { fromMinute: 0, toMinute: 0 };
    const future = executeV41Command(state, {
      commandKey: 'future', commandType: 'WEEKLY_SUMMARY_SEEN',
      payload: { weekIndex: 1 }, issuedAtGameMinute: 0,
    });
    expect(future.code).toBe('INVALID_WEEKLY_SUMMARY');
    const seen = executeV41Command(state, {
      commandKey: 'seen', commandType: 'RETURN_REPORT_SEEN', payload: {}, issuedAtGameMinute: 0,
    });
    expect(seen.state.pendingReturnReport).toBeNull();
    expect(state.pendingReturnReport).not.toBeNull();
  });
});
