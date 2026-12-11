import { describe, expect, it } from 'vitest';
import { assumptions } from '../../core/config';
import { executeCommand } from '../../core/engine';
import { createInitialState } from '../../core/initialState';
import type { Command, WorldState } from '../../core/types';
import { getCrop } from '../../data/catalog';
import { fieldRentUahFor } from '../../core/lease';
import { operationDurationMinutes } from '../../core/operations';
import { selectFieldOblastId, selectFields } from './fields';

function run(state: WorldState, command: Command): WorldState {
  const result = executeCommand(state, command);
  if (!result.ok) throw new Error(result.code);
  return result.state;
}

function advance(state: WorldState, minutes: number): WorldState {
  return run(state, {
    commandKey: `FIELDS-TIME-${state.gameMinute}`,
    commandType: 'ADVANCE_TIME',
    payload: { minutes },
    issuedAtGameMinute: state.gameMinute,
  });
}

function rent(state: WorldState): WorldState {
  return run(state, {
    commandKey: `FIELDS-RENT-${state.gameMinute}`,
    commandType: 'RENT_FIELD',
    payload: { fieldId: 'FIELD-01' },
    issuedAtGameMinute: state.gameMinute,
  });
}

function analyze(state: WorldState): WorldState {
  return run(state, {
    commandKey: `FIELDS-SOIL-${state.gameMinute}`,
    commandType: 'ANALYZE_SOIL',
    payload: { fieldId: 'FIELD-01' },
    issuedAtGameMinute: state.gameMinute,
  });
}

function analyzedField(): WorldState {
  return advance(analyze(rent(createInitialState())), assumptions.soilSamplingDurationGameMinutes);
}

function growingField(): WorldState {
  let state = analyzedField();
  while (state.calendarDate < '2026-03-05' || state.weather === 'RAIN' || state.field.moisturePct > 85) {
    state = advance(state, 24 * 60);
  }
  state = run(state, {
    commandKey: `FIELDS-SOW-${state.gameMinute}`,
    commandType: 'SOW_CROP',
    payload: { fieldId: 'FIELD-01', cropId: 'C-03' },
    issuedAtGameMinute: state.gameMinute,
  });
  return advance(advance(state, operationDurationMinutes('SOW', state.field.areaHa, 'CONTRACTOR')), 15);
}

function readyField(): WorldState {
  let state = growingField();
  for (let day = 0; state.field.stage !== 'READY' || state.calendarDate < '2026-07-15' || state.weather === 'RAIN'; day += 1) {
    if (day > 160) throw new Error('READY_FIELD_FIXTURE_DID_NOT_COMPLETE');
    state = advance(state, 24 * 60);
  }
  return state;
}

