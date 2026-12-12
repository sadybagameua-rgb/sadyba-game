import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createStartField } from '../../core/fields';
import { fertilizerPlan, seedNeedKg } from '../../core/agronomy';
import type { WorldStateV40 } from '../../core/types';
import { selectInputStorage } from './inputStorage';

describe('склад вводів', () => {
  it('показує норму, докупівлю та блокує загальне замовлення без коштів', () => {
    const old = createInitialState();
    const state = {
      ...old, fields: [createStartField('UA-32')], activeTasks: [], inputs: {
        'SKU-02': { quantity: 0, valueUah: 0 }, 'SKU-05': { quantity: 0, valueUah: 0 },
        'FERT-AN': { quantity: 0, valueUah: 0 }, 'FERT-TSP': { quantity: 0, valueUah: 0 },
        'FERT-MOP': { quantity: 0, valueUah: 0 }, 'HERB-01': { quantity: 0, valueUah: 0 },
      }, cycleHistory: [], adviser: { enabled: true, seenTipIds: [] },
    } as unknown as WorldStateV40;
    state.balance.UAH = 0;
    const view = selectInputStorage(state, 'FIELD-01', 'C-08');
    expect(view.lines).toHaveLength(6);
    expect(view.lines.find((line) => line.inputId === 'SKU-05')?.neededQuantity).toBe(seedNeedKg(state.fields[0]!, 'C-08'));
    for (const fertilizer of fertilizerPlan(state.fields[0]!, 'C-08')) {
      expect(view.lines.find((line) => line.inputId === fertilizer.inputId)?.neededQuantity).toBe(fertilizer.totalKg);
    }
    expect(view.canBuyAll).toBe(false);
    expect(view.lines.filter((line) => line.buyQuantity > 0).every((line) => !line.enabled)).toBe(true);
  });
});
