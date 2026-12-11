import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { makeWorker } from '../../testUtils/workerFixture';
import { MORE_NAV, PRIMARY_NAV, selectNavigation } from './navigation';

describe('навігація v3', () => {
  it('показує п’ять основних пунктів і «Ще» у визначеному порядку', () => {
    const navigation = selectNavigation(createInitialState(), '#/dvir', { unreadJournal: 0 });
    expect(navigation.primary.map((item) => item.id)).toEqual(PRIMARY_NAV);
    expect(navigation.more.map((item) => item.id)).toEqual(MORE_NAV);
    expect(navigation.primary.map((item) => item.label)).toEqual(['Мапа', 'Садиба', 'Поля', 'Техніка', 'Працівники']);
    expect(navigation.primary[4]?.shortLabel).toBe('Люди');
  });

  it('позначає активні маршрути без активації дії журналу чи налаштувань', () => {
    const state = createInitialState();
    const bazar = selectNavigation(state, '#/bazar', { unreadJournal: 0 });
    expect(bazar.more.find((item) => item.id === 'bazar')?.active).toBe(true);
    expect(bazar.moreActive).toBe(true);

    const storage = selectNavigation(state, '#/dvir/sklad', { unreadJournal: 0 });
    expect(storage.primary.find((item) => item.id === 'dvir')?.active).toBe(true);
    expect(storage.moreActive).toBe(false);

    const fields = selectNavigation(state, '#/polya/stan', { unreadJournal: 0 });
    expect(fields.primary.find((item) => item.id === 'polya')?.active).toBe(true);
  });

  it('показує увагу працівників і непрочитані записи журналу', () => {
    const state = createInitialState();
    state.workers = [makeWorker({
      workerId: 'w1',
      specialtyId: 'S-01',
      raise: { requestedSalaryUah: 30000, sinceMinute: 0 },
    })];
    const navigation = selectNavigation(state, '#/dvir', { unreadJournal: 3 });
    expect(navigation.primary.find((item) => item.id === 'pratsivnyky')?.attention).toBe(1);
    expect(navigation.more.find((item) => item.id === 'journal')?.attention).toBe(3);
    expect(navigation.moreAttention).toBe(3);
  });
});
