import { z } from 'zod';
import { assumptions } from './config';
import {
  animalIds, getInfrastructure, getMachine, getProcessingRecipe, getRoute, machineIds, specialtyIds, MARKET_IDS,
} from '../data/catalog';
import { enqueueEvent } from './eventQueue';
import { corridor, createMarketAt } from './market';
import type { ScheduledDailyWorldUpdateEvent, ScheduledTaskCompletionEvent, WorldState, WorldStateV40, WorldStateV41 } from './types';
import { catalogStateSchema } from './data/fieldCatalog/catalogState';
import { isRainBlocked, weatherForDate } from './weather';
import { fieldV40Schema, stateV40FieldsSchema } from './saveV40Fields';
import { migrateToV40 } from './saveV40Migration';
import { migrateToV41, projectV41ToV40 } from './saveV41Migration';
import { operationDurationMinutes } from './operations';

const workerSchemaV37 = z.object({
  workerId: z.string(), specialtyId: z.enum(specialtyIds as [typeof specialtyIds[number], ...typeof specialtyIds]),
  grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  monthlySalaryUah: z.number().nonnegative(),
});
const workerSchemaV38 = workerSchemaV37.extend({
  hiredAtMinute: z.number().int().nonnegative(),
  workedHours: z.number().nonnegative(),
  fatiguePct: z.number().min(0).max(100),
  training: z.object({
    targetGrade: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    untilMinute: z.number().int().positive(),
  }).nullable(),
});
const moodDefaults = { moodPct: assumptions.moodStartPct, overloadDays: 0, underpaidDays: 0, raise: null, notice: null, nextRaiseMinute: 0 };
const workerSchema = z.preprocess((value) => {
  if (typeof value !== 'object' || value === null) return value;
  const worker = value as Record<string, unknown>;
  return Object.keys(moodDefaults).every((key) => !(key in worker)) ? { ...worker, ...moodDefaults } : worker;
}, workerSchemaV38.extend({
  moodPct: z.number().min(0).max(100),
  overloadDays: z.number().int().nonnegative(),
  underpaidDays: z.number().int().nonnegative(),
  raise: z.object({ requestedSalaryUah: z.number().positive(), sinceMinute: z.number().int().nonnegative() }).nullable(),
  notice: z.object({ untilMinute: z.number().int().positive(), reason: z.enum(['OVERLOAD', 'PAY']) }).nullable(),
  nextRaiseMinute: z.number().int().nonnegative(),
}));

