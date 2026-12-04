import { expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { formatMoney } from '../../format';
import { renderPolyaPanel } from './PolyaPanel';

it('показує порожню історію без демонстраційних записів', () => {
  const html = renderPolyaPanel(createInitialState(), '#/polya/istoriya');
  expect(html).toContain('Записів ще немає');
  expect(html).not.toContain('Господарство створено');
});

it('показує суми та дату, виводить текст журналу без виконання HTML', () => {
  const state = createInitialState();
  state.ledger.push({ key: 'rent', minute: 420, kind: 'EXPENSE', currency: 'UAH', amount: 360000, description: 'Оренда поля на сезон' });
  state.eventLog.push('2026-03-01 07:00 — FIELD-01 <img src=x onerror=alert(1)>');
  const html = renderPolyaPanel(state, '#/polya/istoriya');
  expect(html).toContain(`−${formatMoney(360000)}`);
  expect(html).toContain('1 березня 2026');
  expect(html).toContain('&lt;img');
  expect(html).not.toContain('<img');
});

it('показує назву операції замість коду завдання, не змінюючи журнал ядра', () => {
  const state = createInitialState();
  state.eventLog.push('2026-03-01 19:00 — Завдання завершено: SOIL_ANALYSIS.', '2026-03-03 07:00 — Завдання завершено: HARVEST.');
  const log = [...state.eventLog];
  const html = renderPolyaPanel(state, '#/polya/istoriya');
  expect(html).toContain('Завдання завершено: Аналіз ґрунту.');
  expect(html).toContain('Завдання завершено: Збір.');
  expect(html).not.toMatch(/SOIL_ANALYSIS|HARVEST/);
  expect(state.eventLog).toEqual(log);
});
