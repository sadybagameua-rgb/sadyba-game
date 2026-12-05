import type { FleetUnitView, MachineOfferView } from '../../selectors/fleet';
import type { MachineId, WorldState } from '../../../core/types';
import { icon } from '../../icons';
import { formatMoney } from '../../format';
import { renderBadge, renderButton, renderCard, renderPortrait, renderProgress } from '../../components';

export interface TekhnikaUiState {
  selectedUnitId: string | null;
  viewerOpen: boolean;
  confirm: { kind: 'buy'; machineId: MachineId; name: string; costUah: number; balanceAfter: number } |
    { kind: 'service'; unitId: string; serviceType: 'TO250' | 'REPAIR'; name: string; costUah: number } | null;
}

export function renderTekhnikaPanel(
  fleet: { units: FleetUnitView[]; summary: { total: number; working: number; idle: number; broken: number }; tank: { liters: number; capacityLiters: number } },
  offers: { kind: string; label: string; offers: MachineOfferView[] }[],
  state: WorldState,
  ui: TekhnikaUiState,
): string {
  const buying = window.location.hash === '#/tekhnika/kupivlia';
  const tabs = `
    <nav class="staff-tabs" aria-label="Розділи техніки">
      <a class="staff-tab" href="#/tekhnika" ${!buying ? 'aria-current="page"' : ''}>Парк (${fleet.summary.total})</a>
      <a class="staff-tab" href="#/tekhnika/kupivlia" ${buying ? 'aria-current="page"' : ''}>Купівля</a>
    </nav>`;
  if (!buying) {
    if (ui.selectedUnitId && !fleet.units.some((unit) => unit.unitId === ui.selectedUnitId)) ui.selectedUnitId = fleet.units[0]?.unitId ?? null;
    const selected = fleet.units.find((unit) => unit.unitId === ui.selectedUnitId) ?? fleet.units[0];
    const list = fleet.units.map((unit) => renderCard(`
      <strong>${unit.name}</strong>
      <small>${unit.kindLabel}</small>
      ${renderBadge(unit.statusText, `staff-badge status-${unit.status}`)}
      <span>Стан ${unit.conditionPct} %</span>
      ${renderProgress({ className: 'staff-progress', label: `Стан ${unit.name}`, value: unit.conditionPct, text: `${unit.engineHours} мотогод.`, fillClass: 'staff-progress-fill', labelClass: 'staff-progress-label' })}
    `, 'staff-list-item', 'section', ` role="button" tabindex="0" data-fleet-unit="${unit.unitId}" data-focus-key="fleet-${unit.unitId}"`)).join('');
    const card = selected ? `
      <section class="staff-detail-card">
        ${ui.viewerOpen ? '' : `<div class="staff-silhouette">${icon('tractor', 48)}</div>`}
        <h2>${selected.name}</h2>
        ${renderButton({ className: 'staff-action secondary', attributes: ` data-viewer-toggle aria-expanded="${ui.viewerOpen}"`, content: ui.viewerOpen ? 'Сховати 3D' : '3D огляд' })}
        ${ui.viewerOpen ? '<div data-viewer-slot aria-busy="true">Завантаження 3D…</div>' : ''}
        ${renderBadge(selected.statusText, `staff-badge status-${selected.status}`)}
        <dl class="staff-facts">${selected.facts.map((fact) => `<div><dt>${fact.label}</dt><dd>${fact.value}</dd></div>`).join('')}</dl>
        <p>Стан: ${selected.conditionPct} % · мотогодини: ${selected.engineHours}</p>
        <p>ТО-250: ${selected.hoursSinceTo250} / 250 м.г.</p>
        ${selected.operator ? `<div class="staff-operator">${renderPortrait(selected.operator.portrait, { label: selected.operator.fullName, size: 'sm' })}<p>Оператор: ${selected.operator.label}</p></div>${selected.operator.blockText ? renderBadge(selected.operator.blockText, 'staff-badge fatigue-exhausted') : ''}` : `<p>Немає: найміть спеціальність «${selected.operatorNeeded}» <a href="#/pratsivnyky/naimannia">Наймання</a></p>`}
        <p><strong>Використання в грі</strong><br>${selected.simulatedUse ?? 'Поки без операцій у грі (DEC-008)'}</p>
        <p><strong>Агрегатування</strong><br>${selected.hitch.note || (selected.hitch.compatible.length ? `Парк: ${selected.hitch.compatible.join(', ')}` : '—')}</p>
        ${ui.confirm?.kind === 'service' && ui.confirm.unitId === selected.unitId ? renderConfirmService(ui.confirm) : ''}
        ${renderButton({ className: 'staff-action', attributes: ` data-fleet-service="true" data-unit-id="${selected.unitId}" data-service-type="TO250" ${selected.actions.to250.enabled ? '' : 'disabled'} aria-describedby="fleet-reason-to250"`, content: `ТО-250 · ${formatMoney(selected.actions.to250.costUah)}` })}
        ${renderButton({ className: 'staff-action', attributes: ` data-fleet-service="true" data-unit-id="${selected.unitId}" data-service-type="REPAIR" ${selected.actions.repair.enabled ? '' : 'disabled'} aria-describedby="fleet-reason-repair"`, content: `Ремонт · ${formatMoney(selected.actions.repair.costUah)}` })}
        ${selected.actions.to250.reason ? `<small id="fleet-reason-to250">${selected.actions.to250.reason}</small>` : ''}
        ${selected.actions.repair.reason ? `<small id="fleet-reason-repair">${selected.actions.repair.reason}</small>` : ''}
      </section>` : `
      <section class="staff-detail-card staff-empty"><h2>Техніки ще немає.</h2><p><a href="#/tekhnika/kupivlia">Перейти до купівлі</a></p></section>`;
    return `<section class="staff-panel"><header><h1>Техніка</h1><p>${fleet.summary.total} усього · ${fleet.summary.working} працюють · ${fleet.summary.idle} вільні · ${fleet.summary.broken} потребують ремонту</p><p>Спільний бак: ${fleet.tank.liters} / ${fleet.tank.capacityLiters} л</p></header>${tabs}<div class="staff-layout"><div class="staff-list" aria-label="Парк техніки">${list || ''}</div>${card}</div></section>`;
  }
  const groups = offers.map((group) => `
    <section class="staff-offer-group" data-fleet-group="${group.kind}">
      <h2>${group.label}</h2>
      <div class="staff-offers">${group.offers.map((offer) => `
        ${renderCard(`
          <h3>${offer.name}</h3>
          <strong>${formatMoney(offer.priceUah)}</strong>
          <dl class="staff-facts">${offer.facts.map((fact) => `<div><dt>${fact.label}</dt><dd>${fact.value}</dd></div>`).join('')}</dl>
          <p>Оператор: ${offer.operatorNeeded} · ${offer.operatorHired ? 'у штаті' : 'не найнятий'}</p>
          <p>У парку: ${offer.ownedCount}</p>
          <p>Використання в грі: ${offer.simulatedUse ?? 'Поки без операцій у грі (DEC-008)'}</p>
          ${renderButton({ className: 'staff-action', attributes: ` data-fleet-buy="${offer.machineId}" ${offer.buy.enabled ? '' : 'disabled'} aria-describedby="buy-reason-${offer.machineId}"`, content: 'Придбати' })}
          ${offer.buy.reason ? `<small id="buy-reason-${offer.machineId}">${offer.buy.reason}</small>` : ''}
          ${ui.confirm?.kind === 'buy' && ui.confirm.machineId === offer.machineId ? renderConfirmBuy(ui.confirm) : ''}
        `, 'staff-offer-card', 'section', ` data-fleet-offer="${offer.machineId}"`)}
      `).join('')}</div>
    </section>`).join('');
  return `<section class="staff-panel"><header><h1>Техніка</h1></header>${tabs}${groups}</section>`;
}

function renderConfirmBuy(confirm: Extract<TekhnikaUiState['confirm'], { kind: 'buy' }>): string {
  return `<div class="staff-confirm" role="alert"><p>Придбати ${confirm.name}: ${formatMoney(confirm.costUah)} · залишок після: ${formatMoney(confirm.balanceAfter)}</p>${renderButton({ className: 'staff-action', attributes: ' data-fleet-confirm="buy"', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-fleet-cancel', content: 'Скасувати' })}</div>`;
}
function renderConfirmService(confirm: Extract<TekhnikaUiState['confirm'], { kind: 'service' }>): string {
  return `<div class="staff-confirm" role="alert"><p>${confirm.serviceType === 'TO250' ? 'ТО-250' : 'Ремонт'} ${confirm.name}: ${formatMoney(confirm.costUah)}</p>${renderButton({ className: 'staff-action', attributes: ' data-fleet-confirm="service"', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-fleet-cancel', content: 'Скасувати' })}</div>`;
}
