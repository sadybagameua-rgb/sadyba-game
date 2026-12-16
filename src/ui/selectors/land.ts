import { checkParcelAction, isTierUnlocked, parcelMode, quoteParcel, selectStartParcelId } from '../../core/parcels';
import type { WorldStateV40 } from '../../core/types';
import type { FieldInstance } from '../../data/fields/schema';

export function selectLand(state: WorldStateV40, catalog: readonly FieldInstance[]) {
  const startId = selectStartParcelId(catalog, state.catalog.startOblastId);
  const home = catalog.find((field) => field.id === startId);
  const distance = (field: FieldInstance) => {
    if (!home) return Infinity;
    const latitude = (home.anchor[1] + field.anchor[1]) * Math.PI / 360;
    return Math.hypot((field.anchor[0] - home.anchor[0]) * Math.cos(latitude), field.anchor[1] - home.anchor[1]);
  };
  const nearby = home ? catalog.filter((field) => field.oblastId === home.oblastId
    && isTierUnlocked(state, field.tier) && parcelMode(state, catalog, field) === 'free')
    .sort((a, b) => distance(a) - distance(b) || a.id.localeCompare(b.id, 'en')).slice(0, 6)
    .map((field) => ({
      field,
      rentPrice: quoteParcel(field, 'rent'),
      buyPrice: quoteParcel(field, 'buy'),
      rent: checkParcelAction(state, catalog, field.id, 'rent'),
      buy: checkParcelAction(state, catalog, field.id, 'buy'),
    })) : [];
  return { owned: state.fields.filter((field) => field.tenure !== 'NONE'), nearby };
}
