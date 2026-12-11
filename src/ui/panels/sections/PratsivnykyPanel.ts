import type { HireOfferView, StaffMemberView } from '../../selectors/staff';
import type { WorldState } from '../../../core/types';
import { formatMoney } from '../../format';
import { renderBadge, renderButton, renderCard, renderPortrait, renderProgress } from '../../components';
import { assumptions } from '../../../core/config';

export interface PratsivnykyUiState {
  selectedWorkerId: string | null;
  confirmWorkerId: string | null;
  confirmTrainWorkerId: string | null;
  grades: Partial<Record<string, 1|2|3|4|5>>;
}

export function renderPratsivnykyPanel(
  staff: { members: StaffMemberView[]; monthlyPayrollUah: number; payrollArrearsUah: number; nextPayrollDate: string },
  offers: HireOfferView[],
  state: WorldState,
  ui: PratsivnykyUiState,
  hash: string = window.location.hash,
): string {
  const hiring = hash === '#/pratsivnyky/naimannia';
  const tabs = `<nav class="staff-tabs" aria-label="Розділи працівників"><a class="staff-tab" href="#/pratsivnyky" ${!hiring ? 'aria-current="page"' : ''}>Штат (${staff.members.length})</a><a class="staff-tab" href="#/pratsivnyky/naimannia" ${hiring ? 'aria-current="page"' : ''}>Наймання</a></nav>`;
  if (!hiring) {
    if (ui.selectedWorkerId && !staff.members.some((member) => member.workerId === ui.selectedWorkerId)) ui.selectedWorkerId = staff.members[0]?.workerId ?? null;
    const selected = staff.members.find((member) => member.workerId === ui.selectedWorkerId) ?? staff.members[0];
    const list = staff.members.map((member) => renderCard(`
      ${renderPortrait(member.portrait, { label: member.fullName, size: 'sm' })}
      <strong>${member.fullName}</strong><small>${member.name} · розряд ${member.grade}</small><span>${formatMoney(member.monthlySalaryUah)}/міс.</span>
      ${renderBadge(member.busy ? member.assignment : 'Вільний', member.busy ? 'staff-badge status-working' : 'staff-badge status-idle')}
      ${renderBadge(`Настрій: ${member.moodText}`, 'staff-badge')}
      ${member.raise || member.notice ? '<span data-staff-attention aria-label="Потрібна увага">!</span>' : ''}
    `, 'staff-list-item', 'section', ` role="button" tabindex="0" data-staff-member="${member.workerId}" data-focus-key="staff-${member.workerId}"`)).join('');
    const card = selected ? `
      <section class="staff-detail-card">
        ${renderPortrait(selected.portrait, { label: selected.fullName, size: 'lg' })}
        <h2>${selected.fullName}</h2><p>${selected.name} · розряд ${selected.grade} · ${formatMoney(selected.monthlySalaryUah)}/міс.</p>
        <p>У штаті з ${selected.hiredOn}</p><p>Відпрацьовано: ${selected.workedHours.toLocaleString('uk-UA')} год</p>
        <p>Втома: ${selected.fatiguePct.toLocaleString('uk-UA')} %</p>
        ${renderProgress({ className: 'staff-progress', label: 'Втома', value: selected.fatiguePct, text: '', fillClass: `staff-progress-fill fatigue-${selected.fatigue}`, labelClass: 'staff-progress-label' })}
        ${renderBadge(selected.fatigueText, `staff-badge fatigue-${selected.fatigue}`)}
        <p>Характер: ${selected.temperamentText} · настрій: ${selected.moodText} (${selected.moodPct.toLocaleString('uk-UA')} %)</p>
        ${renderProgress({ className: 'staff-progress', label: 'Настрій', value: selected.moodPct, text: '', fillClass: 'staff-progress-fill', labelClass: 'staff-progress-label' })}
        <p>Очікувана оплата: ${formatMoney(selected.expectedSalaryUah)}/міс.${selected.underpaid ? ' · нижче очікуваної' : ''}</p>
        ${selected.raise ? `<section data-staff-raise="${selected.workerId}"><p>Просить ${formatMoney(selected.raise.requestedSalaryUah)}/міс. · відповісти за ${selected.raise.daysLeft} діб, до ${selected.raise.responseDate}</p>${renderButton({ className: 'staff-action', attributes: ` data-staff-raise-grant="${selected.workerId}"`, content: 'Підвищити оклад' })}${renderButton({ className: 'staff-action secondary', attributes: ` data-staff-raise-decline="${selected.workerId}"`, content: 'Відмовити' })}<small>Після відмови нове прохання можливе через ${assumptions.raiseCooldownDays} діб.</small></section>` : ''}
        ${selected.notice ? `<section data-staff-notice="${selected.workerId}" role="status"><p>Заява про звільнення: ${selected.notice.reasonText} · останній день ${selected.notice.untilDate}</p>${selected.notice.retain ? renderButton({ className: 'staff-action', attributes: ` data-staff-retain="${selected.workerId}" ${selected.notice.retain.enabled ? '' : 'disabled'}`, content: 'Підвищити й утримати' }) : '<p>Дайте відпочити: зменште навантаження, щоб втома була нижче 80 %.</p>'}</section>` : ''}
        <p>Норма зміни: ${assumptions.shiftNormHours} год (КЗпП ст. 50)</p>
        <p>Поточне завдання: ${selected.assignment}</p>
        ${selected.training ? `<p>Навчання: розряд ${selected.grade} → ${selected.training.targetGrade}, до ${selected.training.untilDate} (ще ${selected.training.remainingDays} діб)</p>` : ''}
        <h3>Керує технікою</h3><div>${selected.machines.map((machine) => `<p><a href="#/tekhnika">${machine.name}</a> · у парку: ${machine.ownedCount}</p>`).join('')}</div>
        ${ui.confirmTrainWorkerId === selected.workerId ? `<div class="staff-confirm" role="alert"><p>Навчати ${selected.fullName}: ${formatMoney(selected.train.costUah)} · залишок після: ${formatMoney(state.balance.UAH - selected.train.costUah)}</p>${renderButton({ className: 'staff-action', attributes: ' data-staff-train-confirm', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-staff-train-cancel', content: 'Скасувати' })}</div>` : ''}
        ${renderButton({ className: 'staff-action', attributes: ` data-staff-train="${selected.workerId}" data-focus-key="train-${selected.workerId}" ${selected.train.enabled ? '' : 'disabled aria-disabled="true"'} aria-describedby="train-reason-${selected.workerId}"`, content: selected.train.targetGrade === null ? 'Навчати · найвищий розряд' : `Навчати → розряд ${selected.train.targetGrade} · ${formatMoney(selected.train.costUah)}` })}
        ${selected.train.reason ? `<small id="train-reason-${selected.workerId}">${selected.train.reason}</small>` : ''}
        ${ui.confirmWorkerId === selected.workerId ? `<div class="staff-confirm" role="alert"><p>Звільнити ${selected.fullName}: розрахунок ${formatMoney(selected.fire.settlementUah)} · залишок після: ${formatMoney(state.balance.UAH - selected.fire.settlementUah)}</p>${renderButton({ className: 'staff-action', attributes: ' data-staff-confirm', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-staff-cancel', content: 'Скасувати' })}</div>` : ''}
        ${renderButton({ className: 'staff-action danger', attributes: ` data-staff-fire="${selected.workerId}" ${selected.fire.enabled ? '' : 'disabled'} aria-describedby="fire-${selected.workerId}"`, content: 'Звільнити' })}
        ${selected.fire.reason ? `<small id="fire-${selected.workerId}">${selected.fire.reason}</small>` : ''}
      </section>` : `<section class="staff-detail-card staff-empty"><h2>У штаті поки нікого.</h2><p><a href="#/pratsivnyky/naimannia">Перейти до наймання</a></p></section>`;
    return `<section class="staff-panel"><header><h1>Працівники</h1><p>Фонд оплати: ${formatMoney(staff.monthlyPayrollUah)}/міс. · наступна виплата ${staff.nextPayrollDate}</p><p class="${staff.payrollArrearsUah > 0 ? 'staff-arrears' : ''}">Борг із зарплати ${formatMoney(staff.payrollArrearsUah)}</p></header>${tabs}<div class="staff-layout"><div class="staff-list" aria-label="Працівники">${list}</div>${card}</div></section>`;
  }
  const rows = offers.map((offer) => `
    ${renderCard(`
      <strong>${offer.name}</strong>
      <label>Розряд <select data-staff-grade="${offer.specialtyId}" aria-label="Розряд: ${offer.name}">${[1,2,3,4,5].map((grade) => `<option value="${grade}" ${(ui.grades[offer.specialtyId] ?? 3) === grade ? 'selected' : ''}>${grade}</option>`).join('')}</select></label>
      <span data-staff-salary="${offer.specialtyId}">${formatMoney(offer.salaryByGrade[(ui.grades[offer.specialtyId] ?? 3) - 1]!)}/міс.</span>
      ${renderButton({ className: 'staff-action', attributes: ` data-staff-hire="${offer.specialtyId}" ${offer.hire.enabled ? '' : 'disabled'} aria-describedby="hire-${offer.specialtyId}"`, content: offer.hired ? 'У штаті' : 'Найняти' })}
      ${offer.hire.reason ? `<small id="hire-${offer.specialtyId}">${offer.hire.reason}</small>` : ''}
    `, 'staff-offer-row', 'section', ` data-staff-offer="${offer.specialtyId}"`)}
  `).join('');
  return `<section class="staff-panel"><header><h1>Працівники</h1></header>${tabs}<div class="staff-hire-list">${rows}</div></section>`;
}
