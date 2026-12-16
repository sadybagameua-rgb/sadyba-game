import { expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { migrateToV41 } from '../../core/saveV41Migration';
import { selectLoopStep } from './loopStep';
import { selectTodo } from './todo';

it('після дискування обраного поля пропонує культуру, не підміняючи аналіз ґрунту', () => {
  const state = createInitialStateV40();
  const field = { ...structuredClone(state.fields[0]!), fieldId: 'nearby', tenure: 'OWNED' as const, tilled: true };
  state.fields.push(field);
  expect(selectLoopStep(state, 'C-03', field.fieldId).id).toBe('CROP');
  expect(selectTodo(migrateToV41(state), field.fieldId)[0]).toMatchObject({
    id: 'field:nearby', primary: { attr: 'data-loop-focus-crop' },
  });
  field.plannedCropId = 'C-03';
  expect(selectLoopStep(state, 'C-03', field.fieldId, true).id).toBe('SOIL');
  expect(field.soilAnalyzed).toBe(false);
});
