import { createInitialStateV40 } from '../core/initialStateV40';
import { migrateToV41 } from '../core/saveV41Migration';
import { dateForGameMinute } from '../core/calendar';
import { rollDailyRisks } from '../core/risks';
import { executeV41TimeCommand } from '../core/engineV41';
import { isRainBlocked, weatherForDate } from '../core/weather';
import { makeWorker } from './workerFixture';
import { migrateLogistics } from '../core/logistics';
import type { WorldStateV41 } from '../core/types';

export function growingFixture(): WorldStateV41 {
  const state = migrateToV41(createInitialStateV40());
  const day = Array.from({ length: 366 }, (_, day) => day).find((day) => dateForGameMinute(day * 1440).slice(5) === '05-10');
  if (day === undefined) throw new Error('MAY_DATE_MISSING');
  state.gameMinute = day * 1440; state.calendarDate = dateForGameMinute(state.gameMinute); state.market.dayIndex = day;
  state.weeklySummary.lastWeekIndex = Math.floor(day / 7);
  state.scheduledEvents = [{ eventId: 'daily', dueGameMinute: (day + 1) * 1440, priority: 0, sequence: 0, kind: 'DAILY_WORLD_UPDATE' }];
  state.nextScheduledEventSequence = 1;
  const field = state.fields[0]!;
  Object.assign(field, { tenure: 'OWNED', leaseUntilMinute: null, cropId: 'C-03', stage: 'GROWING',
    progressPct: 20, growthRemainingMinutes: 100 * 1440, tilled: true });
  field.growth = { sownAtMinute: state.gameMinute - 25 * 1440, sumEtcMm: 0, sumEtaMm: 0,
    frostLossPct: 0, lateLossPct: 0, weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: 0 };
  state.machines = [
    { unitId: 'tractor', modelId: 'M-03', conditionPct: 100, engineHours: 240, hoursSinceTo250: 240, fault: null },
    { unitId: 'sprayer', modelId: 'M-17', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0, fault: null },
  ];
  state.workers = [{ ...makeWorker({ workerId: 'operator', specialtyId: 'S-01' }), sickUntilMinute: null }];
  state.fuelStockLiters = 1000;
  state.processedCommandKeys.push('fixture-fuel');
  state.fuelMovements = [{ movementId: 'fixture-fuel', minute: state.gameMinute, direction: 'IN',
    liters: 1000, reason: 'Закупівля пального' }];
  // DEC-118: фікстура вже в новому світі — пальне в баку, без компенсації за старий спільний запас.
  migrateLogistics(state);
  const compensation = state.ledger.find((entry) => entry.key === 'logistics-migration-fuel');
  if (compensation) {
    state.balance.UAH = Math.round((state.balance.UAH - compensation.amount) * 100) / 100;
    state.ledger = state.ledger.filter((entry) => entry.key !== 'logistics-migration-fuel');
  }
  return state;
}

export function workingFixture(): WorldStateV41 {
  const state = growingFixture();
  state.activeTasks = [{ taskId: 'spray', kind: 'SPRAY', targetFieldId: state.fields[0]!.fieldId,
    durationMinutes: 720, remainingMinutes: 720, executor: 'OWN', machineUnitId: 'tractor',
    machineUnitIds: ['tractor', 'sprayer'], operatorWorkerId: 'operator', operationHours: 12 }];
  state.scheduledEvents.push({ eventId: 'spray-done', kind: 'TASK_COMPLETION', taskId: 'spray',
    dueGameMinute: state.gameMinute + 720, priority: 1, sequence: 1 });
  state.nextScheduledEventSequence = 2;
  state.scheduledEvents.sort((left, right) => left.dueGameMinute - right.dueGameMinute);
  const seed = Array.from({ length: 2000 }, (_, seed) => seed).find((seed) => {
    const current = { ...state, seed };
    const result = executeV41TimeCommand(current, { commandKey: 'safe-work', commandType: 'ADVANCE_TIME',
      payload: { minutes: 720 }, issuedAtGameMinute: current.gameMinute });
    return result.ok && result.state.machines.every((machine) => !machine.fault)
      && result.state.machines[0]!.hoursSinceTo250 > 250;
  });
  if (seed === undefined) throw new Error('SAFE_WORK_SEED_MISSING');
  state.seed = seed;
  return state;
}

export function hailDay3Fixture(): WorldStateV41 {
  const state = growingFixture();
  const firstDay = Math.floor(state.gameMinute / 1440);
  for (let seed = 0; seed < 100_000; seed++) {
    const daily = (day: number) => ({ ...state, seed, gameMinute: (firstDay + day) * 1440,
      calendarDate: dateForGameMinute((firstDay + day) * 1440) });
    if ([1, 2].some((day) => rollDailyRisks(daily(day), firstDay + day).some((risk) => risk.kind === 'HAIL' || risk.kind === 'PEST'))) continue;
    const third = daily(3);
    if (!rollDailyRisks(third, firstDay + 3).some((risk) => risk.kind === 'HAIL')) continue;
    if (isRainBlocked(weatherForDate(seed, state.fields[0]!.oblastId, third.calendarDate))) continue;
    const advanced = executeV41TimeCommand({ ...state, seed }, { commandKey: 'hail-week', commandType: 'ADVANCE_TIME',
      payload: { minutes: 7 * 1440 }, issuedAtGameMinute: state.gameMinute });
    if (!advanced.ok || advanced.state.riskEvents.some((risk) => risk.resolvedOptionId === null)
      || !advanced.state.riskEvents.some((risk) => risk.kind === 'HAIL'
        && risk.createdAtMinute === third.gameMinute && risk.resolvedOptionId === risk.defaultOptionId)) continue;
    state.seed = seed; return state;
  }
  throw new Error('DAY_THREE_HAIL_SEED_MISSING');
}
