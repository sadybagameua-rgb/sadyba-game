import { expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { migrateToV41 } from '../../core/saveV41Migration';
import { selectTodo } from '../selectors/todo';
import { renderTodoNextStep } from './TodoList';

it('на телефоні показує до трьох додаткових рядків і зберігає посилання на всі справи', () => {
  const state = migrateToV41(createInitialStateV40());
  for (let index = 2; index <= 6; index += 1) state.fields.push({ ...structuredClone(state.fields[0]!), fieldId: `FIELD-${index}` });
  const html = renderTodoNextStep(selectTodo(state), '', true, true);
  expect(html.match(/class="todo-row"/g)).toHaveLength(3);
  expect(html).toContain('aria-expanded="true"');
  expect(html).toContain('Усі справи — Господарство · Справи');
  expect(html.replace(/<[^>]+>/g, '')).not.toMatch(/FIELD-/);
  expect(renderTodoNextStep([], 'Наступна подія', false, true)).toContain('Наступна подія');
  expect(renderTodoNextStep([], 'Наступна подія', false, true)).toContain('href="#/mapa/hospodarstvo/kalendar"');
});
