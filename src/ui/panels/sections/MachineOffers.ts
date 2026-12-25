import { canHitch } from '../../../core/fleet';
import type { WorldState } from '../../../core/types';
import { getMachine } from '../../../data/catalog';
import { renderButton, renderCard } from '../../components';
import { renderIconSlot } from '../../components/IconSlot';
import { formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import type { MachineOfferView } from '../../selectors/fleet';
import { selectMachineArt } from '../../selectors/machineArt';
import type { TekhnikaUiState } from './TekhnikaPanel';

type OfferGroup = { kind: string; label: string; offers: MachineOfferView[] };

export function renderMachineOffers(groups: OfferGroup[], state: WorldState, ui: TekhnikaUiState, market = false): string {
  const grouped = market ? [
    ...groups.filter((group) => group.kind === 'tractor'),
    { kind: 'discs', label: 'Диски', offers: ['M-19', 'M-13'].flatMap((id) =>
      groups.flatMap((group) => group.offers).filter((offer) => offer.machineId === id)) },
    ...groups.filter((group) => group.kind !== 'tractor').map((group) => ({
      ...group, offers: group.offers.filter((offer) => offer.machineId !== 'M-19' && offer.machineId !== 'M-13'),
    })),
  ] : groups;
  return grouped.filter((group) => group.offers.length).map((group) => `
    <section class="staff-offer-group" data-fleet-group="${group.kind}">
      <h2>${escapeHtml(group.label)}</h2>
      <div class="staff-offers">${group.offers.map((offer) => {
    const definition = getMachine(offer.machineId);
    const art = selectMachineArt(offer.machineId, '512');
    const compatibility = offer.kind === 'tractor'
      ? `<p>Підходить до: дискова борона 1,8 м — ${canHitch(definition, getMachine('M-19')) ? 'так' : 'ні'} · дискова борона 6 м — ${canHitch(definition, getMachine('M-13')) ? 'так' : 'ні'}</p>`
      : definition.tractorPowerHpMin !== undefined
        ? `<p>Для тракторів від ${definition.tractorPowerHpMin} к.с. · ${state.machines.some((unit) => canHitch(getMachine(unit.modelId), definition)) ? 'є в парку' : 'немає в парку'}</p>` : '';
    const confirm = ui.confirm?.kind === 'buy' && ui.confirm.machineId === offer.machineId
      ? `<div class="staff-confirm" role="alert"><p>Придбати ${escapeHtml(ui.confirm.name)}: ${formatMoney(ui.confirm.costUah)} · залишок після: ${formatMoney(ui.confirm.balanceAfter)}</p>${ui.confirm.pickupNote ? `<p data-buy-pickup>${escapeHtml(ui.confirm.pickupNote)}</p>` : ''}${renderButton({ className: 'staff-action', attributes: ' data-fleet-confirm="buy"', content: 'Підтвердити' })}${renderButton({ className: 'staff-action secondary', attributes: ' data-fleet-cancel', content: 'Скасувати' })}</div>` : '';
    return renderCard(`
      ${art ? `<img class="machine-offer-art" src="${escapeHtml(art)}" alt="${escapeHtml(offer.name)}" loading="lazy" decoding="async">` : renderIconSlot({ id: 'tekhnika', size: 'more' })}
      <h3>${escapeHtml(offer.name)}</h3>
      <strong>${formatMoney(offer.priceUah)}</strong>
      <dl class="staff-facts">${offer.facts.map((fact) => `<div><dt>${escapeHtml(fact.label)}</dt><dd>${escapeHtml(fact.value)}</dd></div>`).join('')}</dl>
      ${compatibility}
      <p>Оператор: ${escapeHtml(offer.operatorNeeded)} · ${offer.operatorHired ? 'у штаті' : 'не найнятий'}</p>
      <p>У парку: ${offer.ownedCount}</p>
      ${renderButton({ className: 'staff-action', availability: offer.buy, reasonId: `buy-reason-${offer.machineId}`, attributes: ` data-fleet-buy="${offer.machineId}"`, content: `Купити · ${formatMoney(offer.priceUah)}` })}
      ${confirm}
    `, 'staff-offer-card', 'section', ` data-fleet-offer="${offer.machineId}"`);
  }).join('')}</div>
    </section>`).join('');
}
