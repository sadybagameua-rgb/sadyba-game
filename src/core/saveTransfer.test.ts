import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from './initialStateV40';
import { migrateToV41, projectV41ToV40 } from './saveV41Migration';
import { projectV40ToV39 } from './saveV40Migration';
import { serializeSaveV40, serializeSave, writeSaveAtomically } from './save';
import { exportSaveFile, parseSaveFile } from './saveTransfer';
import { loadSavedGame, loadStateFromText } from './loadState';
import { assumptions } from './config';
import { growingFixture } from '../testUtils/stageOFixtures';

describe('файл збереження й копія', () => {
  it('круговий прохід зберігає весь стан і не змінює поточну гру', async () => {
    const state = growingFixture();
    state.pendingReturnReport = { fromMinute: state.gameMinute - 1440, toMinute: state.gameMinute };
    const before = structuredClone(state);
    const file = await exportSaveFile(state);
    expect(file.fileName).toMatch(/^sadyba-save-\d+\.json$/);
    const result = await parseSaveFile(file.text);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.code);
    expect(result.state).toEqual(state);
    expect(state).toEqual(before);
  });

  it.each([39, 40])('файл v%i використовує той самий шлях, що браузер', async (version) => {
    const state = createInitialStateV40();
    const envelope = version === 40 ? await serializeSaveV40(state) : await serializeSave(projectV40ToV39(state));
    const file = JSON.stringify({ format: 'sadyba-save', formatVersion: 1, schemaVersion: version, exportedAtMs: 0, envelope });
    const result = await parseSaveFile(file);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.code);
    expect(result.state).toEqual(await loadStateFromText(envelope));
    expect(result.state.schemaVersion).toBe(41);
    expect(projectV41ToV40(result.state).balance).toEqual(state.balance);
  });

  it('розрізняє не JSON, чужий, новіший, завеликий і пошкоджений файл', async () => {
    for (const text of ['', 'not json', '{}']) expect(await parseSaveFile(text)).toEqual({ ok: false, code: 'SAVE_FILE_INVALID' });
    const file = JSON.parse((await exportSaveFile(migrateToV41(createInitialStateV40()))).text) as {
      format: string; formatVersion: number; schemaVersion: number; exportedAtMs: number; envelope: string;
    };
    expect(await parseSaveFile(JSON.stringify({ ...file, schemaVersion: 99 }))).toEqual({ ok: false, code: 'SAVE_FILE_TOO_NEW' });
    expect(await parseSaveFile('x'.repeat(assumptions.maxSaveFileBytes + 1))).toEqual({ ok: false, code: 'SAVE_FILE_TOO_LARGE' });
    const envelope = JSON.parse(file.envelope) as { checksumSha256: string };
    envelope.checksumSha256 = 'changed';
    expect(await parseSaveFile(JSON.stringify({ ...file, envelope: JSON.stringify(envelope) }))).toEqual({ ok: false, code: 'SAVE_FILE_CORRUPT' });
  });

  it('пошкоджений основний бере копію, а два пошкоджені повертають явну помилку', async () => {
    const valid = await serializeSaveV40(createInitialStateV40());
    const loaded = await loadSavedGame('broken', valid);
    expect(loaded).toMatchObject({ ok: true, source: 'backup', state: { schemaVersion: 41 } });
    expect(await loadSavedGame('broken', 'also broken')).toEqual({ ok: false, code: 'SAVE_BOTH_CORRUPT' });
    expect(await loadSavedGame('broken', null)).toEqual({ ok: false, code: 'SAVE_PRIMARY_CORRUPT' });
  });

  it('запис перед заміною створює копію; квота лишає основний стан', () => {
    const data = new Map([['save', 'old']]);
    const storage = { getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value); } };
    expect(writeSaveAtomically(storage, 'save', 'backup', 'new')).toEqual({ ok: true });
    expect(data.get('backup')).toBe('old');
    const blocked = { ...storage, setItem: () => { throw new DOMException('Full', 'QuotaExceededError'); } };
    expect(writeSaveAtomically(blocked, 'save', 'backup', 'replacement')).toEqual({ ok: false, code: 'SAVE_QUOTA_EXCEEDED' });
    expect(data.get('save')).toBe('new');
  });
});
