import { describe, expect, it } from 'vitest';
import { createInitialState } from './core/initialState';
import { createInitialStateV40 } from './core/initialStateV40';
import { serializeSave, serializeSaveV40, serializeSaveV41, deserializeSaveV41 } from './core/save';
import { loadSavedGame, loadStateFromText } from './core/loadState';
import { advanceElapsedTimeV41, advanceOfflineTimeV41Batched, GAME_MINUTES_PER_REAL_SECOND } from './ui/gameClock';
import { migrateToV41 } from './core/saveV41Migration';
import { growingFixture } from './testUtils/stageOFixtures';
import { messageForCode } from './ui/messageForCode';

async function legacySave(version: number): Promise<string> {
  if (version === 40) return serializeSaveV40(createInitialStateV40());
  const envelope = JSON.parse(await serializeSave(createInitialState())) as { state: Record<string, unknown>; checksumSha256: string };
  envelope.state.schemaVersion = version;
  if (version < 39) delete envelope.state.market;
  if (version < 37) delete envelope.state.catalog;
  envelope.state.workers = [];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({ ...envelope, checksumSha256: '' })));
  envelope.checksumSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return JSON.stringify(envelope);
}

describe('стійкість v41 і довгої відсутності', () => {
  it('зберігає кожен крок 60 діб з ринковими новинами', async () => {
    let state = migrateToV41(createInitialStateV40(42, 'UA-32'));
    state.lastRealTimestamp = 1_000;
    for (let step = 0; step < 60 * 1440 / 15; step++) {
      const result = advanceElapsedTimeV41(state, state.lastRealTimestamp + 37_500);
      expect(result.error).toBeNull();
      state = result.state;
      await serializeSaveV41(state);
    }
    expect(state.riskEvents.some((risk) => risk.kind === 'MARKET_NEWS')).toBe(true);
  }, 240_000);
  it.each(Array.from({ length: 14 }, (_, index) => index + 27))('мігрує наявну форму v%i, не втрачаючи коштів', async (version) => {
    const source = await legacySave(version);
    const state = await loadStateFromText(source);
    expect(state.schemaVersion).toBe(41);
    expect(state.balance).toEqual(createInitialState().balance);
    expect(await deserializeSaveV41(await serializeSaveV41(state))).toEqual(state);
  });

  it.each([14, 40])('відсутність %i діб враховується повністю й вирішує прострочене', async (days) => {
    const state = growingFixture();
    const now = 1_800_000_000_000;
    state.lastRealTimestamp = now - days * 1440 / GAME_MINUTES_PER_REAL_SECOND * 1000;
    state.riskEvents = [...Array.from({ length: 60 }, (_, index) => ({
      eventId: `old-${index}`, kind: 'MARKET_NEWS' as const, createdAtMinute: 0, deadlineMinute: 1440,
      targetId: 'C-03', severityPct: 5, options: [{ id: 'ignore', label: 'Не реагувати', costUah: 0 },
        { id: 'alert', label: 'Стежити за ціною', costUah: 0 }],
      defaultOptionId: 'ignore', resolvedOptionId: 'ignore', resolvedAtMinute: 1440,
    })), { eventId: 'pending-hail', kind: 'HAIL', createdAtMinute: state.gameMinute,
      deadlineMinute: state.gameMinute + 2 * 1440, targetId: state.fields[0]!.fieldId, severityPct: 18,
      options: [{ id: 'leave', label: 'Залишити як є', costUah: 0 },
        { id: 'restore', label: 'Відновити посів', costUah: 0 }], defaultOptionId: 'leave',
      resolvedOptionId: null, resolvedAtMinute: null }];
    const result = await advanceOfflineTimeV41Batched(state, now, () => undefined);
    expect(result.error).toBeNull();
    expect(result.minutes).toBe(days * 1440);
    expect(result.state.riskEvents.find((risk) => risk.eventId === 'pending-hail')?.resolvedOptionId).toBe('leave');
    expect(result.state.eventLog.some((line) => line.toLocaleLowerCase('uk-UA').includes('за замовчуванням'))).toBe(true);
    expect(result.state.balance.UAH).toBeGreaterThanOrEqual(0);
    expect(result.state.riskEvents.filter((risk) => risk.resolvedOptionId !== null).length).toBeLessThanOrEqual(60);
    expect(result.state.riskEvents.length).toBeLessThanOrEqual(60 + result.state.riskEvents.filter((risk) => risk.resolvedOptionId === null).length);
    expect(await deserializeSaveV41(await serializeSaveV41(result.state))).toEqual(result.state);
  });

  it('пошкодження обох сейвів дає людську пропозицію, а добра копія відновлюється', async () => {
    const valid = await serializeSaveV41(growingFixture());
    expect(await loadSavedGame('broken', valid)).toMatchObject({ ok: true, source: 'backup' });
    const result = await loadSavedGame('broken', 'broken too');
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('CORRUPT_SAVE_ACCEPTED');
    expect(messageForCode(result.code)).toContain('Почніть нову гру');
    expect(messageForCode(result.code)).not.toContain(result.code);
  });
});
