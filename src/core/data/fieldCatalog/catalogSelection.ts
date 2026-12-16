import { ukraineOblasts } from '../../../data/geo/schema';
import type { FieldInstance } from '../../../data/fields/schema';
import type { WorldState } from '../../types';
import { generateCatalog } from './generateCatalog';

let cachedSeed: string | null = null;
let cachedCatalog: readonly FieldInstance[] = [];
let cachedParcels: string | null = null;
let cachedSelection: readonly FieldInstance[] = [];

function freezeField(field: FieldInstance): FieldInstance {
  Object.freeze(field.anchor);
  if (field.cropSuitability) Object.freeze(field.cropSuitability);
  if (field.priceRef) Object.freeze(field.priceRef);
  if (field.rentRef) Object.freeze(field.rentRef);
  return Object.freeze(field);
}

export function selectFieldCatalog(state: Pick<WorldState, 'catalog'>): readonly FieldInstance[] {
  const { generatorVersion, worldSeed, parcels } = state.catalog;
  if (generatorVersion !== 'fieldgen-2') throw new Error('FIELD_CATALOG_VERSION_UNSUPPORTED');
  if (cachedSeed !== worldSeed) {
    const generated = generateCatalog(worldSeed, ukraineOblasts.features).map(freezeField);
    cachedSeed = worldSeed;
    cachedCatalog = Object.freeze(generated);
    cachedParcels = null;
  }
  const parcelKey = JSON.stringify(parcels);
  if (cachedParcels !== parcelKey) {
    const deltas = new Map(Object.entries(parcels));
    const selection = Object.freeze(cachedCatalog.map((field) => {
      const delta = deltas.get(field.id);
      if (!delta) return field;
      deltas.delete(field.id);
      return freezeField({ ...field, mode: delta.mode, fieldId: delta.fieldId ?? null });
    }));
    const unknownParcelId = deltas.keys().next().value;
    if (unknownParcelId) throw new Error(`FIELD_CATALOG_UNKNOWN_PARCEL:${unknownParcelId}`);
    cachedSelection = selection;
    cachedParcels = parcelKey;
  }
  return cachedSelection;
}