describe('селектор полів', () => {
  it('похідно визначає область початкового поля', () => {
    expect(selectFieldOblastId(createInitialState(42, 'UA-05'))).toBe('UA-05');
    expect(selectFieldOblastId(createInitialState())).toBe('UA-32');
  });
  it('повертає лише наявне поле до оренди й ховає непроаналізовані показники ґрунту', () => {
    const state = createInitialState();
    const field = selectFields(state)[0];
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    expect(selectFields(state)).toHaveLength(1);
    expect(field).toMatchObject({
      fieldId: state.field.fieldId,
      areaHa: state.field.areaHa,
      leased: false,
      leaseCostUahPerYear: fieldRentUahFor(state.field.areaHa, state.catalog.startOblastId),
      soilAnalyzed: false,
      humusPct: null,
      moisturePct: null,
      npk: null,
      stage: state.field.stage,
      progressPct: state.field.progressPct,
      growthRemainingMinutes: state.field.growthRemainingMinutes,
      cropId: null,
      previousCropId: null,
      crop: null,
      activeTask: null,
      temperatureC: null,
      moistureMm: null,
      growingDegreeDays: null,
      yieldForecastTons: null,
    });
  });

  it('показує фактичну площу й сезонну оренду, але не дані ґрунту до аналізу', () => {
    const state = rent(createInitialState());
    const field = selectFields(state)[0];
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    expect(field).toMatchObject({
      fieldId: state.field.fieldId,
      areaHa: state.field.areaHa,
      leased: true,
      leaseCostUahPerYear: fieldRentUahFor(state.field.areaHa, state.catalog.startOblastId),
      soilAnalyzed: false,
      humusPct: null,
      moisturePct: null,
      npk: null,
    });
  });

  it('розкриває властивості ґрунту лише після завершення аналізу', () => {
    const state = analyzedField();
    const field = selectFields(state)[0];
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    expect(field).toMatchObject({
      soilAnalyzed: true,
      humusPct: state.field.humusPct,
      moisturePct: state.field.moisturePct,
      npk: state.field.npk,
      stage: state.field.stage,
      activeTask: null,
    });
  });

  it('відображає ріст і дані культури з каталогу', () => {
    const state = growingField();
    const field = selectFields(state)[0];
    if (!field) throw new Error('FIELD_VIEW_MISSING');
    const crop = getCrop('C-03');

    expect(state.field.stage).toBe('GROWING');
    expect(field).toMatchObject({
      fieldId: state.field.fieldId,
      stage: 'GROWING',
      progressPct: state.field.progressPct,
      growthRemainingMinutes: state.field.growthRemainingMinutes,
      cropId: 'C-03',
      crop: {
        id: crop.id,
        name: crop.name,
        sowingWindow: crop.sowingWindow,
        harvestWindow: crop.harvestWindow,
        seedRateKgPerHa: crop.seedRateKgPerHa,
        npk: crop.npk,
        targetMoisturePct: crop.targetMoisturePct,
        storageMonths: crop.storageMonths,
        basePriceUahPerTon: crop.basePriceUahPerTon,
        marketPriceUahPerTon: state.market.prices[crop.id],
        seedSku: crop.seedSku,
        seedPriceUahPerTon: crop.seedPriceUahPerTon,
        assumption: null,
      },
    });
    expect(field.activeTask).toBeNull();
  });

  it('показує активну задачу тільки для поля, якого вона стосується', () => {
    const state = rent(createInitialState());
    const working = analyze(state);
    const field = selectFields(working)[0];
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    expect(field.activeTask).toEqual(working.activeTask);
    expect(field.stage).toBe('SOIL_ANALYSIS');
  });

  it('показує готовність до збору зі стану ядра без прогнозу врожаю', () => {
    const state = readyField();
    const field = selectFields(state)[0];
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    expect(state.field.stage).toBe('READY');
    expect(field).toMatchObject({
      stage: 'READY',
      progressPct: state.field.progressPct,
      growthRemainingMinutes: state.field.growthRemainingMinutes,
      cropId: state.field.cropId,
      yieldForecastTons: null,
    });
  });

  it('після збирання повертає фактичну попередню культуру й не вигадує прогноз', () => {
    let state = readyField();
    state = run(state, {
      commandKey: `FIELDS-HARVEST-${state.gameMinute}`,
      commandType: 'HARVEST_FIELD',
      payload: { fieldId: 'FIELD-01' },
      issuedAtGameMinute: state.gameMinute,
    });
    state = advance(state, operationDurationMinutes('HARVEST', state.field.areaHa, 'CONTRACTOR'));
    const field = selectFields(state)[0];
    if (!field) throw new Error('FIELD_VIEW_MISSING');

    expect(state.field.stage).toBe('FALLOW');
    expect(field).toMatchObject({
      fieldId: state.field.fieldId,
      cropId: null,
      previousCropId: 'C-03',
      crop: null,
      activeTask: null,
      yieldForecastTons: null,
    });
  });

  it('не прикріплює рейс як польову задачу', () => {
    const state = createInitialState();
    state.activeTask = {
      taskId: 'DELIVERY',
      kind: 'DELIVERY',
      durationMinutes: 60,
      remainingMinutes: 30,
      batchId: 'BATCH',
      quantityTons: 1,
      routeId: 'RT-01',
      salePriceUahPerTon: 1,
      truckUnitId: 'M-22-01',
      operationHours: 1,
    };

    expect(selectFields(state)[0]?.activeTask).toBeNull();
  });
});
