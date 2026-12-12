import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { batchLabel, fieldLabel, humanizeLogLine, productLabel } from './labels';

describe('людські підписи', () => {
  it('розрізняє партії одного дня кількістю, а не ідентифікатором', () => {
    const batch = { skuCode: 'SKU-26', harvestedAtMinute: 0, quantityTons: 20 };
    expect(batchLabel(batch)).toContain('Соя · урожай 1 березня 2026 р.');
    expect(batchLabel(batch, [batch, { ...batch, quantityTons: 25 }])).toContain('· 20,0 т');
    expect(productLabel('SKU-74')).not.toContain('SKU-');
  });

  it('використовує порядок полів, а не код ділянки', () => {
    const state = createInitialStateV40();
    state.fields.push({ ...state.fields[0]!, fieldId: 'PARCEL-987' });
    expect(fieldLabel(state.fields[1]!, state)).toBe('Поле 2');
  });

  it('очищає старі журнали й описи платежів без зміни збереження', () => {
    const line = 'FIELD-02 · BATCH-1-C-08 · SKU-74 · UNIT-1 · WRK-1 · 2026-07-12.';
    const result = humanizeLogLine(line);
    expect(result).toContain('Поле 2');
    expect(result).toContain('12 липня 2026 р.');
    expect(result).not.toMatch(/\b(?:FIELD|BATCH|SKU|UNIT|WRK)-|\d{4}-\d{2}-\d{2}/);
    expect(line).toContain('FIELD-02');
  });
});