const stateSchemaV38 = z.object({
  schemaVersion: z.literal(38),
  catalog: catalogStateSchema,
  regionId: z.literal('R-01'),
  unlockedRegions: z.array(z.enum(['R-01', 'R-02'])),
  developmentStage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  deliveredTonsTotal: z.number().nonnegative(),
  gameMinute: z.number().nonnegative(),
  legacyPriceTransition: z.object({ startGameMinute: z.number().nonnegative() }).nullable().optional(),
  calendarDate: z.string(),
  lastRealTimestamp: z.number(),
  balance: z.object({ UAH: z.number(), EUR: z.number(), USD: z.number() }),
  ledger: z.array(z.object({
    key: z.string(), minute: z.number(), kind: z.enum(['INCOME', 'EXPENSE']),
    currency: z.enum(['UAH', 'EUR', 'USD']), amount: z.number().nonnegative(), description: z.string(),
    targetFieldId: z.string().min(1).optional(),
    marketId: z.enum(MARKET_IDS).optional(), quantityTons: z.number().positive().optional(),
  })),
  fuelStockLiters: z.number().nonnegative(),
  fuelMovements: z.array(z.object({
    movementId: z.string().min(1), minute: z.number().int().nonnegative(),
    direction: z.enum(['IN', 'OUT']), liters: z.number().positive(), reason: z.string().min(1),
  })),
  processedCommandKeys: z.array(z.string()),
  field: z.object({
    fieldId: z.literal('FIELD-01'), areaHa: z.number().positive(), leased: z.boolean(),
    soilAnalyzed: z.boolean(), humusPct: z.number(), moisturePct: z.number(),
    npk: z.object({ n: z.number(), p: z.number(), k: z.number() }),
    cropId: z.enum(['C-03', 'C-08']).nullable(),
    stage: z.enum(['FALLOW', 'SOIL_ANALYSIS', 'SOWN', 'GROWING', 'READY', 'HARVESTING']),
    progressPct: z.number().min(0).max(100), growthRemainingMinutes: z.number().nonnegative(),
    previousCropId: z.string().nullable(),
  }),
  batches: z.array(z.object({
    batchId: z.string(), skuCode: z.enum(['SKU-21', 'SKU-26']), quantityTons: z.number().nonnegative(),
    reservedTons: z.number().nonnegative(), moisturePct: z.number(), qualityPct: z.number(),
    harvestedAtMinute: z.number(), expiresAtMinute: z.number(), storageId: z.literal('ST-LOCAL'),
  })),
  machines: z.array(z.object({
    unitId: z.string(), modelId: z.enum(machineIds as [typeof machineIds[number], ...typeof machineIds]),
    conditionPct: z.number().min(0).max(100), engineHours: z.number().nonnegative(),
    hoursSinceTo250: z.number().nonnegative(),
  })),
  workers: z.array(workerSchemaV38),
  poultryHouseOwned: z.boolean(),
  animals: z.array(z.object({
    batchId: z.string(), animalId: z.enum(animalIds as [typeof animalIds[number], ...typeof animalIds]),
    heads: z.number().int().positive(), healthPct: z.number().min(0).max(100), ageDays: z.number().int().nonnegative(),
  })),
  feedStockKg: z.number().nonnegative(),
  waterStockCubicMeters: z.number().nonnegative(),
  eggBatches: z.array(z.object({
    batchId: z.string(), quantityThousands: z.number().nonnegative(),
    harvestedAtMinute: z.number(), expiresAtMinute: z.number(),
  })),
  processingPlantOwned: z.boolean(),
  processedBatches: z.array(z.object({
    batchId: z.string(), skuCode: z.enum(['SKU-74', 'SKU-75']),
    quantityTons: z.number().nonnegative(), createdAtMinute: z.number().nonnegative(),
  })),
  processedTonsToday: z.number().nonnegative(),
  processingDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  payrollArrearsUah: z.number().nonnegative(),
  scheduledEvents: z.array(z.discriminatedUnion('kind', [
    z.object({
      eventId: z.string().min(1), dueGameMinute: z.number().int().nonnegative(),
      priority: z.literal(0), sequence: z.number().int().nonnegative(), kind: z.literal('DAILY_WORLD_UPDATE'),
    }),
    z.object({
      eventId: z.string().min(1), dueGameMinute: z.number().int().nonnegative(),
      priority: z.literal(1), sequence: z.number().int().nonnegative(),
      kind: z.literal('TASK_COMPLETION'), taskId: z.string().min(1),
    }),
  ])),
  nextScheduledEventSequence: z.number().int().nonnegative(),
  activeTask: z.null().or(z.union([z.object({
    taskId: z.string(), kind: z.enum(['SOIL_ANALYSIS', 'SOWING', 'HARVEST']),
    targetFieldId: z.literal('FIELD-01'), durationMinutes: z.number().int().positive(),
    remainingMinutes: z.number().int().positive(),
    machineUnitId: z.string().optional(), operationHours: z.number().nonnegative().optional(),
  }), z.object({
    taskId: z.string(), kind: z.literal('DELIVERY'),
    durationMinutes: z.number().int().positive(), remainingMinutes: z.number().int().positive(),
    batchId: z.string(), quantityTons: z.number().positive(), routeId: z.literal('RT-01'),
    salePriceUahPerTon: z.number().positive(), truckUnitId: z.string(), operationHours: z.number().positive(),
  })])),
  seasonYear: z.number(), weather: z.enum(['CLEAR', 'RAIN']),
  unlockedUiTabs: z.array(z.string()), eventLog: z.array(z.string()), seed: z.number(),
});
const marketSchema = z.strictObject({
  dayIndex: z.number().int().nonnegative(),
  logDeviation: z.record(z.enum(MARKET_IDS), z.number()),
  pressure: z.record(z.enum(MARKET_IDS), z.number().min(-assumptions.marketPressureLimit).max(assumptions.marketPressureLimit)),
  prices: z.record(z.enum(MARKET_IDS), z.number().positive()),
  history: z.record(z.enum(MARKET_IDS), z.array(z.number().positive()).min(1).max(assumptions.marketHistoryDays)),
});
const stateSchemaV39Intermediate = stateSchemaV38.extend({ schemaVersion: z.literal(39), market: marketSchema, workers: z.array(workerSchema) });
const stateSchema = stateSchemaV39Intermediate.extend({
  field: stateSchemaV38.shape.field.extend({ waterMm: z.number().min(0).max(assumptions.soilWaterCapacityMm) }),
  weatherDay: z.object({ tMaxC: z.number(), tMinC: z.number(), rainMm: z.number().nonnegative(), et0Mm: z.number().nonnegative() }),
});
type StateV38 = z.infer<typeof stateSchemaV38>;
// Також читаємо проміжні сейви v37 з цієї гілки, де прапорець уже вилучено.
const stateSchemaV37 = stateSchemaV38.extend({
  schemaVersion: z.literal(37), workers: z.array(workerSchemaV37), seasonComplete: z.boolean().optional(),
});
const legacyActiveTaskSchema = z.null().or(z.union([z.object({
  taskId: z.string(), kind: z.enum(['SOIL_ANALYSIS', 'SOWING', 'HARVEST']),
  targetFieldId: z.literal('FIELD-01'), remainingMinutes: z.number().int().positive(),
  machineUnitId: z.string().optional(), operationHours: z.number().nonnegative().optional(),
}), z.object({
  taskId: z.string(), kind: z.literal('DELIVERY'), remainingMinutes: z.number().int().positive(),
  batchId: z.string(), quantityTons: z.number().positive(), routeId: z.literal('RT-01'),
  salePriceUahPerTon: z.number().positive(), truckUnitId: z.string(), operationHours: z.number().positive(),
})]));
const legacyStateSchema = stateSchemaV37.extend({
  schemaVersion: z.union([
    z.literal(27), z.literal(28), z.literal(29), z.literal(30), z.literal(31), z.literal(32), z.literal(33), z.literal(34), z.literal(35),
  ]),
  catalog: z.unknown().optional(),
  fuelStockLiters: stateSchemaV38.shape.fuelStockLiters.optional(),
  fuelMovements: stateSchemaV38.shape.fuelMovements.optional(),
  activeTask: legacyActiveTaskSchema,
  scheduledEvents: z.unknown().optional(),
  nextScheduledEventSequence: stateSchemaV38.shape.nextScheduledEventSequence.optional(),
  unlockedRegions: z.array(z.enum(['R-01', 'R-02'])).optional(),
  developmentStage: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  deliveredTonsTotal: z.number().nonnegative().optional(),
  field: stateSchemaV38.shape.field.extend({ growthRemainingMinutes: z.number().nonnegative().optional() }),
  workers: z.array(workerSchemaV37).optional(),
  payrollArrearsUah: stateSchemaV38.shape.payrollArrearsUah.optional(),
  machines: z.array(z.object({
    unitId: z.string(), modelId: z.enum(machineIds as [typeof machineIds[number], ...typeof machineIds]),
    conditionPct: z.number().min(0).max(100), engineHours: z.number().nonnegative(),
    hoursSinceTo250: z.number().nonnegative().optional(),
  })).optional(),
  poultryHouseOwned: z.boolean().optional(),
  animals: z.array(z.object({
    batchId: z.string(), animalId: z.enum(animalIds as [typeof animalIds[number], ...typeof animalIds]),
    heads: z.number().int().positive(), healthPct: z.number().min(0).max(100), ageDays: z.number().int().nonnegative(),
  })).optional(),
  feedStockKg: z.number().nonnegative().optional(),
  waterStockCubicMeters: z.number().nonnegative().optional(),
  eggBatches: z.array(z.object({
    batchId: z.string(), quantityThousands: z.number().nonnegative(),
    harvestedAtMinute: z.number(), expiresAtMinute: z.number(),
  })).optional(),
  processingPlantOwned: z.boolean().optional(),
  processedBatches: z.array(z.object({
    batchId: z.string(), skuCode: z.enum(['SKU-74', 'SKU-75']),
    quantityTons: z.number().nonnegative(), createdAtMinute: z.number().nonnegative(),
  })).optional(),
  processedTonsToday: z.number().nonnegative().optional(),
  processingDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});
const version36Schema = stateSchemaV37.omit({ catalog: true }).extend({ schemaVersion: z.literal(36) });

function migrateWorkerV37(worker: z.infer<typeof workerSchemaV37>): z.infer<typeof workerSchemaV38> {
  return { ...worker, hiredAtMinute: 0, workedHours: 0, fatiguePct: 0, training: null };
}

function migratedCatalog(seed: number): WorldState['catalog'] {
  return {
    generatorVersion: 'fieldgen-2',
    worldSeed: `sadyba-ua-v1:migration:${seed}`,
    startOblastId: 'UA-32',
    parcels: {},
  };
}

