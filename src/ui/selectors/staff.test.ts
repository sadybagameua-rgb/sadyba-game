import { describe, expect, it } from 'vitest';
import { createStaffedState } from '../../testUtils/staffingFixture';
import { finalSettlementUah } from '../../core/staffing';
import { selectStaff, selectHireOffers } from './staff';

describe('селектор персоналу', () => {
  it('підсумовує фонд, зарплату й наступну виплату', () => {
    const state = createStaffedState();
    const view = selectStaff(state);
    expect(view.monthlyPayrollUah).toBe(view.members.reduce((sum, member) => sum + member.monthlySalaryUah, 0));
    expect(view.nextPayrollDate).toBe('2026-04-01');
  });

  it('показує розрахунок звільнення і розряди найму', () => {
    const state = createStaffedState();
    const member = selectStaff(state).members.find((item) => item.specialtyId === 'S-01')!;
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    expect(member.fire.settlementUah).toBe(finalSettlementUah(state, worker));
    expect(selectHireOffers(state, {})[0]?.salaryByGrade).toEqual([19680, 21600, 24000, 26160, 28320]);
  });

  it('блокує найм уже зайнятої спеціальності', () => {
    const state = createStaffedState();
    expect(selectHireOffers(state, {})[0]?.hire.enabled).toBe(false);
  });

  it('наступна виплата переходить через рік', () => {
    expect(selectStaff(createStaffedState()).nextPayrollDate).toBe('2026-04-01');
  });
});
