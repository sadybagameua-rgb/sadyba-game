import { z } from 'zod';
import { assumptions } from './config';
import { animalIds, getInfrastructure, getProcessingRecipe, machineIds, specialtyIds } from '../data/catalog';
import type { WorldState } from './types';

const stateSchema = z.object({
  schemaVersion: z.literal(30),
  regionId: z.literal('R-01'),
  gameMinute: z.number().nonnegative(),
  calendarDate: z.string(),
  isPaused: z.boolean(),
  lastRealTimestamp: z.number(),
  balance: z.object({ UAH: z.number(), EUR: z.number(), USD: z.number() }),
  ledger: z.array(z.object({
    key: z.string(), minute: z.number(), kind: z.enum(['INCOME', 'EXPENSE']),
    currency: z.enum(['UAH', 'EUR', 'USD']), amount: z.number().nonnegative(), description: z.string(),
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
  workers: z.array(z.object({
    workerId: z.string(), specialtyId: z.enum(specialtyIds as [typeof specialtyIds[number], ...typeof specialtyIds]),
    grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    monthlySalaryUah: z.number().nonnegative(),
  })),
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
  seasonComplete: z.boolean(),
  activeTask: z.null().or(z.object({
    taskId: z.string(), kind: z.enum(['SOIL_ANALYSIS', 'SOWING', 'HARVEST']),
    targetFieldId: z.literal('FIELD-01'), remainingMinutes: z.number().nonnegative(),
    machineUnitId: z.string().optional(), operationHours: z.number().nonnegative().optional(),
  })),
  seasonYear: z.number(), weather: z.enum(['CLEAR', 'RAIN']),
  unlockedUiTabs: z.array(z.string()), eventLog: z.array(z.string()), seed: z.number(),
});
const legacyStateSchema = stateSchema.extend({
  schemaVersion: z.union([z.literal(27), z.literal(28), z.literal(29)]),
  field: stateSchema.shape.field.extend({ growthRemainingMinutes: z.number().nonnegative().optional() }),
  workers: stateSchema.shape.workers.optional(),
  payrollArrearsUah: stateSchema.shape.payrollArrearsUah.optional(),
  seasonComplete: stateSchema.shape.seasonComplete.optional(),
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

export interface SaveEnvelope {
  state: WorldState;
  checksumSha256: string;
}

async function sha256(text: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle === 'undefined') {
    throw new Error('CRYPTO_API_UNAVAILABLE');
  }
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function validateState(value: unknown): value is WorldState {
  const parsed = stateSchema.safeParse(value);
  if (!parsed.success) return false;
  if (Object.values(parsed.data.balance).some((amount) => amount < 0)) return false;
  if (new Set(parsed.data.processedCommandKeys).size !== parsed.data.processedCommandKeys.length) return false;
  if (new Set(parsed.data.batches.map((batch) => batch.batchId)).size !== parsed.data.batches.length) return false;
  if (parsed.data.batches.some((b) => b.reservedTons > b.quantityTons)) return false;
  if (new Set(parsed.data.animals.map((herd) => herd.batchId)).size !== parsed.data.animals.length) return false;
  if (new Set(parsed.data.eggBatches.map((batch) => batch.batchId)).size !== parsed.data.eggBatches.length) return false;
  if (new Set(parsed.data.processedBatches.map((batch) => batch.batchId)).size !== parsed.data.processedBatches.length) return false;
  if (parsed.data.animals.length && !parsed.data.poultryHouseOwned) return false;
  if (parsed.data.animals.reduce((sum, herd) => sum + herd.heads, 0) > getInfrastructure('INF-11').capacityHeads) return false;
  if (parsed.data.feedStockKg > assumptions.feedStoreCapacityKg
    || parsed.data.waterStockCubicMeters > assumptions.waterStoreCapacityCubicMeters) return false;
  if (parsed.data.eggBatches.some((batch) => batch.quantityThousands <= 0 || batch.expiresAtMinute <= batch.harvestedAtMinute)) return false;
  if (parsed.data.processedBatches.some((batch) => batch.quantityTons <= 0)) return false;
  if (parsed.data.processedTonsToday > getProcessingRecipe('PR-01').capacityTonsPerGameDay) return false;
  if (parsed.data.processedTonsToday > 0 && parsed.data.processingDay === null) return false;
  if ((parsed.data.processedTonsToday > 0 || parsed.data.processedBatches.length > 0) && !parsed.data.processingPlantOwned) return false;
  if (parsed.data.machines.some((machine) => !/^M-(0[1-9]|[12]\d|30)$/.test(machine.modelId))) return false;
  if (parsed.data.workers.some((worker) => !/^S-(0[1-9]|[12]\d|3[0-2])$/.test(worker.specialtyId))) return false;
  const expectedBalance = assumptions.startBalanceUah + parsed.data.ledger.reduce(
    (total, entry) => total + (entry.kind === 'INCOME' ? entry.amount : -entry.amount),
    0,
  );
  if (Math.abs(parsed.data.balance.UAH - expectedBalance) > 0.01) return false;
  if (parsed.data.ledger.some((entry) => !parsed.data.processedCommandKeys.includes(entry.key))) return false;
  return true;
}

export async function serializeSave(state: WorldState): Promise<string> {
  if (!validateState(state)) throw new Error('SAVE_VALIDATION_FAILED');
  const envelope: SaveEnvelope = { state, checksumSha256: '' };
  const payload = JSON.stringify(envelope);
  envelope.checksumSha256 = await sha256(payload);
  return JSON.stringify(envelope);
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
  const legacy = legacyStateSchema.safeParse(envelope.state);
  if (!legacy.success) throw new Error('SAVE_VALIDATION_FAILED');
  const migrated: WorldState = {
    ...legacy.data,
    schemaVersion: 30,
    field: { ...legacy.data.field, growthRemainingMinutes: legacy.data.field.growthRemainingMinutes ?? 0 },
    machines: (legacy.data.machines ?? []).map((machine) => ({
      ...machine,
      hoursSinceTo250: 'hoursSinceTo250' in machine && typeof machine.hoursSinceTo250 === 'number'
        ? machine.hoursSinceTo250
        : machine.engineHours % 250,
    })),
    workers: legacy.data.workers ?? [],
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
    seasonComplete: legacy.data.seasonComplete ?? false,
  };
  if (!validateState(migrated)) throw new Error('SAVE_VALIDATION_FAILED');
  return migrated;
}
