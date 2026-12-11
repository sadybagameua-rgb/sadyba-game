import { describe, expect, it } from 'vitest';
import { quoteOperation } from './operations';
import { createInitialStateV40 } from './initialStateV40';
import { assumptions } from './config';

function quoteState() {
  const state = createInitialStateV40(20260301, 'UA-32');
  const field = state.fields[0]!;
  field.tenure = 'LEASED';
  field.leaseUntilMinute = state.gameMinute + assumptions.parcelRentTermGameMinutes;
  return state;
}

describe('оцінка польових операцій', () => {
  it('повідомляє, що потрібна оренда, і оцінює підрядника після неї', () => {
    const state = quoteState();
    const field = state.fields[0]!;
    field.tenure = 'NONE';
    field.leaseUntilMinute = null;
    expect(quoteOperation(state, field.fieldId, 'TILL', 'CONTRACTOR').code).toBe('FIELD_NOT_RENTED');
    field.tenure = 'LEASED';
    field.leaseUntilMinute = state.gameMinute + assumptions.parcelRentTermGameMinutes;
    const quote = quoteOperation(state, field.fieldId, 'TILL', 'CONTRACTOR');
    expect(quote.ok).toBe(true);
    expect(quote.feeUah).toBeGreaterThan(0);
    expect(quote.durationMinutes % 15).toBe(0);
  });

  it('округлює тривалість після розрахунку точних годин роботи', () => {
    const state = quoteState();
    const field = state.fields[0]!;
    field.areaHa = 1.601;
    const quote = quoteOperation(state, field.fieldId, 'TILL', 'CONTRACTOR');
    expect(quote.hours).toBe(0.25);
    expect(quote.durationMinutes).toBe(270);
  });
});
