import type { SectionPanelContext } from '../lazySections';
import { selectFleet, selectMachineOffers } from '../../selectors/fleet';
import { selectStaff, selectHireOffers } from '../../selectors/staff';
import { renderDealerHeading, renderTekhnikaPanel, type TekhnikaUiState } from './TekhnikaPanel';
import { renderPratsivnykyPanel, type PratsivnykyUiState } from './PratsivnykyPanel';
import { renderBazarPanel, renderSalePreview, type BazarUiState } from './BazarPanel';
import { renderMachineOffers } from './MachineOffers';
import { renderSegmented } from '../../components';
import { selectedWorkCrop, selectedWorkOperation, selectedWorkQuote } from './MachineWorkDialog';
import { renderZemliaPanel, type ZemliaUiState } from './ZemliaPanel';
import { projectV41ForExecution } from '../../../core/saveV41Migration';
import { specialtyIds } from '../../../data/catalog';
import { selectMarket } from '../../selectors/market';
import { selectPriceChart } from '../../selectors/marketChart';
import { MARKET_IDS } from '../../../core/market';
import { selectSaleOverview } from '../../selectors/sales';
import { escapeHtml } from '../../html';
import { machineModelSpec } from '../../selectors/machineModel';
import { renderMachineSilhouette } from '../../components/MachineSilhouette';
import type { MachineViewerHandle } from './viewer/MachineViewer';
import { dealerHeading, parseRefKey, routePayload, selectReturnOptions, selectRouteDialog } from '../../selectors/logisticsView';
import { DEALER_FEE_UAH_PER_DAY, DEALER_FREE_DAYS, DEALER_START_FUEL_LITERS, selfPropelled } from '../../../core/logistics';
import type { LogisticsRef, WorldStateV41 } from '../../../core/types';
import './sections.css';

const tekhnikaUi: TekhnikaUiState = { selectedUnitId: null, confirm: null, viewerOpen: false };
const pratsivnykyUi: PratsivnykyUiState = { selectedWorkerId: null, confirmWorkerId: null, confirmTrainWorkerId: null, grades: {} };
const bazarUi: BazarUiState = { selectedId: 'SKU-55', range: 90, quantityTons: 0.1 };
const zemliaUi: ZemliaUiState = { confirm: null };
let boundHost: HTMLElement | null = null;
type ViewerModule = typeof import('./viewer/MachineViewer');
let viewerModule: ViewerModule | null = null;
let viewer: MachineViewerHandle | null = null;
let viewerModel: string | null = null;
let viewerLoading = false;
let viewerFailure: 'import' | 'webgl' | null = null;
let viewerGeneration = 0;

export function releaseSectionPanels(): void {
  viewerGeneration += 1;
  viewerLoading = false;
  viewer?.dispose();
  viewer = null;
  viewerModel = null;
  boundHost = null;
}

function syncViewer(host: HTMLElement, context: SectionPanelContext): void {
  const slot = host.querySelector<HTMLElement>('[data-viewer-slot]');
  const state = context.getState();
  const unit = state.machines.find((item) => item.unitId === tekhnikaUi.selectedUnitId) ?? state.machines[0];
  if (!slot || !unit) {
    if (viewer || viewerLoading) releaseSectionPanels();
    return;
  }
  const spec = machineModelSpec(unit.modelId);
  if (viewerFailure) {
    slot.setAttribute('aria-busy', 'false');
    slot.innerHTML = `<div class="machine-viewer-fallback" data-viewer-mode="fallback" data-viewer-model="${spec.modelId}">${renderMachineSilhouette(spec.kind)}<p>${viewerFailure === 'import' ? 'Не вдалося завантажити 3D' : '3D недоступний у цьому браузері. Показано силует.'}</p></div>`;
    return;
  }
  if (viewer) {
    slot.replaceChildren(viewer.element);
    slot.setAttribute('aria-busy', 'false');
    if (viewerModel !== unit.modelId) { viewer.setSpec(spec); viewerModel = unit.modelId; }
    return;
  }
  if (viewerModule) {
    const result = viewerModule.createMachineViewer(spec);
    if ('error' in result) { viewerFailure = 'webgl'; syncViewer(host, context); return; }
    viewer = result;
    viewerModel = unit.modelId;
    slot.replaceChildren(viewer.element);
    slot.setAttribute('aria-busy', 'false');
    return;
  }
  if (viewerLoading) return;
  viewerLoading = true;
  const generation = viewerGeneration;
  void import('./viewer/MachineViewer').then((module) => {
    if (generation !== viewerGeneration) return;
    viewerModule = module;
    viewerLoading = false;
    context.rerender();
  }).catch((error: unknown) => {
    if (generation !== viewerGeneration) return;
    console.error('Не вдалося завантажити 3D:', error);
    viewerLoading = false;
    viewerFailure = 'import';
    context.rerender();
  });
}

