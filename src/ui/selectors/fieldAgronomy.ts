import { getAgronomy, getCrop } from '../../data/catalog';
import { assumptions } from '../../core/config';
import { expectedYieldT, kcAt, nutrientFactor, phaseIndex, waterFactor } from '../../core/agronomy';
import { getField } from '../../core/fields';
import type { FieldV40, WorldStateV40 } from '../../core/types';

export interface FieldAgronomyView {
  phase: { index: number; total: number; name: string; nextName: string | null; progressToNextPct: number };
  water: { mm: number; pct: number; ks: number; status: 'норма' | 'стрес' | 'посуха' };
  nutrients: { n: number; p: number; k: number; factor: number };
  weeds: 'вікно ще не відкрите' | 'вікно відкрите' | 'оброблено' | 'вікно пропущено';
  frostPct: number;
  expectedTons: number;
  yieldTPerHa: number;
  factorsText: string;
}

export function selectFieldAgronomy(state: WorldStateV40, fieldId: string, fieldOverride?: FieldV40): FieldAgronomyView | null {
  const field = fieldOverride ?? getField(state, fieldId);
  if (!field.cropId) return null;
  const cropId = field.cropId;
  const data = getAgronomy(cropId);
  const index = phaseIndex(cropId, field.progressPct);
  const phase = data.phases[index]!;
  const next = data.phases[index + 1] ?? null;
  const stressLimit = (1 - data.depletionFraction) * assumptions.soilWaterCapacityMm;
  const ks = stressLimit <= 0 ? 1 : Math.max(0, Math.min(1, field.waterMm / stressLimit));
  const coverage = (element: keyof typeof field.npk) => {
    const norm = getCrop(cropId).npk[element];
    return norm === 0 ? 100 : Math.min(100, 100 * (field.npk[element] + field.appliedNpk[element]) / norm);
  };
  const factors = {
    water: field.growth ? waterFactor(field.growth, cropId) : 1,
    nutrients: nutrientFactor(field, cropId),
    weeds: field.growth?.weedsControlled ? 1 : 1 - assumptions.weedYieldLossPct / 100,
    frost: field.growth ? 1 - field.growth.frostLossPct / 100 : 1,
  };
  const expectedTons = expectedYieldT(field);
  const phaseProgress = next ? Math.max(0, Math.min(100,
    (field.progressPct - phase.fromPct) / (next.fromPct - phase.fromPct) * 100)) : 100;
  const weeds: FieldAgronomyView['weeds'] = field.growth?.weedsControlled
    ? 'оброблено'
    : field.growth?.weedWindowMissed || field.progressPct > data.weedWindowPct[1]
      ? 'вікно пропущено'
      : field.progressPct >= data.weedWindowPct[0]
        ? 'вікно відкрите' : 'вікно ще не відкрите';
  return {
    phase: { index, total: data.phases.length, name: phase.name, nextName: next?.name ?? null, progressToNextPct: phaseProgress },
    water: {
      mm: field.waterMm,
      pct: Math.round(100 * field.waterMm / assumptions.soilWaterCapacityMm),
      ks: Number(ks.toFixed(2)),
      status: ks < 0.3 ? 'посуха' : ks < 0.75 ? 'стрес' : 'норма',
    },
    nutrients: { n: Math.round(coverage('n')), p: Math.round(coverage('p')), k: Math.round(coverage('k')), factor: factors.nutrients },
    weeds,
    frostPct: Math.round(factors.frost * 100),
    expectedTons,
    yieldTPerHa: field.areaHa > 0 ? Number((expectedTons / field.areaHa).toFixed(3)) : 0,
    factorsText: `Вода ${Math.round(factors.water * 100)} % · Живлення ${Math.round(factors.nutrients * 100)} % · Бур’яни ${Math.round(factors.weeds * 100)} % · Заморозки ${Math.round(factors.frost * 100)} %${(field.riskLossPct ?? 0) > 0 ? ` · Ризики −${field.riskLossPct!.toLocaleString('uk-UA')} %` : ''}`,
  };
}

export function kcForField(state: WorldStateV40, fieldId: string): number | null {
  const field = getField(state, fieldId);
  return field.cropId ? kcAt(field.cropId, field.progressPct) : null;
}
