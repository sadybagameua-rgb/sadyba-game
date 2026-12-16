import type { FleetUnitView, MachineOfferView } from '../../selectors/fleet';
import type { MachineId, WorldState, WorldStateV41 } from '../../../core/types';
import { assumptions } from '../../../core/config';
import { dateForGameMinute } from '../../../core/calendar';
import { explainRefusal } from '../../selectors/action';
import { renderMachineOffers } from './MachineOffers';
import { selectMachineArt } from '../../selectors/machineArt';
import { renderIconSlot } from '../../components/IconSlot';
import { escapeHtml } from '../../html';
import { renderMachineWorkDialog, type MachineWorkSelection } from './MachineWorkDialog';
import { getMachine } from '../../../data/catalog';
import { selectStaffPortrait } from '../../selectors/staffPortrait';
import { selectMachineCard } from '../../selectors/machineCard';
import { formatDuration, formatHudDate } from '../../format';
import { formatGameDate, formatMoney, formatNumber, formatPercent } from '../../format';
import { dealerHeading, selectHitchOptions, selectMachinePlace, selectRouteDialog, type RouteUiState } from '../../selectors/logisticsView';
import { renderHitchList, renderMachinePlace, renderRouteDialog } from './LogisticsViews';
import { totalTankFuel } from '../../../core/logistics';
import { renderBadge, renderButton, renderCard, renderLinkButton, renderPortrait, renderProgress, renderStatTile, renderSegmented } from '../../components';

export interface TekhnikaUiState {
  selectedUnitId: string | null;
  viewerOpen: boolean;
  work?: MachineWorkSelection | null;
  route?: RouteUiState | null;
  hitchOpen?: boolean;
  /** undefined — найближчий ангар; null — лишитися на полі; 'SITE:HG-01' — конкретний ангар. */
  workReturn?: string | null;
  confirm: { kind: 'buy'; machineId: MachineId; name: string; costUah: number; balanceAfter: number; pickupNote?: string } |
    { kind: 'service'; unitId: string; serviceType: 'TO250' | 'REPAIR'; name: string; costUah: number } | null;
}