function migrateToV39(old: StateV38): WorldState {
  const weatherDay = weatherForDate(old.seed, old.catalog.startOblastId, old.calendarDate);
  const migrated: WorldState = {
    ...old,
    schemaVersion: 39,
    legacyPriceTransition: old.legacyPriceTransition === undefined
      ? { startGameMinute: old.gameMinute }
      : old.legacyPriceTransition,
    market: createMarketAt(Math.floor(old.gameMinute / 1440), old.calendarDate),
    workers: old.workers.map((worker) => workerSchema.parse(worker)),
    field: { ...old.field, waterMm: Number((old.field.moisturePct / 100 * assumptions.soilWaterCapacityMm).toFixed(2)) },
    weatherDay,
    weather: isRainBlocked(weatherDay) ? 'RAIN' : 'CLEAR',
  };
  if (!validateState(migrated)) throw new Error('SAVE_VALIDATION_FAILED');
  return migrated;
}

export interface SaveEnvelope {
  state: WorldState;
  checksumSha256: string;
}

export function readStoredSave(
  storage: Pick<Storage, 'getItem'>,
  key: string,
  legacyKeys: readonly string[],
): string | null {
  return storage.getItem(key) ?? legacyKeys
    .map((legacyKey) => storage.getItem(legacyKey)).find((value) => value !== null) ?? null;
}

async function sha256(text: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle === 'undefined') {
    throw new Error('CRYPTO_API_UNAVAILABLE');
  }
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function stateValidationError(value: unknown, allowDuplicateSpecialties = false): string | null {
  const parsed = stateSchema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return issue ? `${issue.path.join('.') || 'state'}:${issue.code}` : 'STATE_SCHEMA';
  }
  if (parsed.data.weatherDay.tMaxC < parsed.data.weatherDay.tMinC
    || (parsed.data.weather === 'RAIN') !== isRainBlocked(parsed.data.weatherDay)
    || Math.abs(parsed.data.field.moisturePct - 100 * parsed.data.field.waterMm / assumptions.soilWaterCapacityMm) > 0.1) return 'weatherOrField:INVARIANTS';
  if (parsed.data.market.dayIndex !== Math.floor(parsed.data.gameMinute / 1440)
    || MARKET_IDS.some((id) => {
      const { min, max } = corridor(id);
      return parsed.data.market.prices[id] < min || parsed.data.market.prices[id] > max
        || parsed.data.market.history[id].at(-1) !== parsed.data.market.prices[id];
    })) return 'market:INVARIANTS';
  const workers = parsed.data.workers;
  if (workers.some((worker) => worker.raise !== null && worker.notice !== null)) return 'workers:RAISE_AND_NOTICE';
  if (new Set(workers.map((worker) => worker.workerId)).size !== workers.length
    || (!allowDuplicateSpecialties && new Set(workers.map((worker) => worker.specialtyId)).size !== workers.length)
    || workers.some((worker) => worker.hiredAtMinute > parsed.data.gameMinute
      || (worker.training !== null && (worker.training.targetGrade !== worker.grade + 1
        || worker.training.untilMinute <= parsed.data.gameMinute || worker.training.untilMinute % 1440 !== 0)))) return 'workers:INVARIANTS';
  if (Object.values(parsed.data.balance).some((amount) => amount < 0)) return 'balance:NEGATIVE';
  if (new Set(parsed.data.processedCommandKeys).size !== parsed.data.processedCommandKeys.length) return 'processedCommandKeys:DUPLICATE';
  if (parsed.data.fuelStockLiters > assumptions.fuelStoreCapacityLiters
    || new Set(parsed.data.fuelMovements.map((movement) => movement.movementId)).size !== parsed.data.fuelMovements.length
    || parsed.data.fuelMovements.some((movement) =>
      movement.minute > parsed.data.gameMinute
      || movement.liters <= 0
      || !parsed.data.processedCommandKeys.includes(movement.movementId))) return 'fuelMovements:INVARIANTS';
  let expectedFuelStock = 0;
  let previousFuelMovementMinute = 0;
  for (const movement of parsed.data.fuelMovements) {
    if (movement.minute < previousFuelMovementMinute) return 'fuelMovements:OUT_OF_ORDER';
    previousFuelMovementMinute = movement.minute;
    expectedFuelStock += movement.direction === 'IN' ? movement.liters : -movement.liters;
    if (expectedFuelStock < -0.001) return 'fuelMovements:NEGATIVE_STOCK';
  }
  if (Math.abs(parsed.data.fuelStockLiters - expectedFuelStock) > 0.001) return 'fuelStockLiters:MOVEMENTS_MISMATCH';
  if (new Set(parsed.data.scheduledEvents.map((event) => event.eventId)).size !== parsed.data.scheduledEvents.length
    || new Set(parsed.data.scheduledEvents.map((event) => event.sequence)).size !== parsed.data.scheduledEvents.length
    || parsed.data.scheduledEvents.some((event) =>
      event.dueGameMinute <= parsed.data.gameMinute || event.sequence >= parsed.data.nextScheduledEventSequence)
    || parsed.data.scheduledEvents.some((event, index, queue) => index > 0
      && (queue[index - 1]!.dueGameMinute > event.dueGameMinute
        || (queue[index - 1]!.dueGameMinute === event.dueGameMinute
          && (queue[index - 1]!.priority > event.priority
            || (queue[index - 1]!.priority === event.priority
              && queue[index - 1]!.sequence > event.sequence)))))) return 'scheduledEvents:INVARIANTS';
  if (new Set(parsed.data.batches.map((batch) => batch.batchId)).size !== parsed.data.batches.length) return 'batches:DUPLICATE';
  if (parsed.data.batches.some((b) => b.reservedTons > b.quantityTons)) return 'batches:RESERVED_EXCEEDS_QUANTITY';
  if (new Set(parsed.data.animals.map((herd) => herd.batchId)).size !== parsed.data.animals.length) return 'animals:DUPLICATE';
  if (new Set(parsed.data.eggBatches.map((batch) => batch.batchId)).size !== parsed.data.eggBatches.length) return 'eggBatches:DUPLICATE';
  if (new Set(parsed.data.processedBatches.map((batch) => batch.batchId)).size !== parsed.data.processedBatches.length) return 'processedBatches:DUPLICATE';
  if (parsed.data.animals.length && !parsed.data.poultryHouseOwned) return 'animals:HOUSING_MISSING';
  if (parsed.data.animals.reduce((sum, herd) => sum + herd.heads, 0) > getInfrastructure('INF-11').capacityHeads) return 'animals:CAPACITY_EXCEEDED';
  if (parsed.data.feedStockKg > assumptions.feedStoreCapacityKg
    || parsed.data.waterStockCubicMeters > assumptions.waterStoreCapacityCubicMeters) return 'supplies:CAPACITY_EXCEEDED';
  if (parsed.data.eggBatches.some((batch) => batch.quantityThousands <= 0 || batch.expiresAtMinute <= batch.harvestedAtMinute)) return 'eggBatches:INVARIANTS';
  if (parsed.data.processedBatches.some((batch) => batch.quantityTons <= 0)) return 'processedBatches:INVALID_QUANTITY';
  if (parsed.data.processedTonsToday > getProcessingRecipe('PR-01').capacityTonsPerGameDay) return 'processedTonsToday:CAPACITY_EXCEEDED';
  if (parsed.data.processedTonsToday > 0 && parsed.data.processingDay === null) return 'processingDay:MISSING';
  if ((parsed.data.processedTonsToday > 0 || parsed.data.processedBatches.length > 0) && !parsed.data.processingPlantOwned) return 'processingPlant:MISSING';
  if (new Set(parsed.data.unlockedRegions).size !== parsed.data.unlockedRegions.length
    || !parsed.data.unlockedRegions.includes('R-01')
    || (parsed.data.developmentStage >= 2 && !parsed.data.unlockedRegions.includes('R-02'))) return 'unlockedRegions:INVARIANTS';
  const activeTask = parsed.data.activeTask;
  const dailyEvents = parsed.data.scheduledEvents.filter((event) => event.kind === 'DAILY_WORLD_UPDATE');
  const taskEvents = parsed.data.scheduledEvents.filter((event) => event.kind === 'TASK_COMPLETION');
  const nextMidnight = (Math.floor(parsed.data.gameMinute / (24 * 60)) + 1) * 24 * 60;
  if (dailyEvents.length !== 1 || dailyEvents[0]?.dueGameMinute !== nextMidnight
    || (activeTask === null && taskEvents.length !== 0)
    || (activeTask !== null && (taskEvents.length !== 1
      || taskEvents[0]?.taskId !== activeTask.taskId
      || taskEvents[0]?.dueGameMinute !== parsed.data.gameMinute + activeTask.remainingMinutes
      || activeTask.remainingMinutes > activeTask.durationMinutes))) return 'scheduledEvents:TASK_OR_DAILY_MISMATCH';
  if (activeTask?.kind === 'DELIVERY') {
    const cargo = parsed.data.batches.find((batch) => batch.batchId === activeTask.batchId);
    const route = getRoute(activeTask.routeId);
    const truckDefinition = getMachine('M-22');
    if (!cargo || Math.abs(cargo.reservedTons - activeTask.quantityTons) > 1e-9
      || truckDefinition.payloadTons === undefined || activeTask.quantityTons > truckDefinition.payloadTons
      || Math.abs(activeTask.operationHours - route.distanceKmOneWay * 2 / route.averageSpeedKph) > 1e-9
      || parsed.data.developmentStage < route.requiredDevelopmentStage
      || !parsed.data.machines.some((machine) =>
        machine.unitId === activeTask.truckUnitId && machine.modelId === 'M-22' && machine.conditionPct > 10)
      || !parsed.data.workers.some((worker) => worker.specialtyId === 'S-04')
      || !parsed.data.unlockedRegions.includes(route.destinationRegionId)) return 'activeTask:DELIVERY_INVARIANTS';
  }
  if (parsed.data.machines.some((machine) => !/^M-(0[1-9]|[12]\d|30)$/.test(machine.modelId))) return 'machines:INVALID_MODEL';
  if (parsed.data.workers.some((worker) => !/^S-(0[1-9]|[12]\d|3[0-2])$/.test(worker.specialtyId))) return 'workers:INVALID_SPECIALTY';
  const ledgerNet = parsed.data.ledger.reduce(
    (total, entry) => total + (entry.kind === 'INCOME' ? entry.amount : -entry.amount),
    0,
  );
  const startingBalances = [assumptions.startBalanceUah, 1_450_000];
  if (!startingBalances.some((balance) => Math.abs(parsed.data.balance.UAH - balance - ledgerNet) <= 0.01)) return 'balance:LEDGER_MISMATCH';
  if (parsed.data.ledger.some((entry) => !parsed.data.processedCommandKeys.includes(entry.key))) return 'ledger:COMMAND_KEY_MISSING';
  return null;
}

