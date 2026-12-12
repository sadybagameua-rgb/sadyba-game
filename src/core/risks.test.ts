import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from './initialStateV40';
import { migrateToV41, projectV41ForExecution } from './saveV41Migration';
import { dateForGameMinute } from './calendar';
import { assumptions } from './config';
import { weatherForDate, isRainBlocked } from './weather';
import { rollDailyRisks, addDailyRisks, applyRiskOption, resolveExpiredRisks } from './risks';
import { pestData, riskDescription } from './riskChoices';
import { executeV41TimeCommand } from './engineV41';
import { expectedYieldT } from './agronomy';
import { renderRiskCard } from '../ui/panels/risk/renderRiskCard';
import type { RiskEvent } from './types';

function growing(cropId: 'C-03' | 'C-08' = 'C-03') {
  const state = migrateToV41(createInitialStateV40());
  const day = Array.from({ length: 366 }, (_, day) => day).find((day) => dateForGameMinute(day * 1440).slice(5) === '05-10');
  if (day === undefined) throw new Error('MAY_DATE_MISSING');
  state.gameMinute = day * 1440;
  state.calendarDate = dateForGameMinute(state.gameMinute);
  state.market.dayIndex = day;
  state.scheduledEvents = state.scheduledEvents.map((event) => event.kind === 'DAILY_WORLD_UPDATE'
    ? { ...event, dueGameMinute: (day + 1) * 1440 } : event);
  state.balance.UAH = 1_000_000;
  state.isPaused = false;
  const field = state.fields[0]!;
  Object.assign(field, { tenure: 'OWNED', leaseUntilMinute: null, cropId, stage: 'GROWING', tilled: true,
    progressPct: cropId === 'C-03' ? 20 : 55, growthRemainingMinutes: 60_000, moisturePct: 32 });
  field.growth = { sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0, lateLossPct: 0,
    weedsControlled: false, weedWindowMissed: false, lastPhaseIndex: 0 };
  const dry = Array.from({ length: 1000 }, (_, seed) => seed).find((seed) => !isRainBlocked(weatherForDate(seed, field.oblastId, state.calendarDate)));
  if (dry === undefined) throw new Error('DRY_SEED_MISSING');
  state.seed = dry;
  return state;
}

function event(state: ReturnType<typeof growing>, kind: 'HAIL' | 'PEST'): RiskEvent {
  return { eventId: `${kind}:test`, kind, createdAtMinute: state.gameMinute, deadlineMinute: state.gameMinute + 180,
    targetId: state.fields[0]!.fieldId, severityPct: 18,
    options: kind === 'HAIL' ? [{ id: 'leave', label: 'Залишити як є', costUah: 0 },
      { id: 'replant', label: 'Пересіяти', costUah: 0 }, { id: 'foliar', label: 'Підживити по листу', costUah: 0 }]
      : [{ id: 'scout', label: 'Оглянути', costUah: 0 }, { id: 'spray', label: 'Обприскати', costUah: 0 },
        { id: 'leave', label: 'Не обробляти', costUah: 0 }],
    defaultOptionId: 'leave', resolvedOptionId: null, resolvedAtMinute: null };
}