export function renderTekhnikaPanel(
  fleet: { units: FleetUnitView[]; summary: { total: number; working: number; idle: number; broken: number }; tank: { liters: number; capacityLiters: number } },
  offers: { kind: string; label: string; offers: MachineOfferView[] }[],
  state: WorldState,
  ui: TekhnikaUiState,
  hash: string = typeof window === 'undefined' ? '#/tekhnika' : window.location.hash,
  stageO?: WorldStateV41,
): string {
  const buying = hash === '#/tekhnika/kupivlia';
  const logistics = stageO?.logistics ? stageO : undefined;
  const tankTile = logistics ? renderStatTile({ label: 'Пальне в баках', value: formatNumber(Math.round(totalTankFuel(logistics) * 10) / 10, 1) + ' л' })
    : renderStatTile({ label: 'Спільний бак', value: `${fleet.tank.liters} / ${fleet.tank.capacityLiters} л` });
  const tabs = `<div class="staff-tabs">${renderSegmented({
    label: 'Розділи техніки',
    dataAttr: 'data-section-hash',
    items: [
      { id: '#/tekhnika', label: `Мій парк (${fleet.summary.total})`, href: '#/tekhnika', active: !buying },
      { id: '#/tekhnika/kupivlia', label: 'Купити', href: '#/tekhnika/kupivlia', active: buying },
    ],
  })}</div>`;
  if (!buying) {
    if (ui.selectedUnitId && !fleet.units.some((unit) => unit.unitId === ui.selectedUnitId)) ui.selectedUnitId = fleet.units[0]?.unitId ?? null;
    const selected = fleet.units.find((unit) => unit.unitId === ui.selectedUnitId) ?? fleet.units[0];
    const machineCard = selected ? selectMachineCard(state, selected, stageO) : null;
    const machine = machineCard?.machine;
    const ready = machineCard?.repairReadyMinute ?? null;
    const work = machineCard?.work;
    const quote = machineCard?.quote;
    const risk = machineCard?.risk;
    const list = fleet.units.map((unit) => renderCard(`
      ${selectMachineArt(unit.modelId, '512') ? `<img class="machine-list-art" src="${escapeHtml(selectMachineArt(unit.modelId, '512')!)}" alt="${escapeHtml(unit.name)}" loading="lazy" decoding="async">` : renderIconSlot({ id: 'tekhnika', size: 'more' })}
      <strong>${unit.name}</strong>
      <small>${unit.kindLabel}</small>
      ${renderBadge(unit.statusText, `staff-badge status-${unit.status}`)}
      <span>Стан ${formatPercent(unit.conditionPct)}</span>
      ${renderProgress({ className: 'staff-progress', label: `Стан ${unit.name}`, value: unit.conditionPct, text: `${unit.engineHours} мотогод.`, fillClass: 'staff-progress-fill', labelClass: 'staff-progress-label' })}
    `, 'staff-list-item', 'section', ` role="button" tabindex="0" data-fleet-unit="${unit.unitId}" data-focus-key="fleet-${unit.unitId}"`)).join('');
    const card = selected ? `
      <section class="staff-detail-card">
        ${ui.viewerOpen ? '' : selectMachineArt(selected.modelId, '1024') ? `<picture><source media="(min-width: 1000px)" srcset="${escapeHtml(selectMachineArt(selected.modelId, 'showroom-1280')!)}"><img class="machine-detail-art" src="${escapeHtml(selectMachineArt(selected.modelId, '1024')!)}" alt="${escapeHtml(selected.name)}" loading="lazy" decoding="async"></picture>` : `<div class="staff-silhouette">${renderIconSlot({ id: 'tekhnika', size: 'more' })}</div>`}
        <h2>${selected.name}</h2>
        ${renderButton({ className: 'staff-action secondary', attributes: ` data-viewer-toggle aria-expanded="${ui.viewerOpen}"`, content: ui.viewerOpen ? 'Сховати 3D' : '3D огляд' })}
        ${ui.viewerOpen ? '<div data-viewer-slot aria-busy="true">Завантаження 3D…</div>' : ''}
        ${renderBadge(selected.statusText, `staff-badge status-${selected.status}`)}
        <dl class="staff-facts">${selected.facts.map((fact) => `<div><dt>${fact.label}</dt><dd>${fact.value}</dd></div>`).join('')}</dl>
        <p>Стан: ${formatPercent(selected.conditionPct)} · мотогодини: ${formatNumber(selected.engineHours)}</p>
        ${logistics ? renderMachineLogistics(logistics, selected.unitId, selected.kind, ui) : `<p>На складі: ${formatNumber(fleet.tank.liters)} л із ${formatNumber(fleet.tank.capacityLiters)} л${machineCard?.fuelHours !== null && machineCard?.fuelHours !== undefined ? ` · вистачить на ≈ ${formatNumber(machineCard.fuelHours, 1)} год роботи` : ''} · <a href="#/mapa/hospodarstvo/sklad">Купити пальне</a></p>`}
        ${work ? `<p>Поточна робота: ${escapeHtml(work.operationName)}${work.fieldName ? ` · ${escapeHtml(work.fieldName)}` : ''}${work.rate !== null ? ` · ${formatNumber(work.rate)} га/год` : ''} · ще ${formatDuration(work.remainingMinutes)} · закінчить ~${formatHudDate(dateForGameMinute(work.endMinute), work.endMinute % 1440)}</p>${renderProgress({ className: 'staff-progress', label: 'Поточна робота', value: work.progressPct, text: '', fillClass: 'staff-progress-fill', labelClass: 'staff-progress-label' })}` : ''}
        <p>${selected.hoursSinceTo250 > assumptions.to250IntervalEngineHours
    ? `ТО прострочено на ${formatNumber(selected.hoursSinceTo250 - assumptions.to250IntervalEngineHours)} год`
    : `ТО через ${formatNumber(assumptions.to250IntervalEngineHours - selected.hoursSinceTo250)} год`}</p>
        ${machine?.fault ? `<p>${ready === null ? `Поломка · ремонт ${machine.fault.repairDays} діб` : `Ремонт завершиться ${formatGameDate(dateForGameMinute(ready))}`}</p>` : ''}
        ${quote && risk ? renderButton({ className: 'staff-action',
    attributes: ` data-machine-risk-event="${risk.eventId}"`, reasonId: 'machine-contractor-reason',
    availability: quote.ok ? undefined : explainRefusal(quote.code ?? 'OPERATION_BLOCKED'),
    content: `Доробити підрядником · ${formatMoney(quote.feeUah)}` }) : ''}
        ${selected.operator ? `<div class="staff-operator">${renderPortrait(selected.operator.portrait, { label: selected.operator.fullName, size: 'sm', src: machine && getMachine(machine.modelId).specialtyId === 'S-01' ? selectStaffPortrait('S-01') : null })}<p>Оператор: ${selected.operator.label}</p></div>${selected.operator.blockText ? renderBadge(selected.operator.blockText, 'staff-badge fatigue-exhausted') : ''}` : `<p>Немає: найміть спеціальність «${selected.operatorNeeded}» <a href="#/pratsivnyky/naimannia">Наймання</a></p>`}
        <p><strong>Використання в грі</strong><br>${selected.simulatedUse ?? 'Поки без операцій у грі'}</p>
        <p><strong>Агрегатування</strong><br>${selected.hitch.note || (selected.hitch.compatible.length ? `Парк: ${selected.hitch.compatible.map((id) => fleet.units.find((unit) => unit.unitId === id)?.name ?? 'машина').join(', ')}` : '—')}</p>
        ${stageO && selected.kind === 'tractor' && selected.status === 'idle' ? renderButton({ className: 'staff-action', attributes: ' data-work-open', content: 'Відправити на роботу' }) : ''}
        ${ui.confirm?.kind === 'service' && ui.confirm.unitId === selected.unitId ? renderConfirmService(ui.confirm) : ''}
        ${renderButton({ className: 'staff-action', availability: selected.actions.to250, reasonId: 'fleet-reason-to250', attributes: ` data-fleet-service="true" data-unit-id="${selected.unitId}" data-service-type="TO250"`, content: `ТО-250 · ${formatMoney(selected.actions.to250.costUah)}` })}
        ${renderButton({ className: 'staff-action', availability: selected.actions.repair, reasonId: 'fleet-reason-repair', attributes: ` data-fleet-service="true" data-unit-id="${selected.unitId}" data-service-type="REPAIR"`, content: `Ремонт · ${formatMoney(selected.actions.repair.costUah)}` })}
      </section>` : `
      <section class="staff-detail-card staff-empty"><h2>Техніки ще немає.</h2>${renderLinkButton({ className: 'staff-action', href: '#/tekhnika/kupivlia', content: 'Купити техніку' })}</section>`;
    return `<section class="staff-panel"><header><h2 class="sr-only">Техніка</h2><div class="section-summary-grid">${renderStatTile({ label: 'Парк', value: `${fleet.summary.total} усього · ${fleet.summary.working} працюють · ${fleet.summary.idle} вільні · ${fleet.summary.broken} потребують ремонту` })}${tankTile}</div></header>${tabs}<div class="staff-layout"><div class="staff-list" aria-label="Парк техніки">${list || ''}</div>${card}</div>${stageO && ui.work ? renderMachineWorkDialog(stageO, ui.work, ui.workReturn) : ''}${logistics && ui.route ? renderRoute(logistics, ui.route) : ''}</section>`;
  }
  const groups = renderMachineOffers(offers, state, ui);
  return `<section class="staff-panel"><header><h2 class="sr-only">Техніка</h2><div class="section-summary-grid">${renderStatTile({ label: 'Парк', value: `${fleet.summary.total} одиниць` })}${tankTile}</div></header>${tabs}${renderDealerHeading(stageO)}${groups}</section>`;
}

