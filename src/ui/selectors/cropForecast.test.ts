import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createStartField } from '../../core/fields';
import { selectCropForecasts } from './cropForecast';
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
});
