import { describe, expect, it } from 'vitest';
import { executeCommand } from '../../core/engine';
import { createInitialState } from '../../core/initialState';
import type { Command, WorldState } from '../../core/types';
import { selectFieldHistory } from './fieldHistory';

function run(state: WorldState, command: Command): WorldState {
  const result = executeCommand(state, command);
  if (!result.ok) throw new Error(result.code);
  return result.state;
}

describe('історія поля', () => {
  it('порожня до польових подій', () => {
    expect(selectFieldHistory(createInitialState(), 'FIELD-01')).toEqual([]);
    expect(selectFieldHistory(createInitialState(), 'FIELD-02')).toEqual([]);
  });

  it('збирає події й витрати команд у хронологічному порядку, без добових звітів', () => {
    let state = createInitialState();
    state = run(state, { commandKey: 'rent', commandType: 'RENT_FIELD', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute });
    state = run(state, { commandKey: 'soil', commandType: 'ANALYZE_SOIL', payload: { fieldId: 'FIELD-01' }, issuedAtGameMinute: state.gameMinute });
    state = run(state, { commandKey: 'time', commandType: 'ADVANCE_TIME', payload: { minutes: 1440 }, issuedAtGameMinute: state.gameMinute });
    const before = structuredClone(state);
    const history = selectFieldHistory(state, 'FIELD-01');
    expect(history.filter((entry) => entry.source === 'ledger').map((entry) => entry.text)).toEqual(['Оренда поля на рік', 'Аналіз ґрунту']);
    expect(history.at(-1)?.text).toBe('Завдання завершено: SOIL_ANALYSIS.');
    expect(history.at(-1)?.gameMinute).toBe(720);
    expect(history.some((entry) => entry.text.startsWith('Добове'))).toBe(false);
    expect(state).toEqual(before);
  });

  it('фільтрує чужі події та леджер, а продаж пов’язує з наявною партією', () => {
    const state = createInitialState();
    state.eventLog.push(
      'Аналіз ґрунту запущено.', 'Підрядник розпочав посівну операцію.',
      'Комбайнування підрядником розпочато.', 'Завдання завершено: HARVEST.',
      'FIELD-02 орендовано.', 'Невідома подія FIELD-01.',
      'Завдання завершено: DELIVERY.', 'Нараховано зарплату: 100 UAH.', 'Кури дали яйця.',
    );
    state.batches.push({ batchId: 'BATCH-1-C-03', skuCode: 'SKU-21', quantityTons: 0, reservedTons: 0, moisturePct: 14, qualityPct: 95, harvestedAtMinute: 0, expiresAtMinute: 100, storageId: 'ST-LOCAL' });
    for (const [index, description] of ['Посів C-03', 'Підрядник на жнива', 'Продаж партії BATCH-1-C-03', 'Продаж партії UNKNOWN', 'Місячний фонд оплати праці', 'Продаж яєць · партія EGG', 'Рейс M-22'].entries()) {
      state.ledger.push({ key: String(index), minute: index, kind: 'EXPENSE', currency: 'UAH', amount: 10, description });
    }
    const history = selectFieldHistory(state, 'FIELD-01');
    expect(history).toHaveLength(8);
    expect(history.filter((entry) => entry.source === 'ledger').map((entry) => entry.text)).toEqual(['Посів C-03', 'Підрядник на жнива', 'Продаж партії BATCH-1-C-03']);
    expect(history.some((entry) => /FIELD-02|зарплату|Кури|DELIVERY/.test(entry.text))).toBe(false);
  });
});
