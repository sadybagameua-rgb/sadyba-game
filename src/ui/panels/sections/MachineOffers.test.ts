import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../../core/initialState';
import { selectFleet, selectMachineOffers } from '../../selectors/fleet';
import { renderMachineOffers } from './MachineOffers';
import { renderTekhnikaPanel, type TekhnikaUiState } from './TekhnikaPanel';

const ui: TekhnikaUiState = { selectedUnitId: null, viewerOpen: false, work: null, confirm: null };

describe('парк і пропозиції техніки', () => {
  it('показує порожній парк і посилання на купівлю', () => {
    const state = createInitialState();
    const html = renderTekhnikaPanel(selectFleet(state), selectMachineOffers(state), state, { ...ui }, '#/tekhnika');
    expect(html).toContain('Техніки ще немає');
    expect(html).toContain('href="#/tekhnika/kupivlia"');
  });

  it('використовує ті самі купівлі на ринку та в парку, але показує диски першими на ринку', () => {
    const state = createInitialState();
    const offers = selectMachineOffers(state);
    const equipment = renderTekhnikaPanel(selectFleet(state), offers, state, { ...ui }, '#/tekhnika/kupivlia');
    const market = renderMachineOffers(offers, state, { ...ui }, true);
    for (const model of ['M-01', 'M-13', 'M-19']) {
      expect(equipment).toContain(`data-fleet-buy="${model}"`);
      expect(market).toContain(`data-fleet-buy="${model}"`);
    }
    expect(market.indexOf('data-fleet-offer="M-01"')).toBeLessThan(market.indexOf('data-fleet-offer="M-19"'));
    expect(market.indexOf('data-fleet-offer="M-19"')).toBeLessThan(market.indexOf('data-fleet-offer="M-13"'));
    expect(market).toContain('Для тракторів від 45 к.с.');
    expect(market).toContain('Для тракторів від 180 к.с.');
  });
});