export function validateState(value: unknown): value is WorldState {
  return stateValidationError(value) === null;
}

export async function serializeSave(state: WorldState): Promise<string> {
  const error = stateValidationError(state);
  if (error) throw new Error(`SAVE_VALIDATION_FAILED:${error}`);
  const envelope: SaveEnvelope = { state, checksumSha256: '' };
  const payload = JSON.stringify(envelope);
  envelope.checksumSha256 = await sha256(payload);
  return JSON.stringify(envelope);
}

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function writeSaveAtomically(
  storage: SaveStorage,
  saveKey: string,
  backupKey: string,
  serialized: string,
  previousSave = storage.getItem(saveKey),
): { ok: true } | { ok: false; code: 'SAVE_QUOTA_EXCEEDED' } {
  try {
    if (previousSave !== null) storage.setItem(backupKey, previousSave);
    storage.setItem(saveKey, serialized);
    return { ok: true };
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'QuotaExceededError') return { ok: false, code: 'SAVE_QUOTA_EXCEEDED' };
    throw error;
  }
}

export async function deserializeSave(text: string): Promise<WorldState> {
  const parsedEnvelope = z.object({ state: z.unknown(), checksumSha256: z.string() }).safeParse(JSON.parse(text));
  if (!parsedEnvelope.success) throw new Error('SAVE_VALIDATION_FAILED');
  const envelope = parsedEnvelope.data;
  const copy = { ...envelope, checksumSha256: '' };
  const expected = await sha256(JSON.stringify(copy));
  if (expected !== envelope.checksumSha256) throw new Error('SAVE_CHECKSUM_FAILED');

  const current = stateSchema.safeParse(envelope.state);
  if (current.success) {
    if (!validateState(current.data)) throw new Error('SAVE_VALIDATION_FAILED');
    return current.data;
  }
  const intermediate = stateSchemaV39Intermediate.safeParse(envelope.state);
  if (intermediate.success && typeof envelope.state === 'object' && envelope.state !== null
    && !('weatherDay' in envelope.state)
    && typeof (envelope.state as { field?: unknown }).field === 'object'
    && (envelope.state as { field: object }).field !== null
    && !('waterMm' in (envelope.state as { field: object }).field)) {
    const old = intermediate.data;
    const weatherDay = weatherForDate(old.seed, old.catalog.startOblastId, old.calendarDate);
    const migrated: WorldState = {
      ...old, weatherDay, weather: isRainBlocked(weatherDay) ? 'RAIN' : 'CLEAR',
      field: { ...old.field, waterMm: Number((old.field.moisturePct / 100 * assumptions.soilWaterCapacityMm).toFixed(2)) },
    };
    if (!validateState(migrated)) throw new Error('SAVE_VALIDATION_FAILED');
    return migrated;
  }
  const version38 = stateSchemaV38.safeParse(envelope.state);
  if (version38.success) {
    return migrateToV39(version38.data);
  }
  const version37 = stateSchemaV37.safeParse(envelope.state);
  if (version37.success) {
    const rest: Omit<typeof version37.data, 'seasonComplete'> & { seasonComplete?: boolean } = { ...version37.data };
    delete rest.seasonComplete;
    const migrated: StateV38 = { ...rest, schemaVersion: 38, workers: rest.workers.map(migrateWorkerV37),
      legacyPriceTransition: { startGameMinute: rest.gameMinute } };
    return migrateToV39(migrated);
  }

  const version36 = version36Schema.safeParse(envelope.state);
  if (version36.success) {
    const rest: Omit<typeof version36.data, 'seasonComplete'> & { seasonComplete?: boolean } = { ...version36.data };
    delete rest.seasonComplete;
    const migrated: StateV38 = {
      ...rest,
      schemaVersion: 38,
      legacyPriceTransition: { startGameMinute: rest.gameMinute },
      workers: rest.workers.map(migrateWorkerV37),
      catalog: migratedCatalog(version36.data.seed),
    };
    return migrateToV39(migrated);
  }
  const legacy = legacyStateSchema.safeParse(envelope.state);
  if (!legacy.success) throw new Error('SAVE_VALIDATION_FAILED');
  const nextMidnight = (Math.floor(legacy.data.gameMinute / (24 * 60)) + 1) * 24 * 60;
  const dailyEvent: ScheduledDailyWorldUpdateEvent = {
    eventId: `EVENT-0-DAILY-${nextMidnight}`,
    dueGameMinute: nextMidnight,
    priority: 0,
    sequence: 0,
    kind: 'DAILY_WORLD_UPDATE',
  };
  let migratedEvents = enqueueEvent([], dailyEvent);
  if (legacy.data.activeTask) {
    const taskEvent: ScheduledTaskCompletionEvent = {
      eventId: `EVENT-1-${legacy.data.activeTask.taskId}`,
      dueGameMinute: legacy.data.gameMinute + legacy.data.activeTask.remainingMinutes,
      priority: 1,
      sequence: 1,
      kind: 'TASK_COMPLETION',
      taskId: legacy.data.activeTask.taskId,
    };
    migratedEvents = enqueueEvent(migratedEvents, taskEvent);
  }
  const legacyTask = legacy.data.activeTask;
  const legacyRest: Omit<typeof legacy.data, 'seasonComplete'> & { seasonComplete?: boolean } = { ...legacy.data };
  delete legacyRest.seasonComplete;
  const taskDurationMinutes = legacyTask === null ? null : legacyTask.kind === 'DELIVERY'
    ? Math.ceil(legacyTask.operationHours * 60)
    : legacyTask.kind === 'SOIL_ANALYSIS'
      ? assumptions.soilSamplingDurationGameMinutes
      : legacyTask.kind === 'SOWING'
        ? operationDurationMinutes('SOW', legacy.data.field.areaHa, 'CONTRACTOR')
        : legacyTask.operationHours === undefined
          ? operationDurationMinutes('HARVEST', legacy.data.field.areaHa, 'CONTRACTOR')
          : operationDurationMinutes('HARVEST', legacy.data.field.areaHa, 'OWN');
  const migrated: StateV38 = {
    ...legacyRest,
    schemaVersion: 38,
    legacyPriceTransition: { startGameMinute: legacy.data.gameMinute },
    catalog: migratedCatalog(legacy.data.seed),
    fuelStockLiters: legacy.data.fuelStockLiters ?? 0,
    fuelMovements: legacy.data.fuelMovements ?? [],
    unlockedRegions: legacy.data.unlockedRegions ?? ['R-01'],
    developmentStage: legacy.data.developmentStage ?? 1,
    deliveredTonsTotal: legacy.data.deliveredTonsTotal ?? 0,
    field: { ...legacy.data.field, growthRemainingMinutes: legacy.data.field.growthRemainingMinutes ?? 0 },
    activeTask: legacyTask && taskDurationMinutes !== null
      ? { ...legacyTask, durationMinutes: taskDurationMinutes }
      : null,
    machines: (legacy.data.machines ?? []).map((machine) => ({
      ...machine,
      hoursSinceTo250: 'hoursSinceTo250' in machine && typeof machine.hoursSinceTo250 === 'number'
        ? machine.hoursSinceTo250
        : machine.engineHours % 250,
    })),
    workers: (legacy.data.workers ?? []).map(migrateWorkerV37),
    poultryHouseOwned: legacy.data.poultryHouseOwned ?? false,
    animals: legacy.data.animals ?? [],
    feedStockKg: legacy.data.feedStockKg ?? 0,
    waterStockCubicMeters: legacy.data.waterStockCubicMeters ?? 0,
    eggBatches: legacy.data.eggBatches ?? [],
    processingPlantOwned: legacy.data.processingPlantOwned ?? false,
    processedBatches: legacy.data.processedBatches ?? [],
    processedTonsToday: legacy.data.processedTonsToday ?? 0,
    processingDay: legacy.data.processingDay ?? null,
    payrollArrearsUah: legacy.data.payrollArrearsUah ?? 0,
    scheduledEvents: migratedEvents,
    nextScheduledEventSequence: legacy.data.activeTask ? 2 : 1,
  };
  return migrateToV39(migrated);
}

