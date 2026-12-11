import { describe, expect, it } from 'vitest';
import { applyCropDay, expectedYieldT, kcAt, phaseIndex, waterFactor, yieldFactors } from './agronomy';
import { createStartField } from './fields';
import { getAgronomy } from '../data/catalog';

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
    const factors = yieldFactors(result.field, 20260301);
    const expected = Number((result.field.areaHa * getAgronomy('C-08').referenceYieldTPerHa
      * Object.values(factors).reduce((product, factor) => product * factor, 1)).toFixed(3));
    expect(expectedYieldT(result.field, 20260301)).toBe(expected);
  });

  it('обмежує водний фактор і враховує різну морозостійкість культур', () => {
    const wet = createStartField('UA-32');
    wet.cropId = 'C-08';
    wet.stage = 'GROWING';
    wet.waterMm = 150;
    wet.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    const wetResult = applyCropDay(wet, { tMaxC: 20, tMinC: 10, rainMm: 0, et0Mm: 3 });
    expect(waterFactor(wetResult.field.growth!, 'C-08')).toBe(1);

    const dry = { ...wet, waterMm: 0, growth: { ...wet.growth! } };
    const dryResult = applyCropDay(dry, { tMaxC: 20, tMinC: 10, rainMm: 0, et0Mm: 10 });
    expect(waterFactor(dryResult.field.growth!, 'C-08')).toBe(0.2);

    const soybean = applyCropDay(wet, { tMaxC: 4, tMinC: -3, rainMm: 0, et0Mm: 0 });
    const barley = { ...wet, cropId: 'C-03' as const, growth: { ...wet.growth! } };
    const barleyResult = applyCropDay(barley, { tMaxC: 4, tMinC: -3, rainMm: 0, et0Mm: 0 });
    expect(soybean.field.growth?.frostLossPct).toBe(10);
    expect(barleyResult.field.growth?.frostLossPct).toBe(0);
  });

  it('застосовує втрати через пропущене вікно обробки бур’янів', () => {
    const field = createStartField('UA-32');
    field.cropId = 'C-08';
    field.stage = 'GROWING';
    field.progressPct = 36;
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    const result = applyCropDay(field, { tMaxC: 20, tMinC: 10, rainMm: 0, et0Mm: 1 });
    expect(result.field.growth?.weedWindowMissed).toBe(true);
    expect(yieldFactors(result.field, 20260301).weeds).toBe(0.75);
  });
});
