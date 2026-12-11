import { describe, expect, it } from 'vitest';
import { createStartField } from './fields';
import { fertilizerNeedKgAiPerHa, fertilizerPlan, nutrientFactor, soilSupply } from './agronomy';

describe('планування живлення поля', () => {
  it('рахує потребу з урахуванням аналізу й округлює закупівлю до пакування', () => {
    const field = {
      ...createStartField('UA-32'),
      soilAnalyzed: true,
      areaHa: 20,
      npk: { n: 35, p: 20, k: 40 },
    };
    const plan = fertilizerPlan(field, 'C-08');
    expect(plan.map(({ inputId, kgPerHa, totalKg }) => [inputId, kgPerHa, totalKg])).toEqual([
      ['FERT-AN', 15, 300],
      ['FERT-TSP', 87, 1740],
      ['FERT-MOP', 34, 680],
    ]);
    expect(plan.every((entry) => entry.buyKg % 50 === 0)).toBe(true);
    expect(fertilizerNeedKgAiPerHa(field, 'C-08')).toEqual({ n: 5, p: 40, k: 20 });
  });

  it('генерує запас ґрунту детерміновано та обмежує поживний фактор', () => {
    expect(soilSupply(20260301, 'FIELD-01')).toEqual(soilSupply(20260301, 'FIELD-01'));
    const field = createStartField('UA-32');
    field.npk = { n: 0, p: 0, k: 0 };
    expect(nutrientFactor(field, 'C-08')).toBeCloseTo(0.7);
    field.appliedNpk = { ...field.npk, n: 117, p: 131, k: 100 };
    expect(nutrientFactor(field, 'C-08')).toBe(1);
  });
});
