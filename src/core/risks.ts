import { getAgronomy, getRisk } from '../data/catalog';
import { assumptions } from './config';
import { dateForGameMinute } from './calendar';
import { uniform01 } from './random';
import { weatherForDate } from './weather';
import { applyRiskDecision } from './riskDecision';
import { fieldRiskPlan, marketNewsTopic, pestData, riskDescription } from './riskChoices';
import { marketPrice } from './market';
import type { RiskEvent, RiskKind, WorldStateV41 } from './types';

const ranged = (seed: number, key: string, range: readonly [number, number]) =>
  range[0] + (range[1] - range[0]) * uniform01(`${seed}:${key}`);

export function rollDailyRisks(state: WorldStateV41, dayIndex: number): RiskEvent[] {
  const room = Math.min(assumptions.maxNewRiskEventsPerDay - state.riskEvents.filter((risk) => Math.floor(risk.createdAtMinute / 1440) === dayIndex).length,
    assumptions.maxPendingRiskEvents - state.riskEvents.filter((risk) => risk.resolvedOptionId === null).length);
  if (room <= 0) return [];
  const result: RiskEvent[] = [];
  const minute = dayIndex * 1440;
  const date = dateForGameMinute(minute);
  const month = Number(date.slice(5, 7));
  const create = (kind: RiskKind, targetId: string, severityPct: number): RiskEvent => ({
    eventId: `${kind}:${targetId}:${dayIndex}`, kind, targetId, severityPct,
    createdAtMinute: minute, deadlineMinute: minute + assumptions.riskDecisionDeadlineDays * 1440,
    options: [], defaultOptionId: kind === 'MARKET_NEWS' ? 'ignore' : 'leave',
    resolvedOptionId: null, resolvedAtMinute: null,
  });
  for (const field of [...state.fields].sort((a, b) => a.fieldId.localeCompare(b.fieldId))) {
    if (!field.cropId || field.stage !== 'GROWING') continue;
    if (state.riskEvents.some((risk) => risk.targetId === field.fieldId && risk.resolvedOptionId === null
      && (risk.kind === 'HAIL' || risk.kind === 'PEST'))) continue;
    const hail = getRisk('HAIL');
    if (hail.activeMonths.value.includes(month)
      && uniform01(`${state.seed}:risk:HAIL:${field.fieldId}:${dayIndex}`) < hail.dailyChance.value) {
      const risk = create('HAIL', field.fieldId, Math.round(ranged(state.seed, `hail-loss:${field.fieldId}:${dayIndex}`, hail.lossPct.value)));
      risk.options = [
        { id: 'leave', label: 'Залишити як є', costUah: 0 },
        { id: 'replant', label: 'Пересіяти', costUah: fieldRiskPlan(state, risk, 'replant').costUah },
        { id: 'foliar', label: 'Підживити по листу', costUah: fieldRiskPlan(state, risk, 'foliar').costUah },
      ];
      result.push(risk);
    } else {
      const pest = getRisk(field.cropId === 'C-03' ? 'PEST_BARLEY' : 'PEST_SOY');
      const phases = getAgronomy(field.cropId).phases;
      const start = phases.findIndex((phase) => phase.name === pest.phaseStart);
      const end = phases.findIndex((phase) => phase.name === pest.phaseEnd);
      if (start < 0 || end < start) throw new Error(`PEST_PHASE_MISSING:${field.cropId}`);
      const phase = phases.reduce((index, phase, i) => phase.fromPct <= field.progressPct ? i : index, 0);
      const warm = pest.id !== 'PEST_SOY' || Array.from({ length: pest.heatConsecutiveDays.value }, (_, offset) => offset)
        .every((offset) => weatherForDate(state.seed, field.oblastId, dateForGameMinute((dayIndex - offset) * 1440)).tMaxC >= pest.heatMinC.value);
      if (phase < start || phase > end || !warm
        || uniform01(`${state.seed}:risk:PEST:${field.fieldId}:${dayIndex}`) >= pest.dailyChance.value) continue;
      const risk = create('PEST', field.fieldId, Math.round(ranged(state.seed, `pest-loss:${field.fieldId}:${dayIndex}`, pest.untreatedLossPct.value)));
      const density = pestData(state, risk);
      if (density.density < density.low) risk.severityPct = 0;
      risk.options = [
        { id: 'scout', label: 'Оглянути · 2 год, без оплати', costUah: 0 },
        { id: 'spray', label: 'Обприскати інсектицидом', costUah: fieldRiskPlan(state, risk, 'spray').costUah },
        { id: 'leave', label: 'Не обробляти', costUah: 0 },
      ];
      result.push(risk);
    }
    if (result.length >= room) break;
  }
  if (result.length < room) {
    const last = Math.max(0, ...state.riskEvents.filter((risk) => risk.kind === 'MARKET_NEWS').map((risk) => Math.floor(risk.createdAtMinute / 1440)));
    const news = getRisk('MARKET_NEWS');
    const interval = Math.round(ranged(state.seed, `news-interval:${last}`, news.intervalDays.value));
    if (dayIndex >= last + interval) {
      const cropId = uniform01(`${state.seed}:news-crop:${dayIndex}`) < 0.5 ? 'C-03' : 'C-08';
      const pct = Number(ranged(state.seed, `news-shock:${dayIndex}`, news.priceShockPct.value).toFixed(1))
        * news.topicSigns.value[marketNewsTopic(state.seed, dayIndex)]!;
      const risk = create('MARKET_NEWS', cropId, pct);
      risk.options = [{ id: 'sell', label: 'Продати зараз', costUah: 0 },
        { id: 'alert', label: 'Поставити ціновий сигнал', costUah: 0 }, { id: 'ignore', label: 'Нічого не робити', costUah: 0 }];
      result.push(risk);
    }
  }
  return result.filter((risk) => !state.riskEvents.some((existing) => existing.eventId === risk.eventId));
}