export function mountSectionPanel(host: HTMLElement, context: SectionPanelContext): void {
  const section = host.dataset.section;
  if (section === 'bazar') {
    const selected = new URLSearchParams(window.location.hash.split('?')[1]).get('item');
    const id = MARKET_IDS.find((id) => id === selected);
    if (id) bazarUi.selectedId = id;
  }
  host.setAttribute('aria-busy', 'false');
  const state = context.getState();
  const renderers: Record<string, () => string> = {
    zemlia: () => {
      const current = context.getStateV41?.();
      const catalog = context.getFieldCatalog?.();
      const error = context.getFieldCatalogError?.();
      if (!current) throw new Error('LAND_CONTEXT_MISSING');
      return catalog ? renderZemliaPanel(projectV41ForExecution(current), catalog, zemliaUi)
        : error ? `<p role="alert">${escapeHtml(error)}</p>`
        : '<p role="status">Завантаження каталогу ділянок…</p>';
    },
    tekhnika: () => renderTekhnikaPanel(selectFleet(state, context.getStateV41?.()), selectMachineOffers(state), state, tekhnikaUi, window.location.hash, context.getStateV41?.()),
    pratsivnyky: () => renderPratsivnykyPanel(selectStaff(state), selectHireOffers(state, pratsivnykyUi.grades), state, pratsivnykyUi),
    bazar: () => {
      const machinery = window.location.hash.split('?')[0] === '#/bazar/tekhnika';
      const tabs = `<div class="staff-tabs">${renderSegmented({
        label: 'Розділи торгівлі', dataAttr: 'data-section-hash', items: [
          { id: '#/bazar', label: 'Урожай і ресурси', href: '#/bazar', active: !machinery },
          { id: '#/bazar/tekhnika', label: 'Техніка', href: '#/bazar/tekhnika', active: machinery },
        ],
      })}</div>`;
      return tabs + (machinery
        ? `<section class="staff-panel">${renderDealerHeading(context.getStateV41?.())}${renderMachineOffers(selectMachineOffers(state), state, tekhnikaUi, true)}</section>`
        : renderBazarPanel(selectMarket(state), selectPriceChart(state, bazarUi.selectedId, bazarUi.range), bazarUi, context.getStateV41?.()));
    },
  };
  if (!section || !renderers[section]) throw new Error(`UNKNOWN_SECTION:${section}`);
  host.innerHTML = (context.notice ? `<p class="staff-notice" role="status">${escapeHtml(context.notice)}</p>` : '') + renderers[section]();
  const tabs = host.querySelector<HTMLElement>('.staff-tabs');
  const tabsSlot = host.closest<HTMLElement>('[data-sheet]')?.querySelector<HTMLElement>('[data-section-tabs]');
  if (tabs && tabsSlot) tabsSlot.replaceChildren(tabs);
  syncViewer(host, context);
  const confirmation = tekhnikaUi.confirm ? '[data-fleet-confirm]'
    : pratsivnykyUi.confirmWorkerId ? '[data-staff-confirm]'
      : pratsivnykyUi.confirmTrainWorkerId ? '[data-staff-train-confirm]' : null;
  if (confirmation) queueMicrotask(() => {
    if (host.isConnected) host.querySelector<HTMLElement>(confirmation)?.focus({ preventScroll: true });
  });
  if (boundHost !== host) {
    boundHost = host;
    host.addEventListener('input', (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement) || !target.hasAttribute('data-market-sale-quantity')) return;
      bazarUi.quantityTons = target.valueAsNumber;
      const current = context.getStateV41?.();
      if (!current || (bazarUi.selectedId !== 'C-03' && bazarUi.selectedId !== 'C-08')) throw new Error('SALE_CONTEXT_MISSING');
      const summary = host.querySelector<HTMLElement>('[data-market-sale-summary]');
      if (!summary) throw new Error('SALE_PREVIEW_MISSING');
      summary.innerHTML = renderSalePreview(selectSaleOverview(current, bazarUi.selectedId, bazarUi.quantityTons));
    });
    host.addEventListener('keydown', (event) => {
      if (event.key === 'Tab' && tekhnikaUi.work) {
        const dialog = host.querySelector<HTMLElement>('.machine-work-dialog');
        const controls = dialog ? [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], select:not(:disabled)')] : [];
        const first = controls[0];
        const last = controls.at(-1);
        if (first && last && ((event.shiftKey && document.activeElement === first)
          || (!event.shiftKey && document.activeElement === last))) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
        return;
      }
      if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof HTMLElement
        && event.target.matches('[data-staff-member], [data-fleet-unit]')) {
        event.preventDefault();
        event.target.click();
        return;
      }
      if (event.key !== 'Escape') return;
      if (zemliaUi.confirm) {
        const { parcelId, kind } = zemliaUi.confirm;
        event.preventDefault();
        zemliaUi.confirm = null;
        context.rerender();
        [...context.root.querySelectorAll<HTMLElement>('[data-land-acquire]')]
          .find((button) => button.dataset.landParcel === parcelId && button.dataset.landAcquire === kind)?.focus();
        return;
      }
      if (tekhnikaUi.work) {
        event.preventDefault();
        tekhnikaUi.work = null;
        context.rerender();
        context.root.querySelector<HTMLElement>('[data-work-open]')?.focus();
        return;
      }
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
      if (tekhnikaUi.route && (target.hasAttribute('data-route-station') || target.hasAttribute('data-route-destination') || target.hasAttribute('data-route-refuel'))) {
        if (target.hasAttribute('data-route-station')) tekhnikaUi.route.stationId = target.value || null;
        else if (target.hasAttribute('data-route-destination')) tekhnikaUi.route.destination = target.value || null;
        else tekhnikaUi.route.refuel = (target as unknown as HTMLInputElement).checked;
        const selector = target.hasAttribute('data-route-station') ? '[data-route-station]' : target.hasAttribute('data-route-destination') ? '[data-route-destination]' : '[data-route-refuel]';
        context.rerender();
        context.root.querySelector<HTMLElement>(selector)?.focus();
        return;
      }
      if (tekhnikaUi.work && target.hasAttribute('data-work-return')) {
        tekhnikaUi.workReturn = target.value === 'STAY' ? null : target.value;
        context.rerender();
        context.root.querySelector<HTMLElement>('[data-work-return]')?.focus();
        return;
      }
      if (tekhnikaUi.work && (target.hasAttribute('data-work-implement') || target.hasAttribute('data-work-field'))) {
        if (target.hasAttribute('data-work-implement')) tekhnikaUi.work.implementUnitId = target.value;
        else tekhnikaUi.work.fieldId = target.value;
        context.rerender();
        context.root.querySelector<HTMLSelectElement>(target.hasAttribute('data-work-implement') ? '[data-work-implement]' : '[data-work-field]')?.focus();
        return;
      }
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
      const landOpen = target.closest<HTMLElement>('[data-land-open]');
      if (landOpen?.dataset.landOpen) {
        context.openField?.(landOpen.dataset.landOpen);
        return;
      }
      const landAcquire = target.closest<HTMLButtonElement>('[data-land-acquire]');
      if (landAcquire && !landAcquire.disabled) {
        const { landAcquire: kind, landParcel: parcelId } = landAcquire.dataset;
        if (parcelId && (kind === 'rent' || kind === 'buy')) zemliaUi.confirm = { parcelId, kind };
        context.rerender();
        host.querySelector<HTMLElement>('[data-parcel-confirm]')?.focus();
        return;
      }
      if (section === 'zemlia' && target.closest('[data-parcel-cancel]')) {
        const previous = zemliaUi.confirm;
        zemliaUi.confirm = null;
        context.rerender();
        if (previous) [...context.root.querySelectorAll<HTMLElement>('[data-land-acquire]')]
          .find((button) => button.dataset.landParcel === previous.parcelId && button.dataset.landAcquire === previous.kind)?.focus();
        return;
      }
      if (section === 'zemlia' && target.closest('[data-parcel-confirm]') && zemliaUi.confirm) {
        const current = context.getStateV41?.();
        const catalog = context.getFieldCatalog?.();
        if (!current || !catalog) throw new Error('LAND_CONTEXT_MISSING');
        const { parcelId, kind } = zemliaUi.confirm;
        zemliaUi.confirm = null;
        const acquired = context.issue({ commandKey: `land-${kind}-${parcelId}-${current.gameMinute}-${current.processedCommandKeys.length}`,
          commandType: kind === 'buy' ? 'BUY_PARCEL' : 'RENT_PARCEL', payload: { parcelId }, issuedAtGameMinute: current.gameMinute });
        if (acquired && window.location.hash.startsWith('#/zemlia/na-prodazh')) window.location.hash = '#/zemlia';
        return;
      }
      const sell = target.closest<HTMLButtonElement>('[data-market-sell]');
      if (sell && !sell.disabled) {
        const current = context.getStateV41?.();
        const quantity = host.querySelector<HTMLInputElement>('[data-market-sale-quantity]')?.valueAsNumber;
        if (!current || quantity === undefined || (bazarUi.selectedId !== 'C-03' && bazarUi.selectedId !== 'C-08')) throw new Error('SALE_CONTEXT_MISSING');
        const sale = selectSaleOverview(current, bazarUi.selectedId, quantity);
        if (!sale.quote.ok) {
          context.rerender();
          return;
        }
        for (const command of sale.quote.commands) {
          if (!context.issue(command)) break;
        }
        context.root.querySelector<HTMLElement>('[data-focus-key="market-sale-quantity"]')?.focus();
        return;
      }
      if (target.closest('[data-market-alert-set], [data-market-alert-clear]')) {
        const current = context.getStateV41?.();
        if (!current) throw new Error('PRICE_ALERT_CONTEXT_MISSING');
        const commandKey = `price-alert-${bazarUi.selectedId}-${current.gameMinute}-${current.processedCommandKeys.length}`;
        if (target.closest('[data-market-alert-clear]')) {
          context.issue({ commandKey, commandType: 'CLEAR_PRICE_ALERT',
            payload: { marketId: bazarUi.selectedId }, issuedAtGameMinute: current.gameMinute });
        } else {
          const input = host.querySelector<HTMLInputElement>('[data-market-alert-target]');
          const direction = host.querySelector<HTMLSelectElement>('[data-market-alert-direction]')?.value;
          if (!input || (direction !== 'ABOVE' && direction !== 'BELOW')) throw new Error('PRICE_ALERT_INPUT_MISSING');
          context.issue({ commandKey, commandType: 'SET_PRICE_ALERT', payload: {
            marketId: bazarUi.selectedId, targetUahPerTon: input.valueAsNumber, direction,
          }, issuedAtGameMinute: current.gameMinute });
        }
        return;
      }
      const riskChoice = target.closest<HTMLButtonElement>('[data-machine-risk-event]');
      if (riskChoice && !riskChoice.disabled && riskChoice.dataset.machineRiskEvent) {
        context.issue({ commandKey: `machine-choice-${riskChoice.dataset.machineRiskEvent}-${state.gameMinute}`,
          commandType: 'RESOLVE_RISK', payload: { eventId: riskChoice.dataset.machineRiskEvent, optionId: 'contractor' },
          issuedAtGameMinute: context.getState().gameMinute });
        return;
      }
      const marketItem = target.closest<HTMLElement>('[data-market-item]');
      if (marketItem) {
        const id = MARKET_IDS.find((item) => item === marketItem.dataset.marketItem);
        if (id) {
          bazarUi.selectedId = id;
          if (window.location.hash.includes('?')) history.replaceState(null, '', `#/bazar?item=${id}`);
          context.rerender();
          context.root.querySelector<HTMLElement>(`[data-focus-key="market-${id}"]`)?.focus();
        }
        return;
      }
      const marketRange = target.closest<HTMLElement>('[data-market-range]');
      if (marketRange) {
        const range = Number(marketRange.dataset.marketRange);
        if (range === 30 || range === 90 || range === 365) {
          bazarUi.range = range;
          context.rerender();
          context.root.querySelector<HTMLElement>(`[data-focus-key="range-${range}"]`)?.focus();
        }
        return;
      }
      if (target.closest('[data-viewer-toggle]')) {
        tekhnikaUi.viewerOpen = !tekhnikaUi.viewerOpen;
        viewerFailure = null;
        context.rerender();
        return;
      }
      const logisticsHandled = handleLogisticsClick(target, context);
      if (logisticsHandled) return;
      if (target.closest('[data-work-open]')) {
        const unit = selectFleet(context.getState()).units.find((item) => item.unitId === tekhnikaUi.selectedUnitId)
          ?? selectFleet(context.getState()).units[0];
        if (unit) tekhnikaUi.work = { tractorUnitId: unit.unitId, implementUnitId: '', fieldId: '' };
        context.rerender();
        context.root.querySelector<HTMLElement>('[data-work-implement]')?.focus();
        return;
      }
      if (target.closest('[data-work-close]')) {
        tekhnikaUi.work = null;
        context.rerender();
        context.root.querySelector<HTMLElement>('[data-work-open]')?.focus();
        return;
      }
      if (target.closest('[data-work-start]') && tekhnikaUi.work) {
        const current = context.getStateV41?.();
        if (!current) throw new Error('OPERATION_CONTEXT_MISSING');
        const selection = tekhnikaUi.work;
        const operation = selectedWorkOperation(current, selection);
        const quote = selectedWorkQuote(current, selection);
        if (!operation || !quote) { context.rerender(); return; }
        const cropId = selectedWorkCrop(current, selection.fieldId);
        const common = {
          commandKey: `work-${operation}-${current.gameMinute}-${current.processedCommandKeys.length}`,
          issuedAtGameMinute: current.gameMinute,
        };
        const equipment = { fieldId: selection.fieldId, executor: 'OWN' as const,
          tractorUnitId: selection.tractorUnitId, implementUnitId: selection.implementUnitId };
        tekhnikaUi.work = null;
        if (current.logistics) {
          const choice = tekhnikaUi.workReturn;
          context.setWorkReturn?.(choice === undefined ? defaultReturnRef(current, selection.fieldId, selection.tractorUnitId)
            : choice === null ? null : parseRefKey(choice));
          tekhnikaUi.workReturn = undefined;
        }
        let started: boolean;
        if (operation === 'SOW' || operation === 'FERTILIZE') {
          if (!cropId) throw new Error('OPERATION_CROP_MISSING');
          const payload = { ...equipment, cropId };
          started = operation === 'SOW'
            ? context.issue({ ...common, commandType: 'SOW_CROP', payload })
            : context.issue({ ...common, commandType: 'FERTILIZE_FIELD', payload });
        } else {
          started = context.issue({ ...common, commandType: operation === 'DISC' ? 'DISC_FIELD' : operation === 'TILL' ? 'TILL_FIELD' : 'SPRAY_FIELD', payload: equipment });
        }
        if (started && context.selectField) {
          context.selectField(selection.fieldId);
          context.rerender();
        }
        return;
      }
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
        const heading = dealerHeading(context.getStateV41?.());
        const pickupNote = heading ? 'Техніка чекатиме на майданчику дилера · ' + heading.title.split(' · ').at(-1) + (selfPropelled(offer.machineId) ? ', у баку ' + DEALER_START_FUEL_LITERS + ' л.' : ', забрати трактором із зчіпкою.') + ' Перші ' + DEALER_FREE_DAYS + ' діб — безкоштовно, далі ' + DEALER_FEE_UAH_PER_DAY + ' ₴/добу.' : undefined;
        tekhnikaUi.confirm = { kind: 'buy', machineId: offer.machineId, name: offer.name, costUah: offer.priceUah, balanceAfter: offer.balanceAfter, pickupNote };
        context.rerender();
        host.querySelector<HTMLElement>(`[data-fleet-confirm="buy"]`)?.focus();
        return;
      }
      const serviceButton = target.closest<HTMLElement>('[data-fleet-service]');
      if (serviceButton) {
        const unitId = serviceButton.dataset.unitId;
        const serviceType = serviceButton.dataset.serviceType as 'TO250'|'REPAIR';
        const unit = selectFleet(context.getState(), context.getStateV41?.()).units.find((item) => item.unitId === unitId);
        if (!unitId || !unit || !(serviceType === 'TO250' ? unit.actions.to250.enabled : unit.actions.repair.enabled)) return;
        tekhnikaUi.confirm = { kind: 'service', unitId, serviceType, name: unit.name, costUah: serviceType === 'TO250' ? unit.actions.to250.costUah : unit.actions.repair.costUah };
        context.rerender();
        host.querySelector<HTMLElement>(`[data-fleet-confirm="service"]`)?.focus();
        return;
      }
      const fleetConfirm = target.closest<HTMLElement>('[data-fleet-confirm]');
      if (fleetConfirm && tekhnikaUi.confirm) {
        const confirm = tekhnikaUi.confirm;
        tekhnikaUi.confirm = null;
        if (confirm.kind === 'buy') context.issue({ commandKey: `buy-${confirm.machineId}-${selectFleet(context.getState()).units.filter((unit) => unit.modelId === confirm.machineId).length + 1}`, commandType: 'BUY_MACHINE', payload: { machineId: confirm.machineId }, issuedAtGameMinute: context.getState().gameMinute });
        else context.issue({ commandKey: `service-${confirm.unitId}-${confirm.serviceType}-${context.getState().gameMinute}`, commandType: 'SERVICE_MACHINE', payload: { unitId: confirm.unitId, serviceType: confirm.serviceType }, issuedAtGameMinute: context.getState().gameMinute });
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
      const raiseButton = target.closest<HTMLElement>('[data-staff-raise-grant], [data-staff-raise-decline], [data-staff-retain]');
      if (raiseButton) {
        const workerId = raiseButton.dataset.staffRaiseGrant ?? raiseButton.dataset.staffRaiseDecline ?? raiseButton.dataset.staffRetain;
        if (workerId) {
          const commandType = raiseButton.hasAttribute('data-staff-raise-decline') ? 'DECLINE_RAISE' : 'GRANT_RAISE';
          context.issue({ commandKey: `${commandType}-${workerId}-${context.getState().gameMinute}`, commandType, payload: { workerId }, issuedAtGameMinute: context.getState().gameMinute });
        }
        return;
      }
      if (hireButton) {
        const specialtyId = specialtyIds.find((id) => id === hireButton.dataset.staffHire);
        const grade = pratsivnykyUi.grades[specialtyId ?? ''] ?? 3;
        if (specialtyId) context.issue({ commandKey: `hire-${specialtyId}-${context.getState().gameMinute}`, commandType: 'HIRE_WORKER', payload: { specialtyId, grade }, issuedAtGameMinute: context.getState().gameMinute });
      }
    });
  }
}


