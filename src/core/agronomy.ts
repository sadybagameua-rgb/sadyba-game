import { getAgronomy, getCrop, getInput } from '../data/catalog';
import { assumptions } from './config';
import { uniform01 } from './random';
import { applyDailyWater, moisturePctFromWater } from './weather';
import type { CropGrowth, CropId, CycleReport, FieldV40, InputId, WeatherDay } from './types';

type Npk = { n: number; p: number; k: number };

export function soilSupply(seed: number, fieldId: string): Npk {
  const amount = (element: keyof Npk) => {
    const [min, max] = assumptions.soilSupplyKgPerHa[element];
    return Math.round(min + (max - min) * uniform01(`${seed}:soil:${fieldId}:${element}`));
  };
  return { n: amount('n'), p: amount('p'), k: amount('k') };
}

export function fertilizerNeedKgAiPerHa(field: FieldV40, cropId: CropId): Npk {
  const norm = getCrop(cropId).npk;
  const supply = field.soilAnalyzed ? field.npk : { n: 0, p: 0, k: 0 };
  return {
    n: Math.max(0, norm.n - supply.n - field.appliedNpk.n),
    p: Math.max(0, norm.p - supply.p - field.appliedNpk.p),
    k: Math.max(0, norm.k - supply.k - field.appliedNpk.k),
  };
}

export function fertilizerPlan(field: FieldV40, cropId: CropId) {
  const need = fertilizerNeedKgAiPerHa(field, cropId);
  return (['n', 'p', 'k'] as const).flatMap((element) => {
    if (need[element] <= 0) return [];
    const inputId = ({ n: 'FERT-AN', p: 'FERT-TSP', k: 'FERT-MOP' } as const)[element];
    const item = getInput(inputId);
    const kgPerHa = Math.ceil(need[element] / (item.activeShare ?? 1));
    const totalKg = Math.ceil(kgPerHa * field.areaHa);
    return [{
      inputId: inputId as Extract<InputId, 'FERT-AN' | 'FERT-TSP' | 'FERT-MOP'>,
      kgPerHa,
      totalKg,
      buyKg: Math.ceil(totalKg / item.packUnits) * item.packUnits,
    }];
  });
}

export function seedNeedKg(field: FieldV40, cropId: CropId): number {
  return Math.ceil(getCrop(cropId).seedRateKgPerHa * field.areaHa);
}

export function herbicideNeedL(field: FieldV40): number {
  return Math.ceil((getInput('HERB-01').ratePerHa ?? 0) * field.areaHa * 10) / 10;
}

export function nutrientFactor(field: FieldV40, cropId: CropId): number {
  const norm = getCrop(cropId).npk;
  const physical = field.npk;
  const coverage = (element: keyof Npk) => norm[element] === 0
    ? 1
    : Math.min(1, (physical[element] + field.appliedNpk[element]) / norm[element]);
  return Math.min(...(['n', 'p', 'k'] as const).map((element) =>
    assumptions.nutrientYieldFloor + (1 - assumptions.nutrientYieldFloor) * coverage(element)));
}

export function kcAt(cropId: CropId, progressPct: number): number {
  const { kc } = getAgronomy(cropId);
  const { iniEnd, devEnd, midEnd } = assumptions.kcStagePct;
  const pct = Math.max(0, Math.min(100, progressPct));
  if (pct <= iniEnd) return Number(kc.ini.toFixed(2));
  if (pct <= devEnd) return Number((kc.ini + (kc.mid - kc.ini) * (pct - iniEnd) / (devEnd - iniEnd)).toFixed(2));
  if (pct <= midEnd) return Number(kc.mid.toFixed(2));
  return Number((kc.mid + (kc.end - kc.mid) * (pct - midEnd) / (100 - midEnd)).toFixed(2));
}

export function phaseIndex(cropId: CropId, progressPct: number): number {
  return getAgronomy(cropId).phases.reduce(
    (index, phase, current) => phase.fromPct <= progressPct ? current : index,
    0,
  );
}

export function applyCropDay(field: FieldV40, day: WeatherDay): { field: FieldV40; frostHit: boolean } {
  const next = structuredClone(field);
  if (next.stage !== 'GROWING' || !next.cropId || !next.growth) {
    next.waterMm = applyDailyWater(next.waterMm, day);
    next.moisturePct = moisturePctFromWater(next.waterMm);
    return { field: next, frostHit: false };
  }
  const crop = getAgronomy(next.cropId);
  const etc = kcAt(next.cropId, next.progressPct) * day.et0Mm;
  const taw = assumptions.soilWaterCapacityMm;
  const stressLimit = (1 - crop.depletionFraction) * taw;
  const ks = stressLimit <= 0 ? 1 : Math.max(0, Math.min(1, next.waterMm / stressLimit));
  const eta = ks * etc;
  next.waterMm = Number(Math.max(0, Math.min(taw, next.waterMm + day.rainMm - eta)).toFixed(2));
  next.moisturePct = moisturePctFromWater(next.waterMm);
  next.growth.sumEtcMm = Number((next.growth.sumEtcMm + etc).toFixed(3));
  next.growth.sumEtaMm = Number((next.growth.sumEtaMm + eta).toFixed(3));
  const frostHit = day.tMinC <= crop.frostDamageBelowC;
  if (frostHit) {
    next.growth.frostLossPct = Math.min(
      assumptions.frostLossCapPct,
      next.growth.frostLossPct + assumptions.frostLossPctPerDay,
    );
  }
  if (!next.growth.weedsControlled && next.progressPct > crop.weedWindowPct[1]) {
    next.growth.weedWindowMissed = true;
  }
  return { field: next, frostHit };
}

export function waterFactor(growth: CropGrowth, cropId: CropId): number {
  if (growth.sumEtcMm === 0) return 1;
  const ratio = growth.sumEtaMm / growth.sumEtcMm;
  return Math.max(assumptions.waterYieldFloor, Math.min(1, 1 - getAgronomy(cropId).ky * (1 - ratio)));
}

export function yieldFactors(field: FieldV40): CycleReport['factors'] {
  if (!field.cropId || !field.growth) return { water: 1, nutrients: 1, weeds: 1, frost: 1, late: 1 };
  return {
    water: waterFactor(field.growth, field.cropId),
    nutrients: nutrientFactor(field, field.cropId),
    weeds: field.growth.weedsControlled ? 1 : 1 - assumptions.weedYieldLossPct / 100,
    frost: 1 - field.growth.frostLossPct / 100,
    late: 1 - field.growth.lateLossPct / 100,
    ...((field.riskLossPct ?? 0) > 0 ? { risks: 1 - field.riskLossPct! / 100 } : {}),
  };
}

export function expectedYieldT(field: FieldV40): number {
  if (!field.cropId) return 0;
  const factors = yieldFactors(field);
  const reference = getAgronomy(field.cropId).referenceYieldTPerHa;
  return Number((field.areaHa * reference * Object.values(factors).reduce((product, factor) => product * factor, 1)).toFixed(3));
}
