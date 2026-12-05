import { describe, expect, it } from 'vitest';
import oblasts from '../../data/geo/ukraine-oblasts.json';
import { selectStartOblasts } from './startOblasts';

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

  it('сортує за українською назвою без адміністративного префікса', () => {
    const keys = selectStartOblasts().map(({ name }) => name.replace(/^(м\. |АР )/, ''));
    expect(keys).toEqual([...keys].sort(new Intl.Collator('uk').compare));
    expect(keys.indexOf('Крим')).toBe(keys.indexOf('Кіровоградська') + 1);
    expect(keys.indexOf('Севастополь')).toBe(keys.indexOf('Сумська') - 1);
  });
});
