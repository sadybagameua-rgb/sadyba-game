import { describe, expect, it } from 'vitest';
import { readStoredSave } from '../../core/save';
import oblasts from '../../data/geo/ukraine-oblasts.json';
import { selectStartOblasts, shouldShowStartScreen } from './startOblasts';

describe('стартові області', () => {
  it('показує лише області з полями та узгоджені з геоданими назви', () => {
    const options = selectStartOblasts();
    const names = new Map(oblasts.features.map(({ id, name }) => [id, name]));
    expect(options).toHaveLength(26);
    expect(options.some(({ id }) => id === 'UA-30')).toBe(false);
    expect(options.reduce((sum, option) => sum + option.fieldCount, 0)).toBe(1749);
    for (const option of options) {
      expect(names.get(option.id)).toBe(option.name);
      expect(option.fieldCount).toBeGreaterThan(0);
    }
  });

  describe('показ стартового екрана', () => {
    const keys = ['sadyba.save.v37', 'sadyba.save.v36', 'sadyba.save.v27'];
    function show(entries: [string, string][], saveDisabled = false): boolean {
      const values = new Map(entries);
      const storage = { getItem: (key: string) => values.get(key) ?? null };
      return shouldShowStartScreen({
        hasSave: readStoredSave(storage, 'sadyba.save.v39', keys) !== null,
        hasBackup: readStoredSave(storage, 'sadyba.save.v39.backup', keys.map((key) => `${key}.backup`)) !== null,
        saveDisabled,
      });
    }

    it('показує екран лише за відсутності збережень і з увімкненим записом', () => {
      expect(show([])).toBe(true);
      expect(show([], true)).toBe(false);
      for (const key of ['sadyba.save.v39', ...keys, 'sadyba.save.v27.backup']) {
        expect(show([[key, 'saved']])).toBe(false);
      }
      expect(show([['sadyba.save.v39', '']])).toBe(false);
      expect(show([['sadyba.save.v39', 'corrupted']])).toBe(false);
    });
  });

  it('сортує за українською назвою без адміністративного префікса', () => {
    const keys = selectStartOblasts().map(({ name }) => name.replace(/^(м\. |АР )/, ''));
    expect(keys).toEqual([...keys].sort(new Intl.Collator('uk').compare));
    expect(keys.indexOf('Крим')).toBe(keys.indexOf('Кіровоградська') + 1);
    expect(keys.indexOf('Севастополь')).toBe(keys.indexOf('Сумська') - 1);
  });

  it('показує оренду, клімат і прогноз першого циклу для стартових областей', () => {
    const options = selectStartOblasts();
    const kyiv = options.find(({ id }) => id === 'UA-32')!;
    const odesa = options.find(({ id }) => id === 'UA-51')!;
    expect(kyiv.rentUahPerHaYear).toBe(13_000);
    expect(kyiv.annualPrecipMm).toBeGreaterThan(0);
    expect(kyiv.bestCrop.cropId).toBe('C-08');
    expect(odesa.julyMeanC).toBeGreaterThan(0);
    expect(odesa.rentLabel).toContain('S7');
  });
});
