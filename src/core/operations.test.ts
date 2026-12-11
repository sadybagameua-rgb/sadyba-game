import { describe, expect, it } from 'vitest';
import { createStartField } from './fields';
import { quoteOperation } from './operations';
import { createInitialState } from './initialState';
import type { WorldStateV40 } from './types';

function quoteState() {
  const legacy = createInitialState(20260301, 'UA-32');
  const field = createStartField('UA-32');
  field.tenure = 'LEASED';
  return {
    ...legacy,
    fields: [field],
    activeTasks: [],
    inputs: {
      'SKU-02': { quantity: 0, valueUah: 0 }, 'SKU-05': { quantity: 0, valueUah: 0 },
      'FERT-AN': { quantity: 0, valueUah: 0 }, 'FERT-TSP': { quantity: 0, valueUah: 0 },
      'FERT-MOP': { quantity: 0, valueUah: 0 }, 'HERB-01': { quantity: 0, valueUah: 0 },
    },
  } as unknown as WorldStateV40;
}

describe('оцінка польових операцій', () => {
  it('повідомляє, що потрібна оренда, і оцінює підрядника після неї', () => {
    const state = quoteState();
    const field = state.fields[0]!;
    field.tenure = 'NONE';
    expect(quoteOperation(state, field.fieldId, 'TILL', 'CONTRACTOR').code).toBe('FIELD_NOT_RENTED');
    field.tenure = 'LEASED';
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
