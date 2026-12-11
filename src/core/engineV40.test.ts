import { describe, expect, it } from 'vitest';
import { assumptions } from './config';
import { createInitialStateV40 } from './initialStateV40';
import { advanceNonHomeFields, consumeInput, executeV40SetupCommand } from './engineV40';
import { startFieldRentUah } from './lease';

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

describe('команди господарства v40', () => {
  it('купує вводи партіями та списує їх за середньозваженою собівартістю', () => {
    let state = createInitialStateV40();
    const firstPurchase = executeV40SetupCommand(state, {
      commandKey: 'buy-seed-1', commandType: 'BUY_INPUT',
      payload: { inputId: 'SKU-05', quantity: 25 }, issuedAtGameMinute: 0,
    });
    expect(firstPurchase.ok).toBe(true);
    state = firstPurchase.state;

    const secondPurchase = executeV40SetupCommand(state, {
      commandKey: 'buy-seed-2', commandType: 'BUY_INPUT',
      payload: { inputId: 'SKU-05', quantity: 25 }, issuedAtGameMinute: 0,
    });
    expect(secondPurchase.state.inputs['SKU-05']).toEqual({ quantity: 50, valueUah: 1600 });
    expect(consumeInput(secondPurchase.state, 'SKU-05', 25)).toBe(800);
    expect(secondPurchase.state.inputs['SKU-05']).toEqual({ quantity: 25, valueUah: 800 });
  });

  it('орендує поле за ставкою області та запускає аналіз із задачею завершення', () => {
    const initial = createInitialStateV40();
    const rent = executeV40SetupCommand(initial, {
      commandKey: 'rent-start', commandType: 'RENT_FIELD',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    expect(rent.ok).toBe(true);
    expect(rent.state.balance.UAH).toBe(initial.balance.UAH - startFieldRentUah(initial));

    const analysis = executeV40SetupCommand(rent.state, {
      commandKey: 'soil-start', commandType: 'ANALYZE_SOIL',
      payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: 0,
    });
    expect(analysis.ok).toBe(true);
    expect(analysis.state.fields[0]?.stage).toBe('SOIL_ANALYSIS');
    expect(analysis.state.activeTasks[0]?.kind).toBe('SOIL_ANALYSIS');
    expect(analysis.state.scheduledEvents).toContainEqual(expect.objectContaining({
      kind: 'TASK_COMPLETION',
      dueGameMinute: assumptions.soilSamplingDurationGameMinutes,
    }));
  });

  it('відхиляє закупівлю, яка не відповідає кратності паковання', () => {
    const state = createInitialStateV40();
    const result = executeV40SetupCommand(state, {
      commandKey: 'buy-invalid', commandType: 'BUY_INPUT',
      payload: { inputId: 'HERB-01', quantity: 6 }, issuedAtGameMinute: 0,
    });
    expect(result).toMatchObject({ ok: false, code: 'INVALID_QUANTITY', state });
  });
});