function stateValidationErrorV40(value: unknown, allowDuplicateSpecialties = false): string | null {
  if (typeof value !== 'object' || value === null) return 'state:INVALID_OBJECT';
  const state = value as Record<string, unknown>;
  if (state.schemaVersion !== 40) return 'schemaVersion:INVALID';
  const extra = stateV40FieldsSchema.safeParse({
    fields: state.fields, activeTasks: state.activeTasks, inputs: state.inputs,
    cycleHistory: state.cycleHistory, adviser: state.adviser,
  });
  if (!extra.success) {
    const issue = extra.error.issues[0];
    return issue ? `${issue.path.join('.') || 'state'}:${issue.code}` : 'V40_SCHEMA';
  }
  if (!Array.isArray(state.batches)
    || state.batches.some((batch: unknown) => typeof batch !== 'object' || batch === null
      || !('cycleRef' in batch) || (batch.cycleRef !== null && typeof batch.cycleRef !== 'string'))) return 'batches:INVALID_CYCLE_REF';
  const home = extra.data.fields[0]!;
  const events = z.array(stateSchema.shape.scheduledEvents.element).safeParse(state.scheduledEvents);
  if (!events.success) {
    const issue = events.error.issues[0];
    return issue ? `scheduledEvents.${issue.path.join('.')}:${issue.code}` : 'scheduledEvents:SCHEMA';
  }
  const taskEvents = events.data.filter((event) => event.kind === 'TASK_COMPLETION');
  if (taskEvents.length !== extra.data.activeTasks.length
    || extra.data.activeTasks.some((task) => !taskEvents.some((event) =>
      event.taskId === task.taskId && event.dueGameMinute === Number(state.gameMinute) + task.remainingMinutes))
    || events.data.some((event) => event.dueGameMinute <= Number(state.gameMinute)
      || event.sequence >= Number(state.nextScheduledEventSequence))
    || new Set(events.data.map((event) => event.eventId)).size !== events.data.length
    || new Set(events.data.map((event) => event.sequence)).size !== events.data.length
    || events.data.some((event, index) => index > 0 && (
      events.data[index - 1]!.dueGameMinute > event.dueGameMinute
      || (events.data[index - 1]!.dueGameMinute === event.dueGameMinute
        && (events.data[index - 1]!.priority > event.priority
          || (events.data[index - 1]!.priority === event.priority && events.data[index - 1]!.sequence > event.sequence))))))
    return 'scheduledEvents:V40_INVARIANTS';
  if (extra.data.fields.some((field) =>
    Math.abs(field.moisturePct - 100 * field.waterMm / assumptions.soilWaterCapacityMm) > 0.1)) return 'fields:MOISTURE_MISMATCH';
  const projection = {
    ...state, schemaVersion: 39, field: { ...home, leased: home.tenure !== 'NONE' },
    activeTask: null, scheduledEvents: events.data.filter((event) => event.kind !== 'TASK_COMPLETION'),
  };
  const projectionError = stateValidationError(projection, allowDuplicateSpecialties);
  if (projectionError) return projectionError;
  const delivery = extra.data.activeTasks.find((task) => task.kind === 'DELIVERY');
  if (delivery) {
    const deliveryError = stateValidationError({
      ...projection, activeTask: delivery,
      scheduledEvents: events.data.filter((event) => event.kind === 'DAILY_WORLD_UPDATE' || event.taskId === delivery.taskId),
    }, allowDuplicateSpecialties);
    if (deliveryError) return deliveryError;
  }
  return null;
}

