import type { FleetUnitView, MachineOfferView } from '../../selectors/fleet';
import type { MachineId, WorldState, WorldStateV41 } from '../../../core/types';
import { machineRepairReadyMinute } from '../../../core/machineWork';
import { machineFieldTask, taskOperation } from '../../../core/machineRisks';
import { fieldLabel } from '../../../core/fields';
import { projectV41ForExecution } from '../../../core/saveV41Migration';
import { quoteOperation } from '../../../core/operations';
import { assumptions } from '../../../core/config';
import { dateForGameMinute } from '../../../core/calendar';
import { explainRefusal } from '../../selectors/action';
import { renderMachineOffers } from './MachineOffers';
import { selectMachineArt } from '../../selectors/machineArt';
import { renderIconSlot } from '../../components/IconSlot';
import { escapeHtml } from '../../html';
import { renderMachineWorkDialog, type MachineWorkSelection } from './MachineWorkDialog';
import { getMachine, getOperation } from '../../../data/catalog';
import { selectStaffPortrait } from '../../selectors/staffPortrait';
import { formatDuration, formatHudDate } from '../../format';
import { formatGameDate, formatMoney, formatNumber, formatPercent } from '../../format';
import { renderBadge, renderButton, renderCard, renderLinkButton, renderPortrait, renderProgress, renderStatTile, renderSegmented } from '../../components';

export interface TekhnikaUiState {
  selectedUnitId: string | null;
  viewerOpen: boolean;
  work?: MachineWorkSelection | null;
  confirm: { kind: 'buy'; machineId: MachineId; name: string; costUah: number; balanceAfter: number } |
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
    const machine = state.machines.find((unit) => unit.unitId === selected?.unitId);
    const ready = machine ? machineRepairReadyMinute(machine) : null;
    const task = stageO && machine ? machineFieldTask(stageO, machine.unitId) : undefined;
    const operation = task && taskOperation(task);
    const quote = stageO && task && operation ? quoteOperation(projectV41ForExecution(stageO), task.targetFieldId,
      operation, 'CONTRACTOR', task.cropId, task.taskId) : null;
    const risk = stageO?.riskEvents.find((event) => event.kind === 'MACHINE_FAULT' && event.targetId === machine?.unitId && event.resolvedOptionId === null);
    const fuelRate = machine ? getMachine(machine.modelId).fuelLitersPerHour : undefined;
    const endMinute = stageO && task ? stageO.gameMinute + task.remainingMinutes : null;
    const workField = stageO && task ? stageO.fields.find((field) => field.fieldId === task.targetFieldId) : undefined;
    const implement = stageO && task ? stageO.machines.find((unit) => unit.unitId !== machine?.unitId
      && task.machineUnitIds?.includes(unit.unitId) && getMachine(unit.modelId).workRateHaPerHour !== undefined) : undefined;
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
        <p>На складі: ${formatNumber(fleet.tank.liters)} л із ${formatNumber(fleet.tank.capacityLiters)} л${fuelRate ? ` · вистачить на ≈ ${formatNumber(fleet.tank.liters / fuelRate, 1)} год роботи` : ''} · <a href="#/mapa/hospodarstvo/sklad">Купити пальне</a></p>
        ${task && endMinute !== null ? `<p>Поточна робота: ${operation ? escapeHtml(getOperation(operation).name) : 'Робота'}${stageO && workField ? ` · ${escapeHtml(fieldLabel(stageO, workField))}` : ''}${implement ? ` · ${formatNumber(getMachine(implement.modelId).workRateHaPerHour!)} га/год` : ''} · ще ${formatDuration(task.remainingMinutes)} · закінчить ~${formatHudDate(dateForGameMinute(endMinute), endMinute % 1440)}</p>${renderProgress({ className: 'staff-progress', label: 'Поточна робота', value: Math.round((1 - task.remainingMinutes / task.durationMinutes) * 100), text: '', fillClass: 'staff-progress-fill', labelClass: 'staff-progress-label' })}` : ''}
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
        ${stageO && selected.kind === 'tractor' && !task && !machine?.fault && selected.conditionPct > 10 ? renderButton({ className: 'staff-action', attributes: ' data-work-open', content: 'Відправити на роботу' }) : ''}
        ${ui.confirm?.kind === 'service' && ui.confirm.unitId === selected.unitId ? renderConfirmService(ui.confirm) : ''}
        ${renderButton({ className: 'staff-action', availability: selected.actions.to250, reasonId: 'fleet-reason-to250', attributes: ` data-fleet-service="true" data-unit-id="${selected.unitId}" data-service-type="TO250"`, content: `ТО-250 · ${formatMoney(selected.actions.to250.costUah)}` })}
        ${renderButton({ className: 'staff-action', availability: selected.actions.repair, reasonId: 'fleet-reason-repair', attributes: ` data-fleet-service="true" data-unit-id="${selected.unitId}" data-service-type="REPAIR"`, content: `Ремонт · ${formatMoney(selected.actions.repair.costUah)}` })}
      </section>` : `
      <section class="staff-detail-card staff-empty"><h2>Техніки ще немає.</h2>${renderLinkButton({ className: 'staff-action', href: '#/tekhnika/kupivlia', content: 'Купити техніку' })}</section>`;
    return `<section class="staff-panel"><header><h2 class="sr-only">Техніка</h2><div class="section-summary-grid">${renderStatTile({ label: 'Парк', value: `${fleet.summary.total} усього · ${fleet.summary.working} працюють · ${fleet.summary.idle} вільні · ${fleet.summary.broken} потребують ремонту` })}${renderStatTile({ label: 'Спільний бак', value: `${fleet.tank.liters} / ${fleet.tank.capacityLiters} л` })}</div></header>${tabs}<div class="staff-layout"><div class="staff-list" aria-label="Парк техніки">${list || ''}</div>${card}</div>${stageO && ui.work ? renderMachineWorkDialog(stageO, ui.work) : ''}</section>`;
  }
  const groups = renderMachineOffers(offers, state, ui);
  return `<section class="staff-panel"><header><h2 class="sr-only">Техніка</h2><div class="section-summary-grid">${renderStatTile({ label: 'Парк', value: `${fleet.summary.total} одиниць` })}${renderStatTile({ label: 'Спільний бак', value: `${fleet.tank.liters} / ${fleet.tank.capacityLiters} л` })}</div></header>${tabs}${groups}</section>`;
}

function renderConfirmService(confirm: Extract<TekhnikaUiState['confirm'], { kind: 'service' }>): string {
  return `<div class="staff-confirm" role="alert"><p>${confirm.serviceType === 'TO250' ? 'ТО-250' : 'Ремонт'} ${confirm.name}: ${formatMoney(confirm.costUah)}</p>${renderButton({ className: 'staff-action', attributes: ' data-fleet-confirm="service"', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-fleet-cancel', content: 'Скасувати' })}</div>`;
}
