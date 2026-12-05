import type { UkraineOblast } from '../../../data/geo/schema';
import { fieldOblasts, fieldTiers, oblastCounts, type FieldInstance, type RefValue, type SoilZone } from '../../../data/fields/schema';
import { prepareGeometry } from './geometry';
import { fnv1a, mulberry32 } from './prng';

type Reference = (typeof fieldOblasts)[number]['price'];

function reference(data: Reference, areaHa: number, price: boolean): RefValue {
  const value = data.value;
  return {
    ...(price ? { uahPerHa: value, totalUah: Math.round(value * areaHa), basis: 'медіана угод' }
      : { uahPerHaYear: value, totalUahYear: Math.round(value * areaHa) }),
    source: price ? 'S6' : 'S7', asOf: data.asOf, secondary: true,
    label: data.neighborOblastId ? 'довідкове, за сусідньою областю' : 'довідкове',
    ...(data.neighborOblastId && data.neighborName
      ? { neighborOblastId: data.neighborOblastId, neighborName: data.neighborName } : {}),
  };
}

export function generateCatalog(worldSeed: string, geo: readonly UkraineOblast[]): FieldInstance[] {
  const geoById = new Map(geo.map((region) => [region.id, region]));
  if (geoById.size !== geo.length) throw new Error('FIELD_CATALOG_DUPLICATE_GEOMETRY');
  const output: FieldInstance[] = [];
  for (const region of [...fieldOblasts].sort((a, b) => a.id.localeCompare(b.id, 'en'))) {
    const counts = oblastCounts[region.id];
    const geometry = geoById.get(region.id);
    if (!counts || !geometry) throw new Error(`FIELD_CATALOG_MISSING_REGION:${region.id}`);
    if (!counts.totalFields) continue;
    const { bounds, contains } = prepareGeometry(geometry);
    const width = bounds.maxX - bounds.minX;
    const height = bounds.maxY - bounds.minY;
    const minDistance = 0.6 * Math.sqrt(width * height / counts.totalFields);
    const random = mulberry32(fnv1a(`${worldSeed}:${region.id}`));
    const placed: [number, number][] = [];
    const fields: FieldInstance[] = [];
    const zones = Object.entries(region.soilZones.weights) as [SoilZone, number][];
    for (const tier of [...fieldTiers].reverse()) {
      const tierFields: FieldInstance[] = [];
      for (let i = 0; i < counts.tierCounts[tier.id]; i++) {
        const max = tier.id === 'T7' ? 400 : tier.maxHa;
        const area = Math.round(Math.exp(Math.log(tier.minHa) + random() * Math.log(max / tier.minHa)) * 10) / 10;
        const shapeTemplateId = tier.templateIds[Math.floor(random() * tier.templateIds.length)];
        if (!shapeTemplateId) throw new Error(`FIELD_CATALOG_MISSING_TEMPLATE:${tier.id}`);
        const rotationDeg = Math.floor(random() * 24) * 15;
        const mirror = random() < 0.5;
        let anchor: [number, number] | null = null;
        for (let attempt = 0; attempt < 80; attempt++) {
          const x = bounds.minX + random() * width;
          const y = bounds.minY + random() * height;
          if (!contains(x, y)) continue;
          const rounded: [number, number] = [Number(x.toFixed(4)), Number(y.toFixed(4))];
          const distance = minDistance * (attempt >= 40 ? 0.5 : 1);
          if (placed.every(([px, py]) => (x - px) ** 2 + (y - py) ** 2 >= distance ** 2)
            && contains(...rounded)) {
            anchor = rounded;
            break;
          }
          anchor = contains(...rounded) ? rounded : anchor;
        }
        if (!anchor) throw new Error(`FIELD_CATALOG_ANCHOR_FAILED:${region.id}`);
        placed.push([Number(anchor[0].toFixed(12)), Number(anchor[1].toFixed(12))]);
        const roll = random();
        let cumulative = 0;
        let soilZone = zones.at(-1)?.[0];
        for (const [zone, weight] of zones) {
          cumulative += weight;
          if (roll < cumulative) { soilZone = zone; break; }
        }
        if (!soilZone) throw new Error(`FIELD_CATALOG_MISSING_SOIL:${region.id}`);
        tierFields.push({
          id: `${region.id}-F${String(fields.length + tierFields.length + 1).padStart(4, '0')}`,
          oblastId: region.id, tier: tier.id, areaHa: area, shapeTemplateId, rotationDeg, mirror, anchor, soilZone,
          cropSuitability: region.cropSuitability ? { ...region.cropSuitability.weights } : null, mode: 'free', fieldId: null,
          priceRef: null, rentRef: null,
        });
      }
      const mean = counts.tierMeanHaReal?.[tier.id];
      if (tierFields.length && mean) {
        const k = mean * tierFields.length / tierFields.reduce((sum, field) => sum + field.areaHa, 0);
        for (const field of tierFields) {
          field.areaHa = Math.round(Math.min(Math.max(field.areaHa * k, tier.minHa), tier.maxHa * 0.999) * 10) / 10;
        }
      }
      for (const field of tierFields) {
        field.priceRef = reference(region.price, field.areaHa, true);
        field.rentRef = reference(region.rent, field.areaHa, false);
      }
      fields.push(...tierFields);
    }
    output.push(...fields);
  }
  return output;
}
