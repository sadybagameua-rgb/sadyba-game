import { ukraineOblasts } from '../../../data/geo/schema';
import type { FieldInstance } from '../../../data/fields/schema';
import type { WorldState } from '../../types';
import { generateCatalog } from './generateCatalog';

let cachedSeed: string | null = null;
let cachedCatalog: FieldInstance[] = [];

export function selectFieldCatalog(state: Pick<WorldState, 'catalog'>): FieldInstance[] {
  const { generatorVersion, worldSeed, parcels } = state.catalog;
  if (generatorVersion !== 'fieldgen-2') throw new Error('FIELD_CATALOG_VERSION_UNSUPPORTED');
  if (cachedSeed !== worldSeed) {
    const generated = generateCatalog(worldSeed, ukraineOblasts.features);
    cachedSeed = worldSeed;
    cachedCatalog = generated;
  }
  const result = structuredClone(cachedCatalog);
  const fields = new Map(result.map((field) => [field.id, field]));
  for (const [id, delta] of Object.entries(parcels)) {
    const field = fields.get(id);
    if (!field) throw new Error(`FIELD_CATALOG_UNKNOWN_PARCEL:${id}`);
    field.mode = delta.mode;
    field.fieldId = delta.fieldId ?? null;
  }
  return result;
}
