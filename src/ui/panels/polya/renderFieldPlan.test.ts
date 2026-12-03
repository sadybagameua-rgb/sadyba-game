import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import type { FieldTask } from '../../../core/types';
import { selectFields } from '../../selectors/fields';
import { taskDone } from '../../selectors/taskProgress';
import { renderFieldPlan } from './renderFieldPlan';

const field = selectFields(createInitialState())[0];
if (!field) throw new Error('FIELD_VIEW_MISSING');

const task: FieldTask = {
  taskId: 'task', kind: 'SOWING', targetFieldId: 'FIELD-01',
  durationMinutes: 100, remainingMinutes: 100,
};

describe('план поля', () => {
  it.each(['FALLOW', 'SOIL_ANALYSIS', 'SOWN', 'GROWING', 'READY', 'HARVESTING'] as const)(
    'відображає стадію %s',
    (stage) => {
      expect(renderFieldPlan({ ...field, stage, cropId: stage === 'FALLOW' ? null : 'C-03' })).toMatchSnapshot();
    },
  );

  it.each([100, 42, 0])('показує виконану частку із залишком %s хв', (remainingMinutes) => {
    const svg = renderFieldPlan({ ...field, stage: 'SOWN', cropId: 'C-03', activeTask: { ...task, remainingMinutes } });
    expect(svg).toMatchSnapshot();
    expect(svg).toContain('class="polya-plan-remaining" clip-path="url(#field-plan-FIELD-01-remaining)"><g class="polya-plan-surface stage-fallow"');
    expect(svg).toContain('class="polya-plan-done" clip-path="url(#field-plan-FIELD-01-done)"><g class="polya-plan-surface stage-sown"');
    expect(svg).not.toMatch(/Техніка|machine|data-machine/i);
  });

  it.each([100, 42, 0])('залишає стиглу культуру на незбираній частці із залишком %s хв', (remainingMinutes) => {
    const svg = renderFieldPlan({
      ...field, stage: 'HARVESTING', cropId: 'C-03',
      activeTask: { ...task, kind: 'HARVEST', remainingMinutes },
    });
    expect(svg).toMatchSnapshot();
    expect(svg).toContain('class="polya-plan-remaining" clip-path="url(#field-plan-FIELD-01-remaining)"><g class="polya-plan-surface stage-ready"');
    expect(svg).toContain('class="polya-plan-done" clip-path="url(#field-plan-FIELD-01-done)"><g class="polya-plan-surface stage-harvesting"');
  });

  it('обмежує частку та не малює її без задачі', () => {
    expect(taskDone({ ...task, remainingMinutes: 200 })).toBe(0);
    expect(taskDone({ ...task, remainingMinutes: -1 })).toBe(1);
    expect(taskDone({ ...task, durationMinutes: 0 })).toBe(0);
    expect(renderFieldPlan(field)).not.toContain('polya-plan-done');
  });

  it('розрізняє візерунок сої та ячменю на стадії росту', () => {
    const soy = renderFieldPlan({ ...field, stage: 'GROWING', cropId: 'C-08' });
    const barley = renderFieldPlan({ ...field, stage: 'GROWING', cropId: 'C-03' });
    expect(soy).not.toBe(barley);
    expect(soy).toMatchSnapshot();
  });
});
