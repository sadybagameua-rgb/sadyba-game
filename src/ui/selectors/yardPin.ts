import { getAnimal } from '../../data/catalog';
import { assumptions } from '../../core/config';
import { selectFieldCatalog } from '../../core/data/fieldCatalog/catalogSelection';
import { selectStartParcelId } from '../../core/parcels';
import { projectV40ToV39 } from '../../core/saveV40Migration';
import type { WorldStateV40 } from '../../core/types';
import { selectHudResources } from './hudResources';
import { selectNavAttention } from './navigation';
import { selectAnimals, selectDevelopment } from './sadyba';

export function selectYardPin(state: WorldStateV40): {
  oblastId: string; anchor: [number, number]; label: 'Господарство'; attention: number; hints: string[];
} {
  const catalog = selectFieldCatalog(state);
  const oblastId = state.catalog.startOblastId;
  const startId = selectStartParcelId(catalog, oblastId);
  const start = catalog.find((field) => field.id === startId);
  if (!start) throw new Error('START_PARCEL_NOT_FOUND');
  const legacy = projectV40ToV39(state);
  const hints: string[] = [];
  const faults = state.machines.filter((machine) => machine.fault).length;
  if (faults) hints.push(`Поломки техніки: ${faults}`);
  const illness = state.riskEvents?.filter((risk) => risk.kind === 'WORKER_ILL' && risk.resolvedOptionId === null).length ?? 0;
  if (illness) hints.push(`Невирішені лікарняні: ${illness}`);
  const pendingFaults = state.riskEvents?.filter((risk) => risk.kind === 'MACHINE_FAULT' && risk.resolvedOptionId === null).length ?? 0;
  if (pendingFaults && !faults) hints.push(`Невирішені поломки: ${pendingFaults}`);
  const overdue = state.machines.filter((machine) => machine.hoursSinceTo250 > assumptions.to250IntervalEngineHours).length;
  if (overdue) hints.push(`Прострочене ТО: ${overdue}`);
  if (state.eventLog.some((line) => line.startsWith(state.calendarDate) && line.includes('Ціновий сигнал:'))) hints.push('Спрацював ціновий сигнал');
  const workers = selectNavAttention(legacy);
  if (workers) hints.push('Працівники потребують уваги');
  if (state.batches.some((batch) => batch.quantityTons > batch.reservedTons)) hints.push('Є непроданий урожай');
  if (state.machines.length > 0 && selectHudResources(legacy).fuel.low) hints.push('Мало пального');
  if (state.eggBatches.some((batch) => batch.quantityThousands > 0
    && batch.expiresAtMinute - state.gameMinute <= 3 * 1440)) hints.push('Яйця скоро зіпсуються');
  const animals = selectAnimals(legacy);
  if (animals.heads > 0) {
    const daily = state.animals.reduce((sum, herd) => {
      const animal = getAnimal(herd.animalId);
      return {
        feed: sum.feed + animal.dailyFeedKgPerHead * herd.heads,
        water: sum.water + animal.dailyWaterLitersPerHead * herd.heads / 1000,
      };
    }, { feed: 0, water: 0 });
    if (animals.feedKg < 3 * daily.feed) hints.push('Мало корму');
    if (animals.waterCubicMeters < 3 * daily.water) hints.push('Мало води');
  }
  if (state.fields.some((field) => field.tenure !== 'NONE')
    && selectDevelopment(legacy).nextStage?.upgrade.enabled) hints.push('Доступний розвиток господарства');
  return {
    oblastId, anchor: [...start.anchor], label: 'Господарство',
    attention: hints.length + Math.max(0, workers - 1) + Math.max(0, faults - 1)
      + Math.max(0, illness - 1) + Math.max(0, overdue - 1) + (!faults ? Math.max(0, pendingFaults - 1) : 0), hints,
  };
}
