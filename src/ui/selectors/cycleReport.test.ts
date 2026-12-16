import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import type { WorldStateV40 } from '../../core/types';
import { selectCycleReport } from './cycleReport';

describe('підсумок циклу поля', () => {
  it('рахує непроданий урожай за ціною сьогодні й пояснює втрати', () => {
    const old = createInitialState();
    const state = {
      ...old,
      fields: [],
      activeTasks: [],
      batches: [],
      inputs: {},
      adviser: { enabled: false, seenTipIds: [] },
      cycleHistory: [{
        fieldId: 'FIELD-01', cycleNo: 1, cropId: 'C-08', areaHa: 20,
        sownAtMinute: 0, harvestedAtMinute: 100, costs: {
          RENT: 10, SOIL: 0, SEED: 0, FERTILIZER: 0, HERBICIDE: 0, SERVICES: 0, FUEL: 0,
        },
        harvestedTons: 1, soldTons: 0, revenueUah: 0,
        factors: { water: 0.6, nutrients: 1, weeds: 1, frost: 1, late: 1 },
      }],
    } as unknown as WorldStateV40;
    const report = selectCycleReport(state, 'FIELD-01', 1)!;
    expect(report.revenueUah).toBeGreaterThan(0);
    expect(report.profitUah).toBeGreaterThan(0);
    expect(report.explanation).toContain('Посуха');
  });
});
