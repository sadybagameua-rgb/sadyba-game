import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createStartField } from '../../core/fields';
import type { WorldStateV40 } from '../../core/types';
import { selectFieldAgronomy } from './fieldAgronomy';

describe('стан агрономії поля', () => {
  it('показує фазу, воду, живлення та прогноз урожаю', () => {
    const old = createInitialState();
    const field = createStartField('UA-32');
    field.cropId = 'C-08';
    field.stage = 'GROWING';
    field.progressPct = 50;
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 10, sumEtaMm: 8, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 3,
    };
    const state = {
      ...old, fields: [field], activeTasks: [], inputs: {}, cycleHistory: [],
      adviser: { enabled: true, seenTipIds: [] },
    } as unknown as WorldStateV40;
    const view = selectFieldAgronomy(state, field.fieldId)!;
    expect(view.phase.name).toBe('Цвітіння');
    expect(view.expectedTons).toBeGreaterThan(0);
    expect(view.factorsText).toContain('Вода');
  });
});
