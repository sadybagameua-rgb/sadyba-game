import { describe, it } from 'vitest';
import { createInitialStateV40 } from '../core/initialStateV40';
import { migrateToV41, projectV41ForExecution } from '../core/saveV41Migration';
import { selectFieldCatalog } from '../core/data/fieldCatalog/catalogSelection';
import { createParcelField } from '../core/fields';
import { executeV41TimeCommand } from '../core/engineV41';
import { serializeSaveV41 } from '../core/save';
import { advanceOfflineTimeV41, GAME_MINUTES_PER_REAL_SECOND } from '../ui/gameClock';
import { selectMapState } from '../ui/selectors/mapState';
import { selectFieldVisualState } from '../ui/selectors/fieldVisual';
import { selectTodo } from '../ui/selectors/todo';
import { selectFarmCalendar } from '../ui/selectors/farmCalendar';
import { selectCashFlow } from '../ui/selectors/finance';

async function measure(label: string, run: () => unknown | Promise<unknown>): Promise<void> {
  const samples: number[] = [];
  for (let index = 0; index < 5; index++) {
    const start = performance.now();
    await run();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(`${label}: median=${samples[Math.floor(samples.length / 2)]!.toFixed(2)} ms; p95=${samples[Math.ceil(samples.length * 0.95) - 1]!.toFixed(2)} ms`);
}

describe.skipIf(process.env.PERF !== '1')('велике господарство: лише вимірювання, без порогів', () => {
  it.each([50, 200, 1000, 'all'] as const)('N=%s', async (size) => {
    const state = migrateToV41(createInitialStateV40());
    const catalog = selectFieldCatalog({ catalog: state.catalog });
    const parcels = size === 'all' ? catalog : catalog.slice(0, size);
    state.fields = parcels.map((parcel) => {
      const field = createParcelField(parcel, 'owned', 0, state.seed);
      return { ...field, riskLossPct: 0, pestScoutedAtMinute: null };
    });
    state.isPaused = false;
    const execution = projectV41ForExecution(state);
    const prefix = `N=${state.fields.length}`;
    await measure(`${prefix} selectMapState`, () => selectMapState(execution));
    await measure(`${prefix} all selectFieldVisualState`, () => state.fields.map((field) => selectFieldVisualState(execution, field.fieldId)));
    await measure(`${prefix} selectTodo`, () => selectTodo(state));
    await measure(`${prefix} selectFarmCalendar`, () => selectFarmCalendar(state));
    await measure(`${prefix} selectCashFlow`, () => selectCashFlow(state));
    await measure(`${prefix} DAILY_WORLD_UPDATE`, () => {
      const result = executeV41TimeCommand(state, { commandKey: 'perf-day', commandType: 'ADVANCE_TIME', payload: { minutes: 1440 }, issuedAtGameMinute: 0 });
      if (!result.ok) throw new Error(result.code);
      return result.state;
    });
    await measure(`${prefix} offline14days`, () => {
      const now = 1_800_000_000_000;
      const result = advanceOfflineTimeV41({ ...state, lastRealTimestamp: now - 14 * 1440 / GAME_MINUTES_PER_REAL_SECOND * 1000 }, now);
      if (result.error) throw new Error(result.error);
      return result.state;
    });
    await measure(`${prefix} serializeSaveV41`, () => serializeSaveV41(state));
    console.log(`${prefix} save bytes=${new TextEncoder().encode(await serializeSaveV41(state)).byteLength}`);
  }, 240_000);
});
