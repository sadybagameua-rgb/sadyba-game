import { z } from 'zod';
import { assumptions } from './config';
import { serializeSaveV41 } from './save';
import { loadStateFromText } from './loadState';
import type { WorldStateV41 } from './types';

const fileSchema = z.strictObject({
  format: z.literal('sadyba-save'), formatVersion: z.literal(1), schemaVersion: z.number().int().min(27).max(41),
  exportedAtMs: z.number().finite().nonnegative(), envelope: z.string().min(1),
});
export type SaveFileCode = 'SAVE_FILE_INVALID' | 'SAVE_FILE_TOO_NEW' | 'SAVE_FILE_CORRUPT' | 'SAVE_FILE_TOO_LARGE';
export type SaveFileResult = { ok: true; state: WorldStateV41; meta: { gameMinute: number; balanceUah: number; fieldCount: number } }
  | { ok: false; code: SaveFileCode };

export async function exportSaveFile(state: WorldStateV41): Promise<{ fileName: string; text: string }> {
  const exportedAtMs = Date.now();
  const envelope = await serializeSaveV41(state);
  return { fileName: `sadyba-save-${Math.floor(exportedAtMs / 1000)}.json`,
    text: JSON.stringify({ format: 'sadyba-save', formatVersion: 1, schemaVersion: 41, exportedAtMs, envelope }) };
}

export async function parseSaveFile(text: string): Promise<SaveFileResult> {
  if (new TextEncoder().encode(text).byteLength > assumptions.maxSaveFileBytes) return { ok: false, code: 'SAVE_FILE_TOO_LARGE' };
  let input: unknown;
  try { input = JSON.parse(text); }
  catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error;
    return { ok: false, code: 'SAVE_FILE_INVALID' };
  }
  const version = z.object({ format: z.literal('sadyba-save'), schemaVersion: z.number(), formatVersion: z.number() }).safeParse(input);
  if (version.success && (version.data.schemaVersion > 41 || version.data.formatVersion > 1)) return { ok: false, code: 'SAVE_FILE_TOO_NEW' };
  const file = fileSchema.safeParse(input);
  if (!file.success) return { ok: false, code: 'SAVE_FILE_INVALID' };
  try {
    const envelope: unknown = JSON.parse(file.data.envelope);
    const declared = z.object({ state: z.object({ schemaVersion: z.number() }) }).safeParse(envelope);
    if (!declared.success || declared.data.state.schemaVersion !== file.data.schemaVersion) return { ok: false, code: 'SAVE_FILE_INVALID' };
    const state = await loadStateFromText(file.data.envelope);
    return { ok: true, state, meta: { gameMinute: state.gameMinute, balanceUah: state.balance.UAH,
      fieldCount: state.fields.filter((field) => field.tenure !== 'NONE').length } };
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'SAVE_CHECKSUM_FAILED') return { ok: false, code: 'SAVE_FILE_CORRUPT' };
    if (error instanceof SyntaxError || error instanceof Error && error.message === 'SAVE_VALIDATION_FAILED') return { ok: false, code: 'SAVE_FILE_INVALID' };
    throw error;
  }
}
