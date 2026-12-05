import { describe, expect, it } from 'vitest';
import { makeWorker } from '../../testUtils/workerFixture';
import { executeCommand } from '../../core/engine';
import { createInitialState } from '../../core/initialState';
import type { Command, WorldState } from '../../core/types';
import { selectFieldWorks, type FieldWork } from './fieldWorks';

type CropId = 'C-03' | 'C-08';

const HARVEST_DATE: Record<CropId, string> = { 'C-03': '2026-07-20', 'C-08': '2026-09-15' };

function leased(): WorldState {
  const state = createInitialState();
  state.field.leased = true;
  state.weather = 'CLEAR';
  return state;
}

function analyzed(date: string): WorldState {
  const state = leased();
  state.field.soilAnalyzed = true;
  state.calendarDate = date;
  return state;
}

function ready(cropId: CropId, date = HARVEST_DATE[cropId]): WorldState {
  const state = analyzed(date);
  state.field.cropId = cropId;
  state.field.stage = 'READY';
  return state;
}

function ownCombine(cropId: CropId, conditionPct = 100): WorldState {
  const state = ready(cropId);
  state.machines = [{ unitId: 'combine', modelId: 'M-06', conditionPct, engineHours: 0, hoursSinceTo250: 0 }];
  state.workers = [makeWorker({ workerId: 'worker', specialtyId: 'S-02', grade: 3, monthlySalaryUah: 0 })];
  return state;
}

function broke(state: WorldState): WorldState {
  state.balance.UAH = 0;
  return state;
}

const states: Array<[string, (cropId: CropId) => WorldState]> = [
  ['до оренди', () => createInitialState()],
  ['мало грошей до оренди', () => broke(createInitialState())],
  ['мало грошей на аналіз', () => broke(leased())],
  ['мало грошей на посів', () => broke(analyzed('2026-04-16'))],
  ['мало грошей на підряд жнив', (cropId) => broke(ready(cropId))],
  ['пауза', () => { const s = analyzed('2026-04-16'); s.isPaused = true; return s; }],
  ['після оренди', () => leased()],
  ['після аналізу поза вікном сівби', () => analyzed('2026-01-15')],
  ['у вікні сівби обох культур', () => analyzed('2026-04-16')],
  ['у вікні сівби лише C-03', () => analyzed('2026-03-15')],
  ['дощ у вікні сівби', () => { const s = analyzed('2026-04-16'); s.weather = 'RAIN'; return s; }],
  ['перезволоження у вікні сівби', () => { const s = analyzed('2026-04-16'); s.field.moisturePct = 86; return s; }],
  ['зайняте поле', () => {
    const s = analyzed('2026-04-16');
    s.activeTask = { taskId: 'task', kind: 'SOIL_ANALYSIS', targetFieldId: 'FIELD-01', durationMinutes: 100, remainingMinutes: 50 };
    return s;
  }],
  ['ріст', (cropId) => { const s = ready(cropId); s.field.stage = 'GROWING'; return s; }],
  ['READY у вікні жнив', (cropId) => ready(cropId)],
  ['READY поза вікном жнив', (cropId) => ready(cropId, '2026-12-01')],
  ['READY у дощ', (cropId) => { const s = ready(cropId); s.weather = 'RAIN'; return s; }],
  ['власний M-06 без пального', (cropId) => ownCombine(cropId)],
  ['власний M-06 з пальним', (cropId) => { const s = ownCombine(cropId); s.fuelStockLiters = 2000; return s; }],
  ['комбайнер виснажений', (cropId) => { const s = ownCombine(cropId); s.fuelStockLiters = 2000; s.workers[0]!.fatiguePct = 90; return s; }],
  ['комбайнер на навчанні', (cropId) => { const s = ownCombine(cropId); s.fuelStockLiters = 2000; s.workers[0]!.training = { targetGrade: 4, untilMinute: 1440 }; return s; }],
  ['власний M-06 без оператора', (cropId) => { const s = ownCombine(cropId); s.workers = []; return s; }],
  ['власний M-06 зі станом 10 %', (cropId) => ownCombine(cropId, 10)],
];

function commandFor(work: FieldWork, state: WorldState, cropId: CropId): Command {
  if (work.command) return work.command;
  const base = { commandKey: 'parity-check', issuedAtGameMinute: state.gameMinute };
  return work.type === 'SOW_CROP'
    ? { ...base, commandType: work.type, payload: { fieldId: state.field.fieldId, cropId } }
    : { ...base, commandType: work.type, payload: { fieldId: state.field.fieldId } };
}

const cases = states.flatMap(([name, fixture]) =>
  (['C-03', 'C-08'] as const).map((cropId) => [name, cropId, fixture] as const));

describe('паритет робіт поля з executeCommand ядра', () => {
  it.each(cases)('%s × %s', (_name, cropId, fixture) => {
    const state = fixture(cropId);
    const before = structuredClone(state);
    const works = selectFieldWorks(state, state.field.fieldId, cropId);
    expect(works.map((work) => work.type)).toEqual(['RENT_FIELD', 'ANALYZE_SOIL', 'SOW_CROP', 'HARVEST_FIELD']);

    for (const work of works) {
      const result = executeCommand(state, commandFor(work, state, cropId));
      expect({ type: work.type, enabled: work.enabled, code: work.refusalCode })
        .toEqual({ type: work.type, enabled: result.ok, code: result.ok ? null : result.code });
      if (!result.ok) {
        expect(work.command).toBeNull();
        continue;
      }
      expect(state.balance.UAH - result.state.balance.UAH).toBeCloseTo(work.costs.moneyUah, 6);
      expect(state.fuelStockLiters - result.state.fuelStockLiters).toBeCloseTo(work.costs.fuelLiters ?? 0, 6);
      const task = result.state.activeTask;
      if (work.costs.hours === null) {
        expect(task).toBeNull();
      } else {
        expect(task?.durationMinutes).toBe(Math.ceil(work.costs.hours * 60));
      }
    }
    expect(state).toEqual(before);
  });

  it('матриця покриває кожну дію в увімкненому стані й усі коди відмов', () => {
    const enabled = new Set<string>();
    const codes = new Set<string>();
    for (const [, cropId, fixture] of cases) {
      for (const work of selectFieldWorks(fixture(cropId), 'FIELD-01', cropId)) {
        if (work.enabled) enabled.add(work.type);
        else codes.add(work.refusalCode!);
      }
    }
    expect([...enabled].sort()).toEqual(['ANALYZE_SOIL', 'HARVEST_FIELD', 'RENT_FIELD', 'SOW_CROP']);
    expect([...codes].sort()).toEqual([
      'ACTIVE_TASK_EXISTS', 'CROP_NOT_READY', 'FIELD_ALREADY_RENTED', 'FIELD_NOT_AVAILABLE', 'FIELD_NOT_RENTED',
      'GAME_PAUSED', 'INSUFFICIENT_FUEL_STOCK', 'INSUFFICIENT_FUNDS', 'NO_CROP', 'OUTSIDE_HARVEST_WINDOW',
      'OUTSIDE_SOWING_WINDOW', 'SOIL_ALREADY_ANALYZED', 'SOIL_NOT_ANALYZED', 'WEATHER_BLOCKED', 'WORKER_EXHAUSTED', 'WORKER_TRAINING',
    ]);
  });
});
