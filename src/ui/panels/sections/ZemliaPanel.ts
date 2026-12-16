import { shortDateForGameMinute } from '../../../core/calendar';
import { fieldLabel } from '../../../core/fields';
import type { WorldStateV40 } from '../../../core/types';
import type { FieldInstance } from '../../../data/fields/schema';
import { renderButton } from '../../components';
import { formatHa, formatMoney } from '../../format';
import { getCrop } from '../../../data/catalog';
import { escapeHtml } from '../../html';
import { renderParcelConfirmation } from '../mapa/ParcelConfirmation';
import { explainRefusal } from '../../selectors/action';
import { selectLand } from '../../selectors/land';
import { renderSegmented } from '../../components';
import { fieldTiers } from '../../../data/fields/schema';
import { siteCatalog } from '../../../data/catalog';
import { nearestStation, roadKm } from '../../../core/logistics';
import { formatNumber } from '../../format';

function siteDistances(field: FieldInstance): string {
  const from: [number, number] = [field.anchor[0], field.anchor[1]];
  const station = nearestStation(from, field.oblastId);
  const dealer = siteCatalog.find((site) => site.kind === 'DEALER' && site.oblastId === field.oblastId);
  const parts = [
    station ? `${formatNumber(roadKm(from, station.lonLat), 1)} км до ${station.name}` : null,
    dealer ? `${formatNumber(roadKm(from, dealer.lonLat), 1)} км до дилера` : null,
  ].filter((part) => part !== null);
  return parts.length ? `<p data-land-distance>${escapeHtml(parts.join(' · '))}</p>` : '';
}

export interface ZemliaUiState { confirm: { parcelId: string; kind: 'rent' | 'buy' } | null }

export function renderZemliaPanel(state: WorldStateV40, catalog: readonly FieldInstance[], ui: ZemliaUiState,
  hash: string = typeof window === 'undefined' ? '#/zemlia' : window.location.hash): string {
  const land = selectLand(state, catalog);
  const forSale = hash.split('?')[0] === '#/zemlia/na-prodazh';
  const tabs = `<div class="staff-tabs">${renderSegmented({
    label: 'Розділи землі', dataAttr: 'data-section-hash', items: [
      { id: '#/zemlia', label: `Мої поля (${land.owned.length})`, href: '#/zemlia', active: !forSale },
      { id: '#/zemlia/na-prodazh', label: 'На продаж', href: '#/zemlia/na-prodazh', active: forSale },
    ],
  })}</div>`;
  const owned = land.owned.map((field) => `<section class="staff-offer-card"><h3>${escapeHtml(fieldLabel(state, field))}</h3>
    <p>${formatHa(field.areaHa)} · ${field.tenure === 'OWNED' ? 'Власне' : field.leaseUntilMinute === null ? 'Оренда' : `Оренда до ${shortDateForGameMinute(field.leaseUntilMinute)}`}</p>
    <p>${field.cropId ? escapeHtml(getCrop(field.cropId).name) : field.tilled ? 'Ґрунт оброблено' : 'Поле вільне'}</p>
    ${renderButton({ className: 'staff-action', attributes: ` data-land-open="${escapeHtml(field.fieldId)}"`, content: 'Відкрити' })}</section>`).join('');
  const nearby = land.nearby.map(({ field, rent, buy, rentPrice, buyPrice }, index) => {
    const name = `${fieldTiers.find((tier) => tier.id === field.tier)?.name ?? 'Ділянка'} · ${formatHa(field.areaHa)}`;
    const button = (kind: 'rent' | 'buy') => {
      const result = kind === 'rent' ? rent : buy;
      return renderButton({ className: 'staff-action', attributes: ` data-land-acquire="${kind}" data-land-parcel="${escapeHtml(field.id)}"`,
        availability: result.ok ? undefined : explainRefusal(result.code), reasonId: `land-${kind}-${index}`,
        content: kind === 'rent' ? 'Орендувати' : 'Купити' });
    };
    const confirm = ui.confirm?.parcelId === field.id
      ? renderParcelConfirmation(ui.confirm.kind, name, ui.confirm.kind === 'rent' ? rentPrice : buyPrice,
        state.balance.UAH - ((ui.confirm.kind === 'rent' ? rentPrice : buyPrice) ?? 0)) : '';
    return `<section class="staff-offer-card" data-land-sale="${escapeHtml(field.id)}"><h3>${escapeHtml(name)}</h3>${siteDistances(field)}
      <p>Оренда на рік: ${rentPrice === null ? 'Ціну не вказано' : formatMoney(rentPrice)} · Купівля: ${buyPrice === null ? 'Ціну не вказано' : formatMoney(buyPrice)}</p>
      ${button('rent')}${button('buy')}${confirm}
      <a href="#/mapa/oblast/${encodeURIComponent(field.oblastId)}">Показати на мапі</a></section>`;
  }).join('');
  return `${tabs}<section class="staff-panel">${forSale
    ? `<h2>На продаж</h2><div class="staff-offers">${nearby || '<p>Доступних ділянок поруч немає.</p>'}</div>`
    : `<h2>Мої поля</h2><div class="staff-offers">${owned || `<p>Полів ще немає.</p><a class="ui-button ui-button--secondary" href="#/zemlia/na-prodazh">На продаж</a>`}</div>`}</section>`;
}
