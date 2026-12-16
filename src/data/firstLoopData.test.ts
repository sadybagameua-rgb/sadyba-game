import { describe, expect, it } from 'vitest';
import { agronomyCatalog, cropCatalog, getAgronomy, getInput, inputCatalog, machineryCatalog, operationCatalog } from './catalog';

describe('каталоги першого циклу', () => {
  it('документує джерело кожного вводу й операції', () => {
    for (const entry of [...inputCatalog, ...operationCatalog]) {
      expect(entry.source || entry.assumption).toBeTruthy();
      if (entry.source.startsWith('ASSUMPTION')) expect(entry.assumption).toBe(true);
    }
    for (const crop of agronomyCatalog) {
      for (const source of [crop.yieldSource, crop.kcSource, crop.depletionSource, crop.kySource, crop.frostSource]) {
        expect(source.length).toBeGreaterThan(0);
      }
    }
  });

  it('посилається на наявну продуктивну техніку', () => {
    for (const operation of operationCatalog) {
      const machine = machineryCatalog.find((item) => item.id === operation.implementModelId);
      expect(machine?.workRateHaPerHour).toBeGreaterThan(0);
    }
  });

  it('визначає фази й насіння для кожної культури', () => {
    expect(agronomyCatalog).toHaveLength(cropCatalog.length);
    for (const crop of cropCatalog) {
      const agronomy = getAgronomy(crop.id);
      expect(agronomy.phases[0]?.fromPct).toBe(0);
      agronomy.phases.slice(1).forEach((phase, index) => {
        expect(phase.fromPct).toBeGreaterThan(agronomy.phases[index]!.fromPct);
      });
      const seed = getInput(crop.seedSku);
      expect(seed.kind).toBe('seed');
      expect(seed.cropId).toBe(crop.id);
    }
  });
});
