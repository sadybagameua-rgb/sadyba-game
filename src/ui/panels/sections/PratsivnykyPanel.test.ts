import { describe, expect, it } from 'vitest';
import { createStaffedState } from '../../../testUtils/staffingFixture';
import { selectHireOffers, selectStaff } from '../../selectors/staff';
import { renderPratsivnykyPanel } from './PratsivnykyPanel';

describe('екран працівників', () => {
  it('показує портрети, втому та причину недоступного навчання', () => {
    const state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    worker.grade = 5;
    worker.fatiguePct = 85;
    const markup = renderPratsivnykyPanel(selectStaff(state), selectHireOffers(state, {}), state,
      { selectedWorkerId: worker.workerId, confirmWorkerId: null, confirmTrainWorkerId: null, grades: {} }, '#/pratsivnyky');
    expect(markup).toContain('portrait-sm');
    expect(markup).toContain('portrait-lg');
    expect(markup).toContain('aria-valuenow="85"');
    expect(markup).toContain('data-staff-train=');
    expect(markup).toContain('disabled aria-disabled="true"');
    expect(markup).toContain('Досягнуто найвищого розряду');
  });
});