export function addDailyRisks(current: WorldStateV41, dayIndex: number): WorldStateV41 {
  const risks = rollDailyRisks(current, dayIndex);
  if (!risks.length) return current;
  const state = structuredClone(current);
  for (const risk of risks) {
    state.riskEvents.push(risk);
    if (risk.kind === 'PEST') {
      const field = state.fields.find((field) => field.fieldId === risk.targetId);
      if (field) field.pestScoutedAtMinute = null;
    }
    if (risk.kind === 'MARKET_NEWS') {
      const duration = Math.round(ranged(state.seed, `news-duration:${dayIndex}`, getRisk('MARKET_NEWS').durationDays.value));
      state.marketShocks.push({ marketId: risk.targetId!, pct: risk.severityPct, untilMinute: state.gameMinute + duration * 1440 });
      const cropId = risk.targetId === 'C-03' ? 'C-03' : 'C-08';
      const history = state.market.history[cropId];
      history[history.length - 1] = marketPrice(state, cropId);
    }
    state.eventLog.push(`${dateForGameMinute(state.gameMinute)} — ${riskDescription(state, risk)}`);
  }
  return state;
}

export const applyRiskOption = applyRiskDecision;

export function resolveExpiredRisks(current: WorldStateV41, nowMinute: number): WorldStateV41 {
  let state = current;
  const expired = current.riskEvents.filter((risk) => risk.resolvedOptionId === null
    && risk.deadlineMinute !== null && risk.deadlineMinute <= nowMinute)
    .sort((a, b) => a.deadlineMinute! - b.deadlineMinute! || a.eventId.localeCompare(b.eventId));
  for (const risk of expired) {
    let result = applyRiskDecision(state, risk.eventId, risk.defaultOptionId);
    if (!result.ok && risk.kind === 'MACHINE_FAULT') {
      const fallback = risk.options.find((option) => option.id === 'wait' && option.costUah === 0);
      if (!fallback) throw new Error(`RISK_DEFAULT_UNAVAILABLE:${risk.eventId}:${result.code}`);
      result = applyRiskDecision(state, risk.eventId, fallback.id);
      if (result.ok) result.state.eventLog.push(`${dateForGameMinute(nowMinute)} — Автоматичний ремонт недоступний; обрано безоплатне очікування.`);
    }
    if (!result.ok) throw new Error(`RISK_DEFAULT_UNAVAILABLE:${risk.eventId}:${result.code}`);
    state = result.state;
    state.eventLog.push(`${dateForGameMinute(nowMinute)} — За замовчуванням: ${result.events.at(-1)}`);
  }
  return state;
}
