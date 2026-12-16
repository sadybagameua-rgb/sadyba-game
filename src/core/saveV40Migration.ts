import { getAgronomy, getCrop } from '../data/catalog';
import { soilSupply } from './agronomy';
import { assumptions } from './config';
import { selectFieldCatalog } from './data/fieldCatalog/catalogSelection';
import { createParcelField, zeroCosts } from './fields';
import type { ActiveTask, CropGrowth, FieldTask, FieldV40, InputId, InputStock, WorldState, WorldStateV40 } from './types';

export function emptyInputs(): Record<InputId, InputStock> {
  return {
    'SKU-02': { quantity: 0, valueUah: 0 },
    'SKU-05': { quantity: 0, valueUah: 0 },
    'FERT-AN': { quantity: 0, valueUah: 0 },
    'FERT-TSP': { quantity: 0, valueUah: 0 },
    'FERT-MOP': { quantity: 0, valueUah: 0 },
    'HERB-01': { quantity: 0, valueUah: 0 },
    'INSECT-01': { quantity: 0, valueUah: 0 },
  };
}

export function migrateToV40(old: WorldState): WorldStateV40 {
  const { field, activeTask, batches, schemaVersion: _version, ...rest } = old;
  void _version;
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
      ? soilSupply(old.seed, field.fieldId) : { ...field.npk },
    tilled: field.stage !== 'FALLOW' || field.cropId !== null,
    appliedNpk: field.cropId ? { ...getCrop(field.cropId).npk } : { n: 0, p: 0, k: 0 },
    growth,
    cycle: { no: 1, openedAtMinute: 0, costs: zeroCosts() },
  };
  const fields = [home];
  if (Object.values(old.catalog.parcels).some((parcel) => parcel.mode !== 'busy')) {
    for (const parcel of selectFieldCatalog(old)) {
      const saved = old.catalog.parcels[parcel.id];
      if (saved && saved.mode !== 'busy') {
        const field = createParcelField(parcel, saved.mode, saved.since, old.seed);
        if (saved.mode === 'rented') {
          const rent = old.ledger.find((entry) =>
            entry.minute === saved.since && entry.kind === 'EXPENSE'
            && (entry.targetFieldId === parcel.id || entry.description === `Оренда ділянки ${parcel.id} на рік`));
          if (rent) field.cycle.costs.RENT = rent.amount;
        }
        fields.push(field);
      }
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

export function projectV40ToV39(state: WorldStateV40): WorldState {
  const { fields, activeTasks, inputs: _inputs, cycleHistory: _cycleHistory, adviser: _adviser, batches, ...rest } = state;
  void [_inputs, _cycleHistory, _adviser];
  const home = fields[0];
  if (!home) throw new Error('FIELD_NOT_FOUND');
  const { fieldId: _fieldId, oblastId: _oblastId, tenure, leaseUntilMinute: _leaseUntilMinute,
    appliedNpk: _appliedNpk, growth: _growth, cycle: _cycle, tilled: _tilled,
    soilAnalysisSkipped: _soilAnalysisSkipped, plannedCropId: _plannedCropId, ...legacyField } = home;
  void [_fieldId, _oblastId, _leaseUntilMinute, _appliedNpk, _growth, _cycle, _tilled, _soilAnalysisSkipped, _plannedCropId];
  const candidate = activeTasks.find((item) => item.kind === 'DELIVERY')
    ?? activeTasks.find((item) => item.kind !== 'DELIVERY' && item.targetFieldId === home.fieldId);
  const task: ActiveTask | null = candidate?.kind === 'DELIVERY' ? candidate
    : candidate && (candidate.kind === 'SOIL_ANALYSIS'
      || ((candidate.kind === 'SOWING' || candidate.kind === 'HARVEST') && candidate.cropId === undefined))
      ? { ...candidate, kind: candidate.kind as FieldTask['kind'], targetFieldId: 'FIELD-01' } : null;
  const scheduledEvents = rest.scheduledEvents.filter((event) =>
    event.kind === 'DAILY_WORLD_UPDATE' || (task !== null && event.kind === 'TASK_COMPLETION' && event.taskId === task.taskId));
  const catalog = { ...rest.catalog, parcels: { ...rest.catalog.parcels } };
  for (const field of fields.slice(1)) {
    const parcel = catalog.parcels[field.fieldId];
    if (field.tenure === 'LEASED' && field.leaseUntilMinute !== null && parcel?.mode === 'rented') {
      catalog.parcels[field.fieldId] = {
        ...parcel,
        since: field.leaseUntilMinute - assumptions.parcelRentTermGameMinutes,
      };
    }
  }
  return {
    ...rest,
    catalog,
    schemaVersion: 39,
    field: { ...legacyField, fieldId: 'FIELD-01', leased: tenure !== 'NONE' },
    activeTask: task,
    batches: batches.map(({ cycleRef: _cycleRef, ...batch }) => {
      void _cycleRef;
      return batch;
    }),
    scheduledEvents,
  };
}

export function mergeV39IntoV40(previous: WorldStateV40, updated: WorldState): WorldStateV40 {
  const migrated = migrateToV40(updated);
  const home = migrated.fields[0];
  const previousHome = previous.fields[0];
  if (!home || !previousHome) throw new Error('FIELD_NOT_FOUND');
  const homeGrowth = home.cropId === previousHome.cropId ? previousHome.growth : home.growth;
  const fields = [
    {
      ...home,
      tenure: previousHome.tenure,
      leaseUntilMinute: previousHome.leaseUntilMinute,
      npk: !previousHome.soilAnalyzed && home.soilAnalyzed ? home.npk : previousHome.npk,
      tilled: previousHome.tilled,
      ...(previousHome.soilAnalysisSkipped !== undefined ? { soilAnalysisSkipped: previousHome.soilAnalysisSkipped } : {}),
      ...(previousHome.plannedCropId !== undefined ? { plannedCropId: previousHome.plannedCropId } : {}),
      growth: homeGrowth,
      cycle: previousHome.cycle,
      appliedNpk: previousHome.appliedNpk,
    },
    ...migrated.fields.slice(1).map((field) => {
      const previousField = previous.fields.find((item) => item.fieldId === field.fieldId);
      return previousField
        ? {
          ...field, ...previousField, tenure: field.tenure,
          leaseUntilMinute: field.tenure === previousField.tenure
            ? previousField.leaseUntilMinute : field.leaseUntilMinute,
        }
        : field;
    }),
  ];
  const externalTasks = previous.activeTasks.filter((task) =>
    task.kind !== 'DELIVERY' && task.targetFieldId !== 'FIELD-01');
  const homeTask = migrated.activeTasks.find((task) => task.kind !== 'DELIVERY')
    ?? previous.activeTasks.find((task) =>
      task.kind !== 'DELIVERY' && task.targetFieldId === previousHome.fieldId
      && (task.kind === 'SOIL_ANALYSIS' || task.kind === 'TILL' || task.kind === 'DISC'
        || task.kind === 'PEST_SCOUT'
        || task.kind === 'FERTILIZE' || task.kind === 'SPRAY'
        || ((task.kind === 'SOWING' || task.kind === 'HARVEST') && task.cropId !== undefined)));
  const delivery = updated.activeTask?.kind === 'DELIVERY'
    ? migrated.activeTasks.find((task) => task.kind === 'DELIVERY') : undefined;
  const activeTasks = [
    ...externalTasks.filter((task) =>
      task.kind !== 'DELIVERY' && fields.some((field) => field.fieldId === task.targetFieldId)),
    ...(homeTask ? [homeTask] : []),
    ...(delivery ? [delivery] : []),
  ];
  const taskIds = new Set(activeTasks.map((task) => task.taskId));
  const scheduledEvents = [
    ...migrated.scheduledEvents.filter((event) =>
      event.kind === 'DAILY_WORLD_UPDATE' || taskIds.has(event.taskId)),
  ];
  const scheduledEventIds = new Set(scheduledEvents.map((event) => event.eventId));
  for (const event of previous.scheduledEvents) {
    if (event.kind === 'TASK_COMPLETION' && taskIds.has(event.taskId)
      && !scheduledEventIds.has(event.eventId)) {
      scheduledEvents.push(event);
      scheduledEventIds.add(event.eventId);
    }
  }
  scheduledEvents.sort((a, b) =>
    a.dueGameMinute - b.dueGameMinute || a.priority - b.priority || a.sequence - b.sequence);
  const cycleRefs = new Map(previous.batches.map((batch) => [batch.batchId, batch.cycleRef]));
  const cycleHistory = previous.cycleHistory.map((report) => structuredClone(report));
  for (const task of previous.activeTasks) {
    if (task.kind !== 'DELIVERY' || updated.activeTask?.taskId === task.taskId) continue;
    const batch = previous.batches.find((item) => item.batchId === task.batchId);
    if (!batch?.cycleRef) continue;
    const report = cycleHistory.find((item) => `${item.fieldId}#${item.cycleNo}` === batch.cycleRef);
    const revenue = updated.ledger.find((entry) => entry.key === `SALE-${task.taskId}`)?.amount ?? 0;
    if (report && revenue > 0) {
      report.soldTons = Number((report.soldTons + task.quantityTons).toFixed(3));
      report.revenueUah = Number((report.revenueUah + revenue).toFixed(2));
    }
  }
  return {
    ...migrated,
    fields,
    activeTasks,
    scheduledEvents,
    nextScheduledEventSequence: Math.max(migrated.nextScheduledEventSequence, previous.nextScheduledEventSequence),
    batches: migrated.batches.map((batch) => ({
      ...batch, cycleRef: cycleRefs.get(batch.batchId) ?? null,
    })),
    inputs: previous.inputs,
    cycleHistory,
    adviser: previous.adviser,
  };
}
