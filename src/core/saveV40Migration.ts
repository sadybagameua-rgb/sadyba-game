import { getAgronomy, getCrop } from '../data/catalog';
import { assumptions } from './config';
import { selectFieldCatalog } from './data/fieldCatalog/selectFieldCatalog';
import { createParcelField, zeroCosts } from './fields';
import { uniform01 } from './random';
import type { CropGrowth, FieldV40, InputId, InputStock, WorldState, WorldStateV40 } from './types';

export function emptyInputs(): Record<InputId, InputStock> {
  return {
    'SKU-02': { quantity: 0, valueUah: 0 },
    'SKU-05': { quantity: 0, valueUah: 0 },
    'FERT-AN': { quantity: 0, valueUah: 0 },
    'FERT-TSP': { quantity: 0, valueUah: 0 },
    'FERT-MOP': { quantity: 0, valueUah: 0 },
    'HERB-01': { quantity: 0, valueUah: 0 },
  };
}

function migratedSoil(seed: number, fieldId: string): FieldV40['npk'] {
  const amount = (element: 'n' | 'p' | 'k') => {
    const [min, max] = assumptions.soilSupplyKgPerHa[element];
    return Math.round(min + (max - min) * uniform01(`${seed}:soil:${fieldId}:${element}`));
  };
  return { n: amount('n'), p: amount('p'), k: amount('k') };
}

export function migrateToV40(old: WorldState): WorldStateV40 {
  const { field, activeTask, batches, schemaVersion: _version, ...rest } = old;
  const growing = field.stage === 'SOWN' || field.stage === 'GROWING'
    || field.stage === 'READY' || field.stage === 'HARVESTING';
  let growth: CropGrowth | null = null;
  if (growing) {
    const phases = field.cropId ? getAgronomy(field.cropId).phases : [];
    const phaseIndex = phases.reduce((index, phase, i) => phase.fromPct <= field.progressPct ? i : index, 0);
    growth = {
      sownAtMinute: old.gameMinute, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
      weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: phaseIndex,
    };
  }
  const { leased, ...fieldData } = field;
  const home: FieldV40 = {
    ...fieldData,
    oblastId: old.catalog.startOblastId,
    tenure: leased ? 'LEASED' : 'NONE',
    leaseUntilMinute: leased ? old.gameMinute + assumptions.parcelRentTermGameMinutes : null,
    npk: field.soilAnalyzed && Object.values(field.npk).every((value) => value === 0)
      ? migratedSoil(old.seed, field.fieldId) : { ...field.npk },
    tilled: field.stage !== 'FALLOW' || field.cropId !== null,
    appliedNpk: field.cropId ? { ...getCrop(field.cropId).npk } : { n: 0, p: 0, k: 0 },
    growth,
    cycle: { no: 1, openedAtMinute: 0, costs: zeroCosts() },
  };
  const fields = [home];
  if (Object.values(old.catalog.parcels).some((parcel) => parcel.mode !== 'busy')) {
    for (const parcel of selectFieldCatalog(old)) {
      const saved = old.catalog.parcels[parcel.id];
      if (saved && saved.mode !== 'busy') fields.push(createParcelField(parcel, saved.mode, saved.since));
    }
  }
  return {
    ...rest,
    schemaVersion: 40,
    fields,
    activeTasks: activeTask
      ? [activeTask.kind === 'DELIVERY' ? { ...activeTask }
        : { ...activeTask, executor: activeTask.machineUnitId ? 'OWN' : 'CONTRACTOR' }]
      : [],
    batches: batches.map((batch) => ({ ...batch, cycleRef: null })),
    inputs: emptyInputs(),
    cycleHistory: [],
    adviser: { enabled: false, seenTipIds: [] },
  };
}
