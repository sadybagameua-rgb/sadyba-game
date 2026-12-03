import { describe, expect, it } from 'vitest';
import type { FieldTask } from '../../../core/types';
import { renderFieldProgress } from './renderFieldProgress';

const task: FieldTask = {
  taskId: 'task', kind: 'SOWING', targetFieldId: 'FIELD-01',
  durationMinutes: 100, remainingMinutes: 100,
};

describe('смуга операції', () => {
  it.each([[100, 0], [42, 58], [0, 100]])('показує залишок %i як %i %%', (remainingMinutes, percent) => {
    const progress = renderFieldProgress({ ...task, remainingMinutes });
    expect(progress).toContain(`aria-valuenow="${percent}"`);
    expect(progress).toContain(`Посів · ${percent} %`);
  });

  it('приховує смугу без активної задачі', () => {
    expect(renderFieldProgress(null)).toBe('');
  });

  it('називає аналіз і збір', () => {
    expect(renderFieldProgress({ ...task, kind: 'SOIL_ANALYSIS' })).toContain('Аналіз ґрунту · 0 %');
    expect(renderFieldProgress({ ...task, kind: 'HARVEST' })).toContain('Збір · 0 %');
  });
});
