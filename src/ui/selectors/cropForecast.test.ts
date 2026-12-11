import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { createStartField } from '../../core/fields';
import { selectCropForecasts } from './cropForecast';
import { fieldRentUah } from '../../core/lease';
import { soilSupply } from '../../core/agronomy';
import { getOperation } from '../../data/catalog';
import { selectCropForecast } from './cropForecast';
import type { WorldStateV40 } from '../../core/types';

describe('прогноз першого циклу', () => {
  it('показує обидві культури й рекомендує прибутковіший доступний варіант', () => {
    const old = createInitialState(20260301, 'UA-32');
    const state = {
      ...old, fields: [createStartField('UA-32')], activeTasks: [],
      inputs: Object.fromEntries(['SKU-02', 'SKU-05', 'FERT-AN', 'FERT-TSP', 'FERT-MOP', 'HERB-01']
        .map((id) => [id, { quantity: 0, valueUah: 0 }])),
      cycleHistory: [], adviser: { enabled: false, seenTipIds: [] },
    } as unknown as WorldStateV40;
    const forecasts = selectCropForecasts(state, 'FIELD-01');
    expect(forecasts.map((item) => item.cropId)).toEqual(['C-03', 'C-08']);
    expect(forecasts.filter((item) => item.recommended)).toHaveLength(1);
    expect(forecasts.every((item) => item.lines.length > 0)).toBe(true);
  });

  it('не дублює сплачену оренду чи обробіток і враховує собівартість запасу', () => {
    const state = createInitialStateV40(20260301, 'UA-32');
    const field = state.fields[0]!;
    field.tenure = 'LEASED';
    field.leaseUntilMinute = 365 * 1440;
    field.soilAnalyzed = true;
    field.npk = soilSupply(state.seed, field.fieldId);
    field.tilled = true;
    field.cycle.costs.RENT = fieldRentUah(field);
    field.cycle.costs.SERVICES = 14_000;
    state.inputs['SKU-05'] = { quantity: 2_000, valueUah: 60_000 };

    const forecast = selectCropForecast(state, field.fieldId, 'C-08');
    const rentLines = forecast.lines.filter((line) => line.category === 'RENT');
    const seedLines = forecast.lines.filter((line) => line.category === 'SEED');

    expect(rentLines).toHaveLength(1);
    expect(rentLines[0]?.amountUah).toBe(field.cycle.costs.RENT);
    expect(forecast.lines.some((line) => line.label === getOperation('TILL').name)).toBe(false);
    expect(seedLines).toHaveLength(1);
    expect(seedLines[0]?.amountUah).toBe(57_000);
  });

  it('оцінює ввід за кратною пакуванню кількістю, коли запасу бракує', () => {
    const state = createInitialStateV40();
    const field = state.fields[0]!;
    field.areaHa = 1;
    field.tenure = 'OWNED';
    field.soilAnalyzed = true;
    field.npk = soilSupply(state.seed, field.fieldId);

    const forecast = selectCropForecast(state, field.fieldId, 'C-08');
    const seedLine = forecast.lines.find((line) => line.category === 'SEED');

    expect(seedLine?.amountUah).toBe(3_200);
  });
});
