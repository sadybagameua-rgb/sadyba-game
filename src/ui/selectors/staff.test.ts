import { describe, expect, it } from 'vitest';
import { createStaffedState } from '../../testUtils/staffingFixture';
import { finalSettlementUah } from '../../core/staffing';
import { selectStaff, selectHireOffers } from './staff';
import { executeCommand } from '../../core/engine';

describe('селектор персоналу', () => {
  it('показує доступні дії для прохання та заяви', () => {
    const state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    worker.raise = { requestedSalaryUah: 30000, sinceMinute: state.gameMinute };
    let member = selectStaff(state).members.find((item) => item.workerId === worker.workerId)!;
    expect(member.raise?.daysLeft).toBe(7);
    expect(member.raise?.grant.enabled).toBe(true);
    expect(member.raise?.decline.enabled).toBe(true);
    worker.raise = null;
    worker.notice = { reason: 'PAY', untilMinute: state.gameMinute + 14 * 1440 };
    member = selectStaff(state).members.find((item) => item.workerId === worker.workerId)!;
    expect(member.notice?.retain?.enabled).toBe(true);
    worker.notice.reason = 'OVERLOAD';
    expect(selectStaff(state).members.find((item) => item.workerId === worker.workerId)?.notice?.retain).toBeNull();
  });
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

  it('показує ідентичність, досвід і стан навчання', () => {
    let state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    let member = selectStaff(state).members.find((item) => item.workerId === worker.workerId)!;
    expect(member.fullName.split(' ')).toHaveLength(2);
    expect(member.portrait).toBeDefined();
    expect(member.hiredOn).toBe('2026-03-01');
    expect(member.workedHours).toBe(0);
    expect(member.train).toMatchObject({ enabled: true, costUah: 26160, targetGrade: 4 });
    const trained = executeCommand(state, { commandKey: 'train', commandType: 'TRAIN_WORKER', payload: { workerId: worker.workerId }, issuedAtGameMinute: state.gameMinute });
    state = trained.state;
    member = selectStaff(state).members.find((item) => item.workerId === worker.workerId)!;
    expect(member.training?.remainingDays).toBe(14);
    expect(member.assignment).toContain('На навчанні до');
    expect(member.train.enabled).toBe(false);
    expect(member.fire.enabled).toBe(false);
    expect(member.train.reason).toContain('навчанні');
    state.workers.find((item) => item.workerId === worker.workerId)!.fatiguePct = 85;
    expect(selectStaff(state).members.find((item) => item.workerId === worker.workerId)?.fatigue).toBe('exhausted');
  });

  it('блокує навчання найвищого розряду', () => {
    const state = createStaffedState();
    const worker = state.workers.find((item) => item.specialtyId === 'S-01')!;
    worker.grade = 5;
    const member = selectStaff(state).members.find((item) => item.workerId === worker.workerId)!;
    expect(member.train.enabled).toBe(false);
    expect(member.train.reason).toContain('найвищого розряду');
  });
});
