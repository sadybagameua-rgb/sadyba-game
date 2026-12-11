import { describe, expect, it } from 'vitest';
import { makeWorker } from '../../testUtils/workerFixture';
import { executeCommand } from '../../core/engine';
import { createInitialState } from '../../core/initialState';
import type { Command, WorldState } from '../../core/types';
import { getCrop, getMachine } from '../../data/catalog';
import { operationDurationMinutes } from '../../core/operations';
import { selectFieldWorks, selectSowingWindow } from './fieldWorks';

function analyzed(): WorldState {
  const state = createInitialState();
  state.field.leased = true;
  state.field.soilAnalyzed = true;
  state.calendarDate = '2026-03-15';
  state.weather = 'CLEAR';
  return state;
}

function ready(): WorldState {
  const state = analyzed();
  state.field.cropId = 'C-03';
  state.field.stage = 'READY';
  state.calendarDate = '2026-07-20';
  return state;
}

function ownCombine(): WorldState {
  const state = ready();
  state.machines = [{ unitId: 'combine', modelId: 'M-06', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 }];
  state.workers = [makeWorker({ workerId: 'worker', specialtyId: 'S-02', grade: 3, monthlySalaryUah: 0 })];
  return state;
}

const scenarios: Array<[string, () => WorldState]> = [
  ['до оренди', createInitialState],
  ['оренда без аналізу', () => { const s = createInitialState(); s.field.leased = true; return s; }],
  ['після аналізу', analyzed],
  ['поза вікном сівби', () => { const s = analyzed(); s.calendarDate = '2026-01-15'; return s; }],
  ['дощ', () => { const s = analyzed(); s.weather = 'RAIN'; return s; }],
  ['перезволоження', () => { const s = analyzed(); s.field.moisturePct = 86; return s; }],
  ['ріст', () => { const s = ready(); s.field.stage = 'GROWING'; return s; }],
  ['готове до жнив', ready],
  ['поза вікном жнив', () => { const s = ready(); s.calendarDate = '2026-12-01'; return s; }],
  ['зайняте поле', () => {
    const s = analyzed();
    s.activeTask = { taskId: 'task', kind: 'SOIL_ANALYSIS', targetFieldId: 'FIELD-01', durationMinutes: 100, remainingMinutes: 50 };
    return s;
  }],
  ['немає грошей на оренду', () => { const s = createInitialState(); s.balance.UAH = 0; return s; }],
  ['немає грошей на аналіз', () => { const s = createInitialState(); s.field.leased = true; s.balance.UAH = 0; return s; }],
  ['немає грошей на посів', () => { const s = analyzed(); s.balance.UAH = 0; return s; }],
  ['немає грошей на підряд', () => { const s = ready(); s.balance.UAH = 0; return s; }],
  ['власний комбайн без пального', ownCombine],
  ['власний комбайн', () => { const s = ownCombine(); s.fuelStockLiters = 2000; return s; }],
  ['без оператора — підряд', () => { const s = ownCombine(); s.workers = []; return s; }],
  ['пауза', () => { const s = analyzed(); s.isPaused = true; return s; }],
];

describe('роботи поля', () => {
  it.each([
    ['C-03', '2026-03-15', true], ['C-03', '2026-05-01', false],
    ['C-08', '2026-05-01', true], ['C-08', '2026-03-15', false],
    ['C-03', '2026-03-05', true], ['C-03', '2026-04-20', true],
    ['C-08', '2026-04-15', true], ['C-08', '2026-05-25', true],
  ] as const)('визначає вікно %s на %s', (cropId, date, expected) => {
    expect(selectSowingWindow(date, cropId)).toBe(expected);
  });

  it('не вигадує вікно без культури', () => {
    expect(selectSowingWindow('2026-03-15', null)).toBeNull();
  });

  it.each(scenarios)('доступність і витрати збігаються з ядром: %s', (_name, fixture) => {
    const state = fixture();
    const before = structuredClone(state);
    for (const work of selectFieldWorks(state, 'FIELD-01', 'C-03')) {
      const command: Command = work.command ?? (work.type === 'SOW_CROP'
        ? { commandType: work.type, payload: { fieldId: 'FIELD-01', cropId: 'C-03' }, commandKey: 'check', issuedAtGameMinute: state.gameMinute }
        : { commandType: work.type, payload: { fieldId: 'FIELD-01' }, commandKey: 'check', issuedAtGameMinute: state.gameMinute });
      const result = executeCommand(state, command);
      expect(work.enabled).toBe(result.ok);
      expect(work.refusalCode).toBe(result.ok ? null : result.code);
      if (!work.enabled) expect(work.command).toBeNull();
      if (result.ok) {
        expect(state.balance.UAH - result.state.balance.UAH).toBeCloseTo(work.costs.moneyUah);
        if (work.costs.fuelLiters !== null) {
          expect(state.fuelStockLiters - result.state.fuelStockLiters).toBeCloseTo(work.costs.fuelLiters);
          const definition = getMachine('M-06');
          expect(work.costs.hours).toBe(operationDurationMinutes('HARVEST', state.field.areaHa, 'OWN') / 60);
        }
      }
    }
    expect(state).toEqual(before);
  });

  it('для обох культур посів — підрядник, насіння і ціна з каталогу', () => {
    for (const cropId of ['C-03', 'C-08'] as const) {
      const state = analyzed();
      state.calendarDate = cropId === 'C-03' ? '2026-03-15' : '2026-05-01';
      const work = selectFieldWorks(state, 'FIELD-01', cropId).find((item) => item.type === 'SOW_CROP')!;
      const crop = getCrop(cropId);
      expect(work.enabled).toBe(true);
      expect(work.costs).toMatchObject({
        seedKg: crop.seedRateKgPerHa * state.field.areaHa, machine: 'Підрядник', operator: null, fuelLiters: null,
      });
      expect(executeCommand(state, work.command!).state.activeTask).not.toHaveProperty('machineUnitId');
    }
  });
});
