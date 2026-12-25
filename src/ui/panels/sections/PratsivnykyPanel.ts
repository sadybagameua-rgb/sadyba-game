import type { HireOfferView, StaffMemberView } from '../../selectors/staff';
import type { WorldState } from '../../../core/types';
import { formatGameDate, formatMoney, formatNumber, formatPercent } from '../../format';
import { renderBadge, renderButton, renderCard, renderLinkButton, renderPortrait, renderProgress, renderStatTile, renderSegmented } from '../../components';
import { assumptions } from '../../../core/config';
import { selectStaffPortrait } from '../../selectors/staffPortrait';
import { workerIdentity } from '../../selectors/workerIdentity';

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
  const tabs = `<div class="staff-tabs">${renderSegmented({
    label: 'Розділи працівників',
    dataAttr: 'data-section-hash',
    items: [
      { id: '#/pratsivnyky', label: `Штат (${staff.members.length})`, href: '#/pratsivnyky', active: !hiring },
      { id: '#/pratsivnyky/naimannia', label: 'Наймання', href: '#/pratsivnyky/naimannia', active: hiring },
    ],
  })}</div>`;
  if (!hiring) {
    if (ui.selectedWorkerId && !staff.members.some((member) => member.workerId === ui.selectedWorkerId)) ui.selectedWorkerId = staff.members[0]?.workerId ?? null;
    const selected = staff.members.find((member) => member.workerId === ui.selectedWorkerId) ?? staff.members[0];
    const list = staff.members.map((member) => renderCard(`
      ${renderPortrait(member.portrait, { label: member.fullName, size: 'sm', src: selectStaffPortrait(member.specialtyId) })}
      <strong>${member.fullName}</strong><small>${member.name} · розряд ${member.grade}</small><span>${formatMoney(member.monthlySalaryUah)}/міс.</span>
      ${renderBadge(member.sickUntilDate ? member.assignment : member.busy ? member.assignment : 'Вільний', member.sickUntilDate ? 'staff-badge status-broken' : member.busy ? 'staff-badge status-working' : 'staff-badge status-idle')}
      ${renderBadge(`Настрій: ${member.moodText}`, 'staff-badge')}
      ${member.raise || member.notice ? '<span data-staff-attention aria-label="Потрібна увага">!</span>' : ''}
    `, 'staff-list-item', 'section', ` role="button" tabindex="0" data-staff-member="${member.workerId}" data-focus-key="staff-${member.workerId}"`)).join('');
    const card = selected ? `
      <section class="staff-detail-card">
        ${renderPortrait(selected.portrait, { label: selected.fullName, size: 'lg', src: selectStaffPortrait(selected.specialtyId) })}
        <h2>${selected.fullName}</h2><p>${selected.name} · розряд ${selected.grade} · ${formatMoney(selected.monthlySalaryUah)}/міс.</p>
        <p>У штаті з ${formatGameDate(selected.hiredOn)}</p><p>Відпрацьовано: ${formatNumber(selected.workedHours)} год</p>
        <p>Втома: ${formatPercent(selected.fatiguePct)}</p>
        ${renderProgress({ className: 'staff-progress', label: 'Втома', value: selected.fatiguePct, text: '', fillClass: `staff-progress-fill fatigue-${selected.fatigue}`, labelClass: 'staff-progress-label' })}
        ${renderBadge(selected.fatigueText, `staff-badge fatigue-${selected.fatigue}`)}
        <p>Характер: ${selected.temperamentText} · настрій: ${selected.moodText} (${formatPercent(selected.moodPct)})</p>
        ${renderProgress({ className: 'staff-progress', label: 'Настрій', value: selected.moodPct, text: '', fillClass: 'staff-progress-fill', labelClass: 'staff-progress-label' })}
        <p>Очікувана оплата: ${formatMoney(selected.expectedSalaryUah)}/міс.${selected.underpaid ? ' · нижче очікуваної' : ''}</p>
        ${selected.raise ? `<section data-staff-raise="${selected.workerId}"><p>Просить ${formatMoney(selected.raise.requestedSalaryUah)}/міс. · відповісти за ${selected.raise.daysLeft} діб, до ${formatGameDate(selected.raise.responseDate)}</p>${renderButton({ className: 'staff-action', availability: selected.raise.grant, reasonId: 'raise-grant-reason', attributes: ` data-staff-raise-grant="${selected.workerId}"`, content: 'Підвищити оклад' })}${renderButton({ className: 'staff-action secondary', availability: selected.raise.decline, reasonId: 'raise-decline-reason', attributes: ` data-staff-raise-decline="${selected.workerId}"`, content: 'Відмовити' })}<small>Після відмови нове прохання можливе через ${assumptions.raiseCooldownDays} діб.</small></section>` : ''}
        ${selected.notice ? `<section data-staff-notice="${selected.workerId}" role="status"><p>Заява про звільнення: ${selected.notice.reasonText} · останній день ${formatGameDate(selected.notice.untilDate)}</p>${selected.notice.retain ? renderButton({ className: 'staff-action', availability: selected.notice.retain, reasonId: 'retain-reason', attributes: ` data-staff-retain="${selected.workerId}"`, content: 'Підвищити й утримати' }) : '<p>Дайте відпочити: зменште навантаження, щоб втома була нижче 80 %.</p>'}</section>` : ''}
        <p>Норма зміни: ${assumptions.shiftNormHours} год (КЗпП ст. 50)</p>
        <p>Поточне завдання: ${selected.assignment}</p>
        ${selected.sickUntilDate ? `<p role="status">Лікарняний до ${formatGameDate(selected.sickUntilDate)}. Найміть заміну або доручіть роботи підряднику.</p>` : ''}
        ${selected.training ? `<p>Навчання: розряд ${selected.grade} → ${selected.training.targetGrade}, до ${formatGameDate(selected.training.untilDate)} (ще ${selected.training.remainingDays} діб)</p>` : ''}
        <h3>Керує технікою</h3><div>${selected.machines.map((machine) => `<p><a href="#/tekhnika">${machine.name}</a> · у парку: ${machine.ownedCount}</p>`).join('')}</div>
        ${ui.confirmTrainWorkerId === selected.workerId ? `<div class="staff-confirm" role="alert"><p>Навчати ${selected.fullName}: ${formatMoney(selected.train.costUah)} · залишок після: ${formatMoney(state.balance.UAH - selected.train.costUah)}</p>${renderButton({ className: 'staff-action', attributes: ' data-staff-train-confirm', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-staff-train-cancel', content: 'Скасувати' })}</div>` : ''}
        ${renderButton({ className: 'staff-action', availability: selected.train, reasonId: `train-reason-${selected.workerId}`, attributes: ` data-staff-train="${selected.workerId}" data-focus-key="train-${selected.workerId}"`, content: selected.train.targetGrade === null ? 'Навчати · найвищий розряд' : `Навчати → розряд ${selected.train.targetGrade} · ${formatMoney(selected.train.costUah)}` })}
        ${ui.confirmWorkerId === selected.workerId ? `<div class="staff-confirm" role="alert"><p>Звільнити ${selected.fullName}: розрахунок ${formatMoney(selected.fire.settlementUah)} · залишок після: ${formatMoney(state.balance.UAH - selected.fire.settlementUah)}</p>${renderButton({ className: 'staff-action', attributes: ' data-staff-confirm', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-staff-cancel', content: 'Скасувати' })}</div>` : ''}
        ${renderButton({ className: 'staff-action danger', availability: selected.fire, reasonId: `fire-${selected.workerId}`, attributes: ` data-staff-fire="${selected.workerId}"`, content: 'Звільнити' })}
      </section>` : `<section class="staff-detail-card staff-empty"><h2>У штаті поки нікого.</h2>${renderLinkButton({ className: 'staff-action', href: '#/pratsivnyky/naimannia', content: 'До наймання' })}</section>`;
    return `<section class="staff-panel"><header><h2 class="sr-only">Працівники</h2><div class="section-summary-grid">${renderStatTile({ label: 'Фонд оплати', value: `${formatMoney(staff.monthlyPayrollUah)}/міс.`, hint: `Наступна виплата: ${formatGameDate(staff.nextPayrollDate)}` })}${renderStatTile({ label: 'Борг із зарплати', value: formatMoney(staff.payrollArrearsUah) })}</div></header>${tabs}<div class="staff-layout"><div class="staff-list" aria-label="Працівники">${list}</div>${card}</div></section>`;
  }
  const rows = offers.map((offer) => `
    ${renderCard(`
      ${offer.specialtyId === 'S-01' ? renderPortrait(workerIdentity(state.seed, { workerId: 'hire-S-01', specialtyId: 'S-01', hiredAtMinute: state.gameMinute }).portrait, { label: offer.name, size: 'md', src: selectStaffPortrait(offer.specialtyId) }) : ''}
      <strong>${offer.name}</strong>
      <label>Розряд <select data-staff-grade="${offer.specialtyId}" aria-label="Розряд: ${offer.name}">${[1,2,3,4,5].map((grade) => `<option value="${grade}" ${(ui.grades[offer.specialtyId] ?? 3) === grade ? 'selected' : ''}>${grade}</option>`).join('')}</select></label>
      <span data-staff-salary="${offer.specialtyId}">${formatMoney(offer.salaryByGrade[(ui.grades[offer.specialtyId] ?? 3) - 1]!)}/міс.</span>
      <p>Очікуваний настрій: ${offer.startMoodText} · ${formatPercent(offer.startMoodPct)}. Характер: ${offer.temperamentText}.</p>
      ${offer.machinesOwned > 0 && offer.hire.enabled ? `<p>Без ${offer.name.toLocaleLowerCase('uk-UA')} власна техніка стоїть. Найміть оператора для цього парку.</p>` : ''}
      ${renderButton({ className: 'staff-action', availability: offer.hire, reasonId: `hire-${offer.specialtyId}`, attributes: ` data-staff-hire="${offer.specialtyId}" data-focus-key="hire-${offer.specialtyId}"`, content: offer.hired && !offer.hire.enabled ? 'У штаті' : 'Найняти' })}
    `, 'staff-offer-row', 'section', ` data-staff-offer="${offer.specialtyId}"`)}
  `).join('');
  return `<section class="staff-panel"><header><h2 class="sr-only">Працівники</h2><div class="section-summary-grid">${renderStatTile({ label: 'Фонд оплати', value: `${formatMoney(staff.monthlyPayrollUah)}/міс.` })}${renderStatTile({ label: 'Борг із зарплати', value: formatMoney(staff.payrollArrearsUah) })}</div></header>${tabs}<div class="staff-hire-list">${rows}</div></section>`;
}
