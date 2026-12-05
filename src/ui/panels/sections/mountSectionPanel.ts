import type { SectionPanelContext } from '../lazySections';
import { selectFleet, selectMachineOffers } from '../../selectors/fleet';
import { selectStaff, selectHireOffers } from '../../selectors/staff';
import { renderTekhnikaPanel, type TekhnikaUiState } from './TekhnikaPanel';
import { renderPratsivnykyPanel, type PratsivnykyUiState } from './PratsivnykyPanel';
import { escapeHtml } from '../../html';
import './sections.css';

const tekhnikaUi: TekhnikaUiState = { selectedUnitId: null, confirm: null };
const pratsivnykyUi: PratsivnykyUiState = { selectedWorkerId: null, confirmWorkerId: null, confirmTrainWorkerId: null, grades: {} };
let boundHost: HTMLElement | null = null;

export function mountSectionPanel(host: HTMLElement, context: SectionPanelContext): void {
  const section = host.dataset.section;
  host.setAttribute('aria-busy', 'false');
  const state = context.getState();
  host.innerHTML = (context.notice ? `<p class="staff-notice" role="status">${escapeHtml(context.notice)}</p>` : '') + (section === 'tekhnika'
    ? renderTekhnikaPanel(selectFleet(state), selectMachineOffers(state), state, tekhnikaUi)
    : renderPratsivnykyPanel(selectStaff(state), selectHireOffers(state, pratsivnykyUi.grades), state, pratsivnykyUi));
  if (tekhnikaUi.confirm) host.querySelector<HTMLElement>('[data-fleet-confirm]')?.focus();
  if (pratsivnykyUi.confirmWorkerId) host.querySelector<HTMLElement>('[data-staff-confirm]')?.focus();
  if (pratsivnykyUi.confirmTrainWorkerId) host.querySelector<HTMLElement>('[data-staff-train-confirm]')?.focus();
  if (boundHost !== host) {
    boundHost = host;
    host.addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof HTMLElement
        && event.target.matches('[data-staff-member], [data-fleet-unit]')) {
        event.preventDefault();
        event.target.click();
        return;
      }
      if (event.key !== 'Escape') return;
      const trainWorkerId = pratsivnykyUi.confirmTrainWorkerId;
      tekhnikaUi.confirm = null;
      pratsivnykyUi.confirmWorkerId = null;
      pratsivnykyUi.confirmTrainWorkerId = null;
      context.rerender();
      if (trainWorkerId) {
        [...context.root.querySelectorAll<HTMLElement>('[data-staff-train]')]
          .find((button) => button.dataset.staffTrain === trainWorkerId)?.focus();
      }
    });
    host.addEventListener('change', (event) => {
      const target = event.target as HTMLSelectElement;
      if (!target.dataset.staffGrade) return;
      const grade = Number(target.value);
      if (![1,2,3,4,5].includes(grade)) return;
      pratsivnykyUi.grades[target.dataset.staffGrade] = grade as 1|2|3|4|5;
      const view = selectHireOffers(context.getState(), pratsivnykyUi.grades).find((offer) => offer.specialtyId === target.dataset.staffGrade);
      const salary = host.querySelector<HTMLElement>(`[data-staff-salary="${target.dataset.staffGrade}"]`);
      if (salary && view) salary.textContent = `${new Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH', maximumFractionDigits: 0 }).format(view.salaryByGrade[grade - 1]!)}/міс.`;
    });
    host.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const unitButton = target.closest<HTMLElement>('[data-fleet-unit]');
      if (unitButton) { tekhnikaUi.selectedUnitId = unitButton.dataset.fleetUnit ?? null; context.rerender(); return; }
      const memberButton = target.closest<HTMLElement>('[data-staff-member]');
      if (memberButton) { pratsivnykyUi.selectedWorkerId = memberButton.dataset.staffMember ?? null; pratsivnykyUi.confirmWorkerId = null; pratsivnykyUi.confirmTrainWorkerId = null; context.rerender(); return; }
      const trainCancel = target.closest('[data-staff-train-cancel]');
      if (trainCancel) {
        const workerId = pratsivnykyUi.confirmTrainWorkerId;
        pratsivnykyUi.confirmTrainWorkerId = null;
        context.rerender();
        [...context.root.querySelectorAll<HTMLElement>('[data-staff-train]')].find((button) => button.dataset.staffTrain === workerId)?.focus();
        return;
      }
      const trainButton = target.closest<HTMLButtonElement>('[data-staff-train]');
      if (trainButton && !trainButton.disabled) {
        pratsivnykyUi.confirmWorkerId = null;
        pratsivnykyUi.confirmTrainWorkerId = trainButton.dataset.staffTrain ?? null;
        context.rerender();
        return;
      }
      const trainConfirm = target.closest('[data-staff-train-confirm]');
      if (trainConfirm && pratsivnykyUi.confirmTrainWorkerId) {
        const workerId = pratsivnykyUi.confirmTrainWorkerId;
        pratsivnykyUi.confirmTrainWorkerId = null;
        context.issue({ commandKey: `train-${workerId}-${context.getState().gameMinute}`, commandType: 'TRAIN_WORKER', payload: { workerId }, issuedAtGameMinute: context.getState().gameMinute });
        return;
      }
      const cancel = target.closest('[data-fleet-cancel], [data-staff-cancel]');
      if (cancel) { tekhnikaUi.confirm = null; pratsivnykyUi.confirmWorkerId = null; context.rerender(); return; }
      const buyButton = target.closest<HTMLElement>('[data-fleet-buy]');
      if (buyButton) {
        const offer = selectMachineOffers(context.getState()).flatMap((group) => group.offers).find((item) => item.machineId === buyButton.dataset.fleetBuy);
        if (!offer?.buy.enabled) return;
        tekhnikaUi.confirm = { kind: 'buy', machineId: offer.machineId, name: offer.name, costUah: offer.priceUah, balanceAfter: offer.balanceAfter };
        context.rerender();
        host.querySelector<HTMLElement>(`[data-fleet-confirm="buy"]`)?.focus();
        return;
      }
      const serviceButton = target.closest<HTMLElement>('[data-fleet-service]');
      if (serviceButton) {
        const unitId = serviceButton.dataset.unitId;
        const serviceType = serviceButton.dataset.serviceType as 'TO250'|'REPAIR';
        const unit = selectFleet(context.getState()).units.find((item) => item.unitId === unitId);
        if (!unitId || !unit || !(serviceType === 'TO250' ? unit.actions.to250.enabled : unit.actions.repair.enabled)) return;
        tekhnikaUi.confirm = { kind: 'service', unitId, serviceType, name: unit.name, costUah: serviceType === 'TO250' ? unit.actions.to250.costUah : unit.actions.repair.costUah };
        context.rerender();
        host.querySelector<HTMLElement>(`[data-fleet-confirm="service"]`)?.focus();
        return;
      }
      const fleetConfirm = target.closest<HTMLElement>('[data-fleet-confirm]');
      if (fleetConfirm && tekhnikaUi.confirm) {
        const confirm = tekhnikaUi.confirm;
        if (confirm.kind === 'buy') context.issue({ commandKey: `buy-${confirm.machineId}-${selectFleet(context.getState()).units.filter((unit) => unit.modelId === confirm.machineId).length + 1}`, commandType: 'BUY_MACHINE', payload: { machineId: confirm.machineId }, issuedAtGameMinute: context.getState().gameMinute });
        else context.issue({ commandKey: `service-${confirm.unitId}-${confirm.serviceType}-${context.getState().gameMinute}`, commandType: 'SERVICE_MACHINE', payload: { unitId: confirm.unitId, serviceType: confirm.serviceType }, issuedAtGameMinute: context.getState().gameMinute });
        tekhnikaUi.confirm = null;
        return;
      }
      const fireButton = target.closest<HTMLElement>('[data-staff-fire]');
      if (fireButton) { pratsivnykyUi.confirmTrainWorkerId = null; pratsivnykyUi.confirmWorkerId = fireButton.dataset.staffFire ?? null; context.rerender(); return; }
      const staffConfirm = target.closest<HTMLElement>('[data-staff-confirm]');
      if (staffConfirm && pratsivnykyUi.confirmWorkerId) {
        const workerId = pratsivnykyUi.confirmWorkerId;
        pratsivnykyUi.confirmWorkerId = null;
        context.issue({ commandKey: `fire-${workerId}-${context.getState().gameMinute}`, commandType: 'FIRE_WORKER', payload: { workerId }, issuedAtGameMinute: context.getState().gameMinute });
        return;
      }
      const hireButton = target.closest<HTMLElement>('[data-staff-hire]');
      if (hireButton) {
        const specialtyId = hireButton.dataset.staffHire;
        const grade = pratsivnykyUi.grades[specialtyId ?? ''] ?? 3;
        if (specialtyId) context.issue({ commandKey: `hire-${specialtyId}-${context.getState().gameMinute}`, commandType: 'HIRE_WORKER', payload: { specialtyId: specialtyId as never, grade }, issuedAtGameMinute: context.getState().gameMinute });
      }
    });
  }
}