export function validateStateV40(value: unknown): value is WorldStateV40 {
  return stateValidationErrorV40(value) === null;
}

export async function serializeSaveV40(state: WorldStateV40): Promise<string> {
  const error = stateValidationErrorV40(state);
  if (error) throw new Error(`SAVE_VALIDATION_FAILED:${error}`);
  const envelope = { state, checksumSha256: '' };
  return JSON.stringify({ ...envelope, checksumSha256: await sha256(JSON.stringify(envelope)) });
}

function withoutLegacyClockFields(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  if ('isPaused' in value && typeof value.isPaused !== 'boolean') throw new Error('SAVE_VALIDATION_FAILED');
  if ('timeScale' in value && ![1, 2, 5, 10, 24].some((scale) => scale === value.timeScale)) {
    throw new Error('SAVE_VALIDATION_FAILED');
  }
  const { isPaused, timeScale, ...state } = value as { isPaused?: unknown; timeScale?: unknown };
  void [isPaused, timeScale];
  return state;
}

export async function deserializeSaveV40(text: string): Promise<WorldStateV40> {
  const input: unknown = JSON.parse(text);
  if (typeof input === 'object' && input !== null && 'schemaVersion' in input
    && input.schemaVersion === 39 && !('state' in input) && !('checksumSha256' in input)) {
    const legacy = stateSchema.safeParse(input);
    if (!legacy.success || !validateState(legacy.data)) throw new Error('SAVE_VALIDATION_FAILED');
    const migrated = migrateToV40(legacy.data);
    if (!validateStateV40(migrated)) throw new Error('SAVE_VALIDATION_FAILED');
    return migrated;
  }
  const parsed = z.object({ state: z.unknown(), checksumSha256: z.string() }).safeParse(input);
  if (!parsed.success) throw new Error('SAVE_VALIDATION_FAILED');
  const expected = await sha256(JSON.stringify({ ...parsed.data, checksumSha256: '' }));
  if (expected !== parsed.data.checksumSha256) throw new Error('SAVE_CHECKSUM_FAILED');
  if (typeof parsed.data.state === 'object' && parsed.data.state !== null
    && 'schemaVersion' in parsed.data.state && parsed.data.state.schemaVersion === 40) {
    const state = withoutLegacyClockFields(parsed.data.state);
    if (!validateStateV40(state)) throw new Error('SAVE_VALIDATION_FAILED');
    return state;
  }
  const migrated = migrateToV40(await deserializeSave(text));
  if (!validateStateV40(migrated)) throw new Error('SAVE_VALIDATION_FAILED');
  return migrated;
}

