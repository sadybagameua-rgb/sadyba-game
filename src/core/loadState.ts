import { deserializeSaveV41 } from './save';
import type { WorldStateV41 } from './types';

// Browser and file loading share the complete checksum/schema/migration pipeline.
export const loadStateFromText = deserializeSaveV41;

function invalidSave(error: unknown): boolean {
  return error instanceof SyntaxError || error instanceof Error
    && ['SAVE_CHECKSUM_FAILED', 'SAVE_VALIDATION_FAILED'].includes(error.message);
}

export async function loadSavedGame(primary: string | null, backup: string | null): Promise<
  { ok: true; state: WorldStateV41; source: 'primary' | 'backup' } |
  { ok: false; code: 'SAVE_MISSING' | 'SAVE_PRIMARY_CORRUPT' | 'SAVE_BOTH_CORRUPT' }
> {
  if (primary === null && backup === null) return { ok: false, code: 'SAVE_MISSING' };
  if (primary !== null) {
    try { return { ok: true, state: await loadStateFromText(primary), source: 'primary' }; }
    catch (error: unknown) { if (!invalidSave(error)) throw error; }
  }
  if (backup === null) return { ok: false, code: 'SAVE_PRIMARY_CORRUPT' };
  try { return { ok: true, state: await loadStateFromText(backup), source: 'backup' }; }
  catch (error: unknown) {
    if (!invalidSave(error)) throw error;
    return { ok: false, code: 'SAVE_BOTH_CORRUPT' };
  }
}
