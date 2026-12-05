import type { HireOfferView, StaffMemberView } from '../../selectors/staff';
import type { WorldState } from '../../../core/types';
import { formatMoney } from '../../format';
import { renderBadge, renderButton, renderCard } from '../../components';

export interface PratsivnykyUiState {
  selectedWorkerId: string | null;
  confirmWorkerId: string | null;
  grades: Partial<Record<string, 1|2|3|4|5>>;
}

export function renderPratsivnykyPanel(
  staff: { members: StaffMemberView[]; monthlyPayrollUah: number; payrollArrearsUah: number; nextPayrollDate: string },
  offers: HireOfferView[],
  state: WorldState,
  ui: PratsivnykyUiState,
): string {
  const hiring = window.location.hash === '#/pratsivnyky/naimannia';
  const tabs = `<nav class="staff-tabs" aria-label="Розділи працівників"><a class="staff-tab" href="#/pratsivnyky" ${!hiring ? 'aria-current="page"' : ''}>Штат (${staff.members.length})</a><a class="staff-tab" href="#/pratsivnyky/naimannia" ${hiring ? 'aria-current="page"' : ''}>Наймання</a></nav>`;
  if (!hiring) {
    if (ui.selectedWorkerId && !staff.members.some((member) => member.workerId === ui.selectedWorkerId)) ui.selectedWorkerId = staff.members[0]?.workerId ?? null;
    const selected = staff.members.find((member) => member.workerId === ui.selectedWorkerId) ?? staff.members[0];
    const list = staff.members.map((member) => renderCard(`
      <span class="staff-avatar">${member.name.split(/\s+/).map((word) => word[0]).join('').slice(0, 2).toUpperCase()}</span>
      <strong>${member.name}</strong><small>Розряд ${member.grade}</small><span>${formatMoney(member.monthlySalaryUah)}/міс.</span>
      ${renderBadge(member.busy ? member.assignment : 'Вільний', member.busy ? 'staff-badge status-working' : 'staff-badge status-idle')}
    `, 'staff-list-item', 'section', ` data-staff-member="${member.workerId}" data-focus-key="staff-${member.workerId}"`)).join('');
    const card = selected ? `
      <section class="staff-detail-card">
        <span class="staff-avatar large">${selected.name.split(/\s+/).map((word) => word[0]).join('').slice(0, 2).toUpperCase()}</span>
        <h2>${selected.name}</h2><p>Розряд ${selected.grade} · ${formatMoney(selected.monthlySalaryUah)}/міс.</p>
        <p>Поточне завдання: ${selected.assignment}</p>
        <h3>Керує технікою</h3><div>${selected.machines.map((machine) => `<p><a href="#/tekhnika">${machine.name}</a> · у парку: ${machine.ownedCount}</p>`).join('')}</div>
        ${ui.confirmWorkerId === selected.workerId ? `<div class="staff-confirm" role="alert"><p>Звільнити ${selected.name}: розрахунок ${formatMoney(selected.fire.settlementUah)} · залишок після: ${formatMoney(state.balance.UAH - selected.fire.settlementUah)}</p>${renderButton({ className: 'staff-action', attributes: ' data-staff-confirm', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-staff-cancel', content: 'Скасувати' })}</div>` : ''}
        ${renderButton({ className: 'staff-action danger', attributes: ` data-staff-fire="${selected.workerId}" ${selected.fire.enabled ? '' : 'disabled'} aria-describedby="fire-${selected.workerId}"`, content: 'Звільнити' })}
        ${selected.fire.reason ? `<small id="fire-${selected.workerId}">${selected.fire.reason}</small>` : ''}
      </section>` : `<section class="staff-detail-card staff-empty"><h2>У штаті поки нікого.</h2><p><a href="#/pratsivnyky/naimannia">Перейти до наймання</a></p></section>`;
    return `<section class="staff-panel"><header><h1>Працівники</h1><p>Фонд оплати: ${formatMoney(staff.monthlyPayrollUah)}/міс. · наступна виплата ${staff.nextPayrollDate}</p><p class="${staff.payrollArrearsUah > 0 ? 'staff-arrears' : ''}">Борг із зарплати ${formatMoney(staff.payrollArrearsUah)}</p></header>${tabs}<div class="staff-layout"><div class="staff-list" aria-label="Працівники">${list}</div>${card}</div></section>`;
  }
  const rows = offers.map((offer) => `
    ${renderCard(`
      <strong>${offer.name}</strong>
      <label>Розряд <select data-staff-grade="${offer.specialtyId}" aria-label="Розряд: ${offer.name}">${[1,2,3,4,5].map((grade) => `<option value="${grade}" ${(ui.grades[offer.specialtyId] ?? 3) === grade ? 'selected' : ''}>${grade}</option>`).join('')}</select></label>
      <span data-staff-salary="${offer.specialtyId}">${formatMoney(offer.salaryByGrade[(ui.grades[offer.specialtyId] ?? 3) - 1]!)}\/міс.</span>
      ${renderButton({ className: 'staff-action', attributes: ` data-staff-hire="${offer.specialtyId}" ${offer.hire.enabled ? '' : 'disabled'} aria-describedby="hire-${offer.specialtyId}"`, content: offer.hired ? 'У штаті' : 'Найняти' })}
      ${offer.hire.reason ? `<small id="hire-${offer.specialtyId}">${offer.hire.reason}</small>` : ''}
    `, 'staff-offer-row', 'section', ` data-staff-offer="${offer.specialtyId}"`)}
  `).join('');
  return `<section class="staff-panel"><header><h1>Працівники</h1></header>${tabs}<div class="staff-hire-list">${rows}</div></section>`;
}