function defaultReturnRef(state: WorldStateV41, fieldId: string, tractorUnitId: string): LogisticsRef | null {
  const option = selectReturnOptions(state, fieldId, tractorUnitId, undefined).options.find((item) => item.selected);
  return option && option.value !== 'STAY' ? parseRefKey(option.value) : null;
}

/** Зчіпка, маршрут і переходи з діалогу роботи (DEC-118). Повертає true, якщо клік оброблено. */
function handleLogisticsClick(target: HTMLElement, context: SectionPanelContext): boolean {
  const current = context.getStateV41?.();
  if (!current?.logistics) return false;
  const selectedUnit = () => tekhnikaUi.selectedUnitId ?? current.machines[0]?.unitId ?? null;
  const key = (kind: string) => kind + '-' + current.gameMinute + '-' + current.processedCommandKeys.length;
  if (target.closest('[data-hitch-open]')) {
    tekhnikaUi.hitchOpen = !tekhnikaUi.hitchOpen;
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-hitch-list] button:not([disabled])')?.focus();
    return true;
  }
  if (target.closest('[data-hitch-close]')) {
    tekhnikaUi.hitchOpen = false;
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-hitch-open]')?.focus();
    return true;
  }
  const pick = target.closest<HTMLButtonElement>('[data-hitch-pick]');
  if (pick && !pick.disabled) {
    const tractorUnitId = selectedUnit();
    if (tractorUnitId) context.issue({ commandKey: key('hitch'), commandType: 'HITCH', payload: { tractorUnitId, implementUnitId: pick.dataset.hitchPick! }, issuedAtGameMinute: current.gameMinute });
    tekhnikaUi.hitchOpen = false;
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-hitch-open]')?.focus();
    return true;
  }
  const unhitch = target.closest<HTMLButtonElement>('[data-unhitch]');
  if (unhitch) {
    context.issue({ commandKey: key('unhitch'), commandType: 'UNHITCH', payload: { implementUnitId: unhitch.dataset.unhitch! }, issuedAtGameMinute: current.gameMinute });
    context.rerender();
    return true;
  }
  if (target.closest('[data-route-open]')) {
    const unitId = selectedUnit();
    if (unitId) tekhnikaUi.route = { unitId, stationId: null, refuel: true, destination: null };
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-route-destination]')?.focus();
    return true;
  }
  const via = target.closest<HTMLElement>('[data-route-via-station]');
  if (via && tekhnikaUi.route) {
    tekhnikaUi.route.stationId = via.dataset.routeViaStation ?? null;
    tekhnikaUi.route.refuel = true;
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-route-go]')?.focus();
    return true;
  }
  if (target.closest('[data-route-close]')) {
    tekhnikaUi.route = null;
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-route-open]')?.focus();
    return true;
  }
  const go = target.closest<HTMLButtonElement>('[data-route-go]');
  if (go && tekhnikaUi.route) {
    if (go.disabled) return true;
    const payload = routePayload(tekhnikaUi.route);
    tekhnikaUi.route = null;
    context.issue({ commandKey: key('move-' + payload.unitId), commandType: 'MOVE_MACHINE', payload, issuedAtGameMinute: current.gameMinute });
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-machine-location]')?.focus();
    return true;
  }
  if (target.closest('[data-work-hitch]') && tekhnikaUi.work) {
    tekhnikaUi.selectedUnitId = tekhnikaUi.work.tractorUnitId;
    tekhnikaUi.work = null;
    tekhnikaUi.hitchOpen = true;
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-hitch-list] button:not([disabled])')?.focus();
    return true;
  }
  const workRoute = target.closest<HTMLElement>('[data-work-route]');
  if (workRoute && tekhnikaUi.work) {
    const unitId = tekhnikaUi.work.tractorUnitId;
    const route = { unitId, stationId: null as string | null, refuel: true, destination: 'FIELD:' + workRoute.dataset.workRoute };
    if (workRoute.hasAttribute('data-work-route-station')) route.stationId = selectRouteDialog(current, route)?.stations[0]?.value ?? null;
    tekhnikaUi.selectedUnitId = unitId;
    tekhnikaUi.work = null;
    tekhnikaUi.route = route;
    context.rerender();
    context.root.querySelector<HTMLElement>('[data-route-go]')?.focus();
    return true;
  }
  return false;
}
