import { expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { makeWorker } from '../../testUtils/workerFixture';
import { selectNavigation } from './navigation';

it('показує шість або дев’ять вкладок і всі дванадцять розділів', () => {
  const state = createInitialState();
  state.workers = [makeWorker({ workerId: 'w1', specialtyId: 'S-01', raise: { requestedSalaryUah: 30000, sinceMinute: 0 } })];
  const phone = selectNavigation(state, '#/mapa/hospodarstvo/sklad', { unreadJournal: 0, layout: 'phone' });
  expect(phone.dock.map(({ id }) => id)).toEqual(['mapa', 'polya', 'tekhnika', 'pratsivnyky', 'sklady', 'bazar']);
  expect(phone.sections).toHaveLength(12);
  expect(phone.sections.find(({ id }) => id === 'sklady')?.active).toBe(true);
  expect(phone.sections.find(({ id }) => id === 'pratsivnyky')?.attention).toBe(1);
  const desktop = selectNavigation(state, '#/zemlia', { unreadJournal: 0, layout: 'desktop' });
  expect(desktop.dock.map(({ id }) => id)).toEqual([
    'mapa', 'zemlia', 'polya', 'tekhnika', 'pratsivnyky', 'tvaryny', 'sklady', 'bazar', 'finansy',
  ]);
  expect(desktop.sections.find(({ id }) => id === 'zemlia')?.active).toBe(true);
});
