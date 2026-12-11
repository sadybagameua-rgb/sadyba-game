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
  expect(html).toContain('Аналіз ґрунту завершено.');
  expect(html).toContain('Збирання завершено.');
  expect(html).not.toMatch(/SOIL_ANALYSIS|HARVEST/);
  expect(state.eventLog).toEqual(log);
});

it('прибирає коди полів, культур і партій з історії', () => {
  const state = createInitialState();
  state.ledger.push({
    key: 'sale', minute: 10, kind: 'INCOME', currency: 'UAH', amount: 100,
    description: 'Продаж партії BATCH-10-C-08',
  });
  state.batches.push({
    batchId: 'BATCH-10-C-08', skuCode: 'SKU-26', quantityTons: 1, reservedTons: 0,
    moisturePct: 12, qualityPct: 96, harvestedAtMinute: 0, expiresAtMinute: 90_000, storageId: 'ST-LOCAL',
  });
  state.eventLog.push('2026-03-01 07:00 — Поле FIELD-01 орендовано на рік.');

  const html = renderPolyaPanel(state, '#/polya/istoriya');

  expect(html).toContain('Продаж урожаю');
  expect(html).toContain('Стартове поле орендовано на рік.');
  const visibleText = html.replace(/<[^>]*>/g, ' ');
  expect(visibleText).not.toMatch(/FIELD-01|BATCH-10-C-08|C-08/);
});
