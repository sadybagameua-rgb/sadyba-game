import { describe, expect, it } from 'vitest';
import { getAgronomy, getRisk, riskCatalog, riskSchema } from './catalog';

describe('каталог ризиків', () => {
  it('документує джерело кожного числа й перевіряє схему', () => {
    for (const risk of riskCatalog) {
      expect(riskSchema.safeParse(risk).success).toBe(true);
      for (const value of Object.values(risk)) {
        if (typeof value !== 'object' || value === null || Array.isArray(value)) continue;
        if ('value' in value) {
          expect('source' in value && typeof value.source === 'string' && value.source.trim().length > 0).toBe(true);
        }
      }
    }
    expect(riskSchema.safeParse({ ...getRisk('HAIL'), dailyChance: { value: 0.004 } }).success).toBe(false);
    expect(riskSchema.safeParse({ ...getRisk('HAIL'), lossPct: { value: [40, 10], source: 'джерело' } }).success).toBe(false);
  });

  it('посилається на фази відповідної культури', () => {
    for (const risk of [getRisk('PEST_BARLEY'), getRisk('PEST_SOY')]) {
      const phases = getAgronomy(risk.cropId).phases.map((phase) => phase.name);
      expect(phases.indexOf(risk.phaseStart)).toBeGreaterThanOrEqual(0);
      expect(phases.indexOf(risk.phaseEnd)).toBeGreaterThanOrEqual(phases.indexOf(risk.phaseStart));
    }
  });
});
