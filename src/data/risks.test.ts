import { describe, expect, it } from 'vitest';
import { getAgronomy, getRisk, riskCatalog, riskSchema } from './catalog';

describe('каталог ризиків', () => {
  it('документує джерело кожного числа й перевіряє схему', () => {
    const checkSources = (value: unknown, source: string | null = null): void => {
      if (typeof value === 'number') {
        expect(source?.trim()).toBeTruthy();
      } else if (Array.isArray(value)) {
        value.forEach((item) => checkSources(item, source));
      } else if (typeof value === 'object' && value !== null) {
        const record = Object.fromEntries(Object.entries(value));
        const nestedSource = typeof record.source === 'string' ? record.source : source;
        Object.entries(record).forEach(([key, item]) => {
          if (key !== 'source') checkSources(item, nestedSource);
        });
      }
    };
    for (const risk of riskCatalog) {
      expect(riskSchema.safeParse(risk).success).toBe(true);
      checkSources(risk);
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