export function renderDealerHeading(state: WorldStateV41 | undefined): string {
  const heading = dealerHeading(state);
  return heading ? `<div class="dealer-heading" data-dealer-heading><h3>${escapeHtml(heading.title)}</h3><p>${escapeHtml(heading.note)}</p></div>` : '';
}

function renderMachineLogistics(state: WorldStateV41, unitId: string, kind: string, ui: TekhnikaUiState): string {
  const place = selectMachinePlace(state, unitId);
  if (!place) return '';
  const tractor = kind === 'tractor';
  const drives = tractor || kind === 'harvester' || kind === 'truck';
  const html = renderMachinePlace(place, unitId, tractor && !place.onRoad, drives && !place.onRoad);
  return html + (tractor && ui.hitchOpen ? renderHitchList(selectHitchOptions(state, unitId)) : '');
}

function renderRoute(state: WorldStateV41, route: RouteUiState): string {
  const view = selectRouteDialog(state, route);
  return view ? renderRouteDialog(view, route) : '';
}

function renderConfirmService(confirm: Extract<TekhnikaUiState['confirm'], { kind: 'service' }>): string {
  return `<div class="staff-confirm" role="alert"><p>${confirm.serviceType === 'TO250' ? 'ТО-250' : 'Ремонт'} ${confirm.name}: ${formatMoney(confirm.costUah)}</p>${renderButton({ className: 'staff-action', attributes: ' data-fleet-confirm="service"', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-fleet-cancel', content: 'Скасувати' })}</div>`;
}
