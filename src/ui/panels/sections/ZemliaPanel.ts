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

export interface ZemliaUiState { confirm: { parcelId: string; kind: 'rent' | 'buy' } | null }

export function renderZemliaPanel(state: WorldStateV40, catalog: readonly FieldInstance[], ui: ZemliaUiState): string {
  const land = selectLand(state, catalog);
  const owned = land.owned.map((field) => `<section class="staff-offer-card"><h3>${escapeHtml(fieldLabel(state, field))}</h3>
    <p>${formatHa(field.areaHa)} · ${field.tenure === 'OWNED' ? 'Власне' : field.leaseUntilMinute === null ? 'Оренда' : `Оренда до ${shortDateForGameMinute(field.leaseUntilMinute)}`}</p>
    <p>${field.cropId ? escapeHtml(getCrop(field.cropId).name) : field.tilled ? 'Ґрунт оброблено' : 'Поле вільне'}</p>
    ${renderButton({ className: 'staff-action', attributes: ` data-land-open="${escapeHtml(field.fieldId)}"`, content: 'Відкрити' })}</section>`).join('');
  const nearby = land.nearby.map(({ field, rent, buy, rentPrice, buyPrice }, index) => {
    const name = `Ділянка ${index + 1}`;
    const button = (kind: 'rent' | 'buy') => {
      const result = kind === 'rent' ? rent : buy;
      return renderButton({ className: 'staff-action', attributes: ` data-land-acquire="${kind}" data-land-parcel="${escapeHtml(field.id)}"`,
        availability: result.ok ? undefined : explainRefusal(result.code), reasonId: `land-${kind}-${index}`,
        content: kind === 'rent' ? 'Орендувати' : 'Купити' });
    };
    const confirm = ui.confirm?.parcelId === field.id
      ? renderParcelConfirmation(ui.confirm.kind, name, ui.confirm.kind === 'rent' ? rentPrice : buyPrice,
        state.balance.UAH - ((ui.confirm.kind === 'rent' ? rentPrice : buyPrice) ?? 0)) : '';
    return `<section class="staff-offer-card"><h3>${name}</h3><p>${formatHa(field.areaHa)}</p>
      <p>Оренда на рік: ${rentPrice === null ? 'Ціну не вказано' : formatMoney(rentPrice)} · Купівля: ${buyPrice === null ? 'Ціну не вказано' : formatMoney(buyPrice)}</p>
      ${button('rent')}${button('buy')}${confirm}
      <a href="#/mapa/oblast/${encodeURIComponent(field.oblastId)}">Показати на мапі</a></section>`;
  }).join('');
  return `<section class="staff-panel"><h2>Мої поля</h2><div class="staff-offers">${owned || '<p>Полів ще немає.</p>'}</div>
    <h2>Поруч із садибою</h2><div class="staff-offers">${nearby || '<p>Доступних ділянок поруч немає.</p>'}</div></section>`;
}