const commandHeader = {
  commandKey: z.string().min(1),
  issuedAtGameMinute: z.number().nonnegative(),
};
const fieldPayload = { fieldId: z.string().min(1) };
const executorSchema = z.enum(['CONTRACTOR', 'OWN']);
const cropIdSchema = z.enum(['C-03', 'C-08']);
const riskCommandSchema = z.discriminatedUnion('commandType', [
  z.strictObject({ ...commandHeader, commandType: z.literal('ADVANCE_TIME'), payload: z.strictObject({ minutes: z.number().positive() }) }),
  ...(['RENT_FIELD', 'ANALYZE_SOIL', 'SKIP_SOIL_ANALYSIS'] as const).map((commandType) =>
    z.strictObject({ ...commandHeader, commandType: z.literal(commandType), payload: z.strictObject(fieldPayload) })),
  ...(['RENT_PARCEL', 'BUY_PARCEL'] as const).map((commandType) =>
    z.strictObject({ ...commandHeader, commandType: z.literal(commandType), payload: z.strictObject({ parcelId: z.string().min(1) }) })),
  z.strictObject({ ...commandHeader, commandType: z.literal('SELECT_CROP'), payload: z.strictObject({ ...fieldPayload, cropId: cropIdSchema }) }),
  z.strictObject({ ...commandHeader, commandType: z.literal('BUY_INPUT'), payload: z.strictObject({ inputId: z.enum(['SKU-02', 'SKU-05', 'FERT-AN', 'FERT-TSP', 'FERT-MOP', 'HERB-01', 'INSECT-01']), quantity: z.number().positive() }) }),
  ...(['TILL_FIELD', 'DISC_FIELD'] as const).map((commandType) =>
    z.strictObject({ ...commandHeader, commandType: z.literal(commandType), payload: z.strictObject({ ...fieldPayload, executor: executorSchema, tractorUnitId: z.string().min(1).optional(), implementUnitId: z.string().min(1).optional() }) })),
  z.strictObject({ ...commandHeader, commandType: z.literal('SPRAY_FIELD'), payload: z.strictObject({ ...fieldPayload, executor: executorSchema, inputId: z.literal('INSECT-01').optional(), tractorUnitId: z.string().min(1).optional(), implementUnitId: z.string().min(1).optional() }) }),
  z.strictObject({ ...commandHeader, commandType: z.literal('HARVEST_FIELD'), payload: z.strictObject({ ...fieldPayload, executor: executorSchema, inputId: z.literal('INSECT-01').optional() }) }),
  ...(['FERTILIZE_FIELD', 'SOW_CROP'] as const).map((commandType) =>
    z.strictObject({ ...commandHeader, commandType: z.literal(commandType), payload: z.strictObject({ ...fieldPayload, executor: executorSchema, cropId: cropIdSchema, riskTreatment: z.literal('FOLIAR').optional(), tractorUnitId: z.string().min(1).optional(), implementUnitId: z.string().min(1).optional() }) })),
  z.strictObject({ ...commandHeader, commandType: z.literal('SELL_BATCH'), payload: z.strictObject({ batchId: z.string().min(1), quantityTons: z.number().positive() }) }),
  z.strictObject({ ...commandHeader, commandType: z.literal('ADVISER_SET'), payload: z.strictObject({ enabled: z.boolean(), resetSeen: z.boolean().optional() }) }),
  z.strictObject({ ...commandHeader, commandType: z.literal('ADVISER_TIP_SEEN'), payload: z.strictObject({ tipId: z.string().min(1) }) }),
]);
const machineFaultSchema = z.strictObject({
  sinceMinute: z.number().nonnegative(), repairDays: z.number().int().positive(),
  repairCostUah: z.number().nonnegative(), taskId: z.string().min(1).nullable(),
  repairStartedAtMinute: z.number().nonnegative().optional(),
});
const riskEventSchema = z.strictObject({
  eventId: z.string().min(1), kind: z.enum(['HAIL', 'PEST', 'MACHINE_FAULT', 'WORKER_ILL', 'MARKET_NEWS']),
  createdAtMinute: z.number().nonnegative(), deadlineMinute: z.number().nonnegative().nullable(),
  targetId: z.string().min(1).nullable(), severityPct: z.number().min(-100).max(100),
  options: z.array(z.strictObject({
    id: z.string().min(1), label: z.string().min(1), costUah: z.number().nonnegative(),
    commands: z.array(riskCommandSchema).optional(),
  })).min(2).max(3),
  defaultOptionId: z.string().min(1), resolvedOptionId: z.string().min(1).nullable(),
  resolvedAtMinute: z.number().nonnegative().nullable(),
}).superRefine((event, ctx) => {
  const ids = event.options.map((option) => option.id);
  if (new Set(ids).size !== ids.length || !ids.includes(event.defaultOptionId)
    || (event.resolvedOptionId !== null && !ids.includes(event.resolvedOptionId))
    || (event.resolvedOptionId === null) !== (event.resolvedAtMinute === null)
    || (event.deadlineMinute !== null && event.deadlineMinute < event.createdAtMinute)
    || (event.resolvedAtMinute !== null && event.resolvedAtMinute < event.createdAtMinute)) {
    ctx.addIssue({ code: 'custom', message: 'Invalid risk decision' });
  }
});
const lonLatSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const logisticsRefSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('SITE'), siteId: z.string().min(1) }),
  z.strictObject({ kind: z.literal('FIELD'), fieldId: z.string().min(1) }),
]);
const machineLocationSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('DEALER'), siteId: z.string().min(1), sinceMinute: z.number().nonnegative() }),
  z.strictObject({ kind: z.literal('HANGAR'), siteId: z.string().min(1), sinceMinute: z.number().nonnegative() }),
  z.strictObject({ kind: z.literal('FIELD_EDGE'), fieldId: z.string().min(1), sinceMinute: z.number().nonnegative() }),
  z.strictObject({ kind: z.literal('STATION'), siteId: z.string().min(1), sinceMinute: z.number().nonnegative() }),
  z.strictObject({ kind: z.literal('ROAD'), journeyId: z.string().min(1) }),
]);
/** DEC-118: техніка в просторі, власні об'єкти, поїздки. Необов'язкове поле v41 (додається міграцією). */
const logisticsSchema = z.strictObject({
  version: z.literal(1),
  sites: z.array(z.strictObject({
    siteId: z.string().min(1), kind: z.enum(['HANGAR', 'WAREHOUSE']), name: z.string().min(1), lonLat: lonLatSchema,
    capacity: z.number().positive(), areaM2: z.number().positive(), origin: z.enum(['BOUGHT', 'BUILT']),
    sinceMinute: z.number().nonnegative(), readyAtMinute: z.number().nonnegative(), fieldId: z.string().min(1).nullable(),
    buildingTypeId: z.string().min(1).nullable(), completionAnnounced: z.boolean(),
  })),
  machines: z.record(z.string(), z.strictObject({
    location: machineLocationSchema, fuelLiters: z.number().nonnegative(), hitchedToUnitId: z.string().min(1).nullable(),
  })),
  journeys: z.array(z.strictObject({
    journeyId: z.string().min(1), unitId: z.string().min(1), driverWorkerId: z.string().min(1),
    legs: z.array(z.strictObject({
      from: logisticsRefSchema, to: logisticsRefSchema, departMinute: z.number().nonnegative(), arriveMinute: z.number().nonnegative(),
      distanceKm: z.number().nonnegative(), fuelLiters: z.number().nonnegative(),
      refuel: z.union([z.number().positive(), z.literal('FULL')]).nullable(), started: z.boolean(), done: z.boolean(),
    })).min(1),
  })),
  pendingReturns: z.array(z.strictObject({ taskId: z.string().min(1), unitId: z.string().min(1), driverWorkerId: z.string().min(1), to: logisticsRefSchema })),
  fieldPoints: z.record(z.string(), lonLatSchema),
  lastDailyStepDay: z.number().int().nonnegative(),
  sequence: z.number().int().nonnegative(),
  tankLog: z.array(z.strictObject({
    minute: z.number().nonnegative(), unitId: z.string().min(1), liters: z.number(),
    reason: z.enum(['MIGRATION', 'DEALER', 'STATION', 'ROAD', 'WORK']),
  })).max(200),
});
const stateV41Schema = z.strictObject({
  ...stateSchema.omit({ schemaVersion: true, field: true, activeTask: true, batches: true, machines: true, workers: true }).shape,
  ...stateV40FieldsSchema.shape,
  schemaVersion: z.literal(41),
  legacyPriceTransition: z.strictObject({ startGameMinute: z.number().nonnegative() }).nullable().optional(),
  balance: stateSchema.shape.balance.strict(),
  ledger: z.array(stateSchema.shape.ledger.element.strict()),
  fuelMovements: z.array(stateSchema.shape.fuelMovements.element.strict()),
  animals: z.array(stateSchema.shape.animals.element.strict()),
  eggBatches: z.array(stateSchema.shape.eggBatches.element.strict()),
  processedBatches: z.array(stateSchema.shape.processedBatches.element.strict()),
  scheduledEvents: z.array(z.discriminatedUnion('kind', [
    stateSchema.shape.scheduledEvents.element.options[0].strict(),
    stateSchema.shape.scheduledEvents.element.options[1].strict(),
  ])),
  weatherDay: stateSchema.shape.weatherDay.strict(),
  fields: z.array(z.strictObject({
    ...fieldV40Schema.shape,
    riskLossPct: z.number().min(0).max(90),
    pestScoutedAtMinute: z.number().nonnegative().nullable(),
  })).min(1),
  batches: z.array(stateSchema.shape.batches.element.extend({ cycleRef: z.string().nullable() }).strict()),
  machines: z.array(stateSchema.shape.machines.element.extend({ fault: machineFaultSchema.nullable() }).strict()),
  workers: z.array(workerSchemaV38.extend({
    training: workerSchemaV38.shape.training.unwrap().strict().nullable(),
    moodPct: z.number().min(0).max(100),
    overloadDays: z.number().int().nonnegative(), underpaidDays: z.number().int().nonnegative(),
    raise: z.strictObject({ requestedSalaryUah: z.number().positive(), sinceMinute: z.number().int().nonnegative() }).nullable(),
    notice: z.strictObject({ untilMinute: z.number().int().positive(), reason: z.enum(['OVERLOAD', 'PAY']) }).nullable(),
    nextRaiseMinute: z.number().int().nonnegative(), sickUntilMinute: z.number().nonnegative().nullable(),
    sickStartedAtMinute: z.number().nonnegative().nullable().optional(),
    sickSalaryDeductionUah: z.number().nonnegative().optional(),
    sickPayPendingUah: z.number().nonnegative().optional(),
  }).strict()),
  riskEvents: z.array(riskEventSchema),
  priceAlerts: z.array(z.strictObject({
    marketId: z.enum(MARKET_IDS), targetUahPerTon: z.number().positive(),
    direction: z.enum(['ABOVE', 'BELOW']), createdAtMinute: z.number().nonnegative(),
  })).max(10),
  marketShocks: z.array(z.strictObject({
    marketId: z.enum(MARKET_IDS), pct: z.number(), untilMinute: z.number().nonnegative(),
  })),
  weeklySummary: z.strictObject({ lastWeekIndex: z.number().int().nonnegative() }),
  pendingReturnReport: z.strictObject({ fromMinute: z.number().nonnegative(), toMinute: z.number().nonnegative() })
    .refine((report) => report.fromMinute <= report.toMinute).nullable(),
  logistics: logisticsSchema.optional(),
});

