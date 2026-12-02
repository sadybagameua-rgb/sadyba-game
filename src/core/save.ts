import { z } from 'zod';
import { assumptions } from './config';
import type { WorldState } from './types';

const stateSchema = z.object({
  schemaVersion: z.literal(27),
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
    batchId: z.string(), skuCode: z.string(), quantityTons: z.number().nonnegative(),
    reservedTons: z.number().nonnegative(), moisturePct: z.number(), qualityPct: z.number(),
    harvestedAtMinute: z.number(), expiresAtMinute: z.number(), storageId: z.literal('ST-LOCAL'),
  })),
  activeTask: z.null().or(z.object({
    taskId: z.string(), kind: z.enum(['SOIL_ANALYSIS', 'SOWING', 'HARVEST']),
    targetFieldId: z.literal('FIELD-01'), remainingMinutes: z.number().nonnegative(),
  })),
  seasonYear: z.number(), weather: z.enum(['CLEAR', 'RAIN']),
  unlockedUiTabs: z.array(z.string()), eventLog: z.array(z.string()), seed: z.number(),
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
  const envelope = JSON.parse(text) as SaveEnvelope;
  if (!validateState(envelope.state)) throw new Error('SAVE_VALIDATION_FAILED');
  const copy = { ...envelope, checksumSha256: '' };
  const expected = await sha256(JSON.stringify(copy));
  if (expected !== envelope.checksumSha256) throw new Error('SAVE_CHECKSUM_FAILED');
  return envelope.state;
}
