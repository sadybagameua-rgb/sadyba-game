import { expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { selectFleet, selectMachineOffers } from '../../selectors/fleet';
import { renderTekhnikaPanel } from './TekhnikaPanel';

it('renders the fleet summary, segmented routes, and an actionable empty state', () => {
  const state = createInitialState();
  const html = renderTekhnikaPanel(selectFleet(state), selectMachineOffers(state), state, {
    selectedUnitId: null, viewerOpen: false, confirm: null,
  });
  expect(html).toContain('<h2 class="sr-only">Техніка</h2>');
  expect(html).toContain('data-section-hash="#/tekhnika"');
  expect(html).toContain('data-section-hash="#/tekhnika/kupivlia"');
  expect(html).toContain('role="tablist"');
  expect(html).toContain('Техніки ще немає.');
  expect(html).toContain('class="staff-action" href="#/tekhnika/kupivlia"');
  expect(html).not.toContain('<h1>');
});