function validationErrorV41(value: unknown): string | null {
  const parsed = stateV41Schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return issue ? `${issue.path.join('.') || 'state'}:${issue.code}` : 'SCHEMA';
  }
  const state: WorldStateV41 = parsed.data;
  if (state.machines.some((machine) => machine.fault && (machine.fault.sinceMinute > state.gameMinute
    || (machine.fault.repairStartedAtMinute !== undefined && (machine.fault.taskId === null
      || machine.fault.repairStartedAtMinute < machine.fault.sinceMinute || machine.fault.repairStartedAtMinute > state.gameMinute)))))
    return 'machines:INVALID_FAULT_TIME';
  if (new Set(state.riskEvents.map((event) => event.eventId)).size !== state.riskEvents.length
    || state.riskEvents.filter((event) => event.resolvedOptionId !== null).length > 60
    || state.riskEvents.some((event) => event.createdAtMinute > state.gameMinute
      || (event.resolvedAtMinute !== null && event.resolvedAtMinute > state.gameMinute))) return 'riskEvents:INVARIANTS';
  if (new Set(state.priceAlerts.map((alert) => alert.marketId)).size !== state.priceAlerts.length
    || state.priceAlerts.some((alert) => alert.createdAtMinute > state.gameMinute)) return 'priceAlerts:INVARIANTS';
  if (state.weeklySummary.lastWeekIndex > Math.floor(state.gameMinute / (7 * 1440))) return 'weeklySummary.lastWeekIndex:IN_FUTURE';
  if (state.pendingReturnReport !== null && state.pendingReturnReport.toMinute > state.gameMinute)
    return 'pendingReturnReport.toMinute:IN_FUTURE';
  return stateValidationErrorV40(projectV41ToV40(state), true);
}

export function validateStateV41(value: unknown): value is WorldStateV41 {
  return validationErrorV41(value) === null;
}

export async function serializeSaveV41(state: WorldStateV41): Promise<string> {
  const error = validationErrorV41(state);
  if (error) throw new Error(`SAVE_VALIDATION_FAILED:${error}`);
  const envelope = { state, checksumSha256: '' };
  return JSON.stringify({ ...envelope, checksumSha256: await sha256(JSON.stringify(envelope)) });
}

export async function deserializeSaveV41(text: string): Promise<WorldStateV41> {
  const input: unknown = JSON.parse(text);
  const envelope = z.strictObject({ state: z.unknown(), checksumSha256: z.string() }).safeParse(input);
  if (envelope.success && typeof envelope.data.state === 'object' && envelope.data.state !== null
    && 'schemaVersion' in envelope.data.state && envelope.data.state.schemaVersion === 41) {
    const expected = await sha256(JSON.stringify({ ...envelope.data, checksumSha256: '' }));
    if (expected !== envelope.data.checksumSha256) throw new Error('SAVE_CHECKSUM_FAILED');
    const state = withoutLegacyClockFields(envelope.data.state);
    if (!validateStateV41(state)) throw new Error('SAVE_VALIDATION_FAILED');
    return state;
  }
  const migrated = migrateToV41(await deserializeSaveV40(text));
  if (!validateStateV41(migrated)) throw new Error('SAVE_VALIDATION_FAILED');
  return migrated;
}
