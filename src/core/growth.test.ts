import { describe, expect, it } from 'vitest';
import { applyCropDay, expectedYieldT, kcAt, phaseIndex, waterFactor } from './agronomy';
import { createStartField } from './fields';

describe('модель росту й урожаю', () => {
  it('обчислює фази й Kc за прогресом', () => {
    expect(phaseIndex('C-08', 50)).toBe(3);
    expect(kcAt('C-08', 0)).toBe(0.4);
    expect(kcAt('C-08', 100)).toBe(0.5);
  });

  it('накопичує водний баланс, морозні втрати й детермінований урожай', () => {
    const field = createStartField('UA-32');
    field.cropId = 'C-08';
    field.stage = 'GROWING';
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    const result = applyCropDay(field, { tMaxC: 4, tMinC: -3, rainMm: 0, et0Mm: 3 });
    expect(result.frostHit).toBe(true);
    expect(result.field.growth?.frostLossPct).toBe(10);
    expect(waterFactor({ ...result.field.growth!, sumEtcMm: 100, sumEtaMm: 100 }, 'C-08')).toBe(1);
    expect(expectedYieldT(result.field, 20260301)).toBe(expectedYieldT(result.field, 20260301));
  });
});