describe('щоденні ризики й рішення', () => {
  it('детермінований кидок поважає добовий і загальний ліміти, град не буває поза сезоном', () => {
    const state = growing();
    const day = Math.floor(state.gameMinute / 1440);
    expect(rollDailyRisks(state, day)).toEqual(rollDailyRisks(structuredClone(state), day));
    expect(rollDailyRisks(state, day).length).toBeLessThanOrEqual(assumptions.maxNewRiskEventsPerDay);
    state.riskEvents = Array.from({ length: assumptions.maxPendingRiskEvents }, (_, index) => ({ ...event(state, 'HAIL'), eventId: `pending-${index}` }));
    expect(rollDailyRisks(state, day)).toEqual([]);
    state.riskEvents = [{ ...event(state, 'HAIL'), resolvedOptionId: 'leave', resolvedAtMinute: state.gameMinute }];
    expect(rollDailyRisks(state, day)).toEqual([]);
    state.riskEvents = [];
    const winter = Array.from({ length: 366 }, (_, day) => day).find((day) => dateForGameMinute(day * 1440).slice(5, 7) === '12')!;
    for (let seed = 0; seed < 300; seed++) {
      state.seed = seed;
      expect(rollDailyRisks(state, winter).some((risk) => risk.kind === 'HAIL')).toBe(false);
    }
  });

  it('дедлайн застосовує безкоштовний варіант і зменшує оцінку врожаю', () => {
    const state = growing();
    const risk = event(state, 'HAIL');
    state.riskEvents = [risk];
    const expected = expectedYieldT(state.fields[0]!);
    expect(resolveExpiredRisks(state, state.gameMinute).riskEvents[0]!.resolvedOptionId).toBeNull();
    const result = executeV41TimeCommand(state, { commandKey: 'deadline', commandType: 'ADVANCE_TIME',
      payload: { minutes: 180 }, issuedAtGameMinute: state.gameMinute });
    expect(result.state.riskEvents[0]!.resolvedOptionId).toBe('leave');
    expect(result.state.fields[0]!.riskLossPct).toBe(18);
    expect(expectedYieldT(result.state.fields[0]!)).toBeCloseTo(expected * 0.82, 2);
    expect(result.state.eventLog.some((line) => line.includes('За замовчуванням:'))).toBe(true);
    expect(state.fields[0]!.riskLossPct).toBe(0);
  });

  it('пересів і підживлення реально купують матеріали й запускають роботи; відмова атомарна', () => {
    const state = growing('C-08');
    const risk = event(state, 'HAIL');
    state.riskEvents = [risk];
    const replant = applyRiskOption(state, risk.eventId, 'replant');
    expect(replant.ok).toBe(true);
    expect(replant.state.fields[0]!.stage).toBe('SOWN');
    expect(replant.state.activeTasks[0]!.kind).toBe('SOWING');
    expect(replant.state.fields[0]!.cycle.costs.SEED).toBeGreaterThan(0);
    const foliar = applyRiskOption(state, risk.eventId, 'foliar');
    expect(foliar.ok).toBe(true);
    expect(foliar.state.activeTasks[0]!.kind).toBe('FERTILIZE');
    expect(foliar.state.fields[0]!.riskLossPct).toBeCloseTo(12.6);
    expect(foliar.state.balance.UAH).toBeLessThan(state.balance.UAH);
    state.balance.UAH = 0;
    const refused = applyRiskOption(state, risk.eventId, 'foliar');
    expect(refused.code).toBe('INSUFFICIENT_FUNDS');
    expect(refused.state).toBe(state);
  });

  it('огляд триває дві години, не коштує грошей і не розкриває щільність завчасно', () => {
    const state = growing();
    const risk = event(state, 'PEST');
    state.riskEvents = [risk];
    expect(riskDescription(state, risk)).not.toContain('щільність ');
    expect(renderRiskCard(state, risk)).not.toContain('data-risk-option="spray"');
    expect(applyRiskOption(state, risk.eventId, 'spray').code).toBe('RISK_SCOUT_REQUIRED');
    const scout = applyRiskOption(state, risk.eventId, 'scout');
    expect(scout.ok).toBe(true);
    expect(scout.state.balance).toEqual(state.balance);
    const advance = (minutes: number) => executeV41TimeCommand(scout.state, { commandKey: `scout-${minutes}`,
      commandType: 'ADVANCE_TIME', payload: { minutes }, issuedAtGameMinute: scout.state.gameMinute });
    expect(pestData(advance(105).state, risk).scouted).toBe(false);
    const done = advance(120).state;
    expect(pestData(done, risk).scouted).toBe(true);
    expect(riskDescription(done, risk)).toContain('щільність ');
    expect(renderRiskCard(done, risk)).toContain('data-risk-option="spray"');
    const sprayed = applyRiskOption(done, risk.eventId, 'spray');
    expect(sprayed.ok).toBe(true);
    expect(sprayed.state.fields[0]!.riskLossPct).toBe(0);
    expect(sprayed.state.inputs['INSECT-01'].quantity).toBeLessThan(done.fields[0]!.areaHa);
    expect(projectV41ForExecution(sprayed.state).activeTasks[0]).toMatchObject({ inputId: 'INSECT-01' });
  });

  it('новина створює реальний тимчасовий шок, кожен варіант завершує рішення без вигаданого платежу', () => {
    const state = growing();
    state.fields[0]!.cropId = null;
    const day = Math.floor(state.gameMinute / 1440);
    const result = addDailyRisks(state, day);
    const news = result.riskEvents.find((risk) => risk.kind === 'MARKET_NEWS');
    expect(news).toBeDefined();
    expect(result.marketShocks).toHaveLength(1);
    for (const option of ['sell', 'alert', 'ignore']) {
      const decision = applyRiskOption(result, news!.eventId, option);
      expect(decision.ok).toBe(true);
      expect(decision.state.balance).toEqual(result.balance);
      expect(decision.state.riskEvents[0]!.resolvedOptionId).toBe(option);
    }
  });
});
