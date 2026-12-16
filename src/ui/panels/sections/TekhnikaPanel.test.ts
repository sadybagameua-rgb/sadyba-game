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
  expect(html).toContain('<nav class="segmented" aria-label="Розділи техніки">');
  expect(html).toContain('href="#/tekhnika" aria-current="page"');
  expect(html).toContain('Техніки ще немає.');
  expect(html).toMatch(/class="[^"]*\bstaff-action\b[^"]*" href="#\/tekhnika\/kupivlia"/);
  expect(html).not.toContain('<h1>');
  const buying = renderTekhnikaPanel(selectFleet(state), selectMachineOffers(state), state, {
    selectedUnitId: null, viewerOpen: false, confirm: null,
  }, '#/tekhnika/kupivlia');
  expect(buying).toContain('href="#/tekhnika/kupivlia" aria-current="page"');
  expect(buying).toContain('data-fleet-offer=');
});
