import { describe, expect, it } from 'vitest';
import { assumptions } from './config';
import { createInitialStateV40 } from './initialStateV40';
import { advanceNonHomeFields } from './engineV40';

describe('симуляція додаткових полів v40', () => {
  it('просуває ріст і водний баланс поля за його добовими кроками', () => {
    const state = createInitialStateV40();
    const field = structuredClone(state.fields[0]!);
    field.fieldId = 'UA-32-FIELD-01';
    field.stage = 'GROWING';
    field.cropId = 'C-03';
    field.growthRemainingMinutes = assumptions.barleyGrowthDurationGameMinutes;
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    state.fields.push(field);

    const advanced = advanceNonHomeFields(state, 0, 1440);
    const result = advanced.fields[1]!;

    expect(result.growthRemainingMinutes).toBe(assumptions.barleyGrowthDurationGameMinutes - 1440);
    expect(result.progressPct).toBe(Number((1440 / assumptions.barleyGrowthDurationGameMinutes * 100).toFixed(1)));
    expect(result.growth?.sumEtcMm).toBeGreaterThan(0);
    expect(advanced.fields[0]).toEqual(state.fields[0]);
  });
});
