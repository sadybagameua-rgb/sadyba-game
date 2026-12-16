import { describe, expect, it } from 'vitest';
import { fieldV40Schema, inputStockSchema, stateV40FieldsSchema } from './saveV40Fields';
import { emptyInputs } from './saveV40Migration';
import type { FieldV40 } from './types';

const field: FieldV40 = {
  fieldId: 'FIELD-01',
  oblastId: 'UA-32',
  areaHa: 20,
  tenure: 'LEASED',
  leaseUntilMinute: 525600,
  soilAnalyzed: true,
  humusPct: 3,
  moisturePct: 50,
  waterMm: 75,
  npk: { n: 35, p: 20, k: 40 },
  tilled: true,
  appliedNpk: { n: 1, p: 2, k: 3 },
  cropId: null,
  stage: 'FALLOW',
  progressPct: 0,
  growthRemainingMinutes: 0,
  growth: null,
  previousCropId: null,
  cycle: {
    no: 1,
    openedAtMinute: 0,
    costs: { RENT: 0, SOIL: 0, SEED: 0, FERTILIZER: 0, HERBICIDE: 0, SERVICES: 0, FUEL: 0 },
  },
};

describe('схеми полів v40', () => {
  it('приймає поле з чинною орендою', () => {
    expect(fieldV40Schema.safeParse(field).success).toBe(true);
  });

  it('відхиляє оренду без строку та від’ємні дози добрив', () => {
    expect(fieldV40Schema.safeParse({ ...field, leaseUntilMinute: null }).success).toBe(false);
    expect(fieldV40Schema.safeParse({ ...field, appliedNpk: { n: -1, p: 0, k: 0 } }).success).toBe(false);
  });

  it('не приймає від’ємний запас вводів', () => {
    expect(inputStockSchema.safeParse({ quantity: -1, valueUah: 0 }).success).toBe(false);
  });

  it('відхиляє дублікати полів і одночасні роботи на одному полі', () => {
    const state = {
      fields: [field], activeTasks: [], inputs: emptyInputs(), cycleHistory: [],
      adviser: { enabled: false, seenTipIds: [] },
    };
    const task = {
      taskId: 'task-1', kind: 'SOWING', targetFieldId: 'FIELD-01',
      durationMinutes: 10, remainingMinutes: 10, executor: 'CONTRACTOR',
    };
    expect(stateV40FieldsSchema.safeParse(state).success).toBe(true);
    expect(stateV40FieldsSchema.safeParse({ ...state, fields: [field, field] }).success).toBe(false);
    expect(stateV40FieldsSchema.safeParse({
      ...state, activeTasks: [task, { ...task, taskId: 'task-2' }],
    }).success).toBe(false);
  });
});
