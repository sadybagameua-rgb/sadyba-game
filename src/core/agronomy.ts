import { getCrop, getInput } from '../data/catalog';
import { assumptions } from './config';
import { uniform01 } from './random';
import type { CropId, FieldV40, InputId } from './types';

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
