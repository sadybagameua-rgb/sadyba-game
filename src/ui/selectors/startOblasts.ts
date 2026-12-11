import counts from '../../data/fields/counts.json';
import { getClimate } from '../../data/catalog';
import { fieldOblasts } from '../../data/fields/schema';
import { createInitialState } from '../../core/initialState';
import { createStartField } from '../../core/fields';
import { selectCropForecasts } from './cropForecast';
import type { CropId, WorldStateV40 } from '../../core/types';

const collator = new Intl.Collator('uk');
const forecastCache = new Map<string, { cropId: CropId; name: string; profitUah: number }>();

export interface StartOblast {
  id: string;
  name: string;
  fieldCount: number;
  rentUahPerHaYear: number;
  rentLabel: string;
  annualPrecipMm: number;
  julyMeanC: number;
  bestCrop: { cropId: CropId; name: string; profitUah: number };
}

export function selectStartOblasts(seed = 20260301): StartOblast[] {
  return Object.entries(counts)
    .filter(([, value]) => value.totalFields > 0)
    .map(([id, value]) => {
      const oblast = fieldOblasts.find((item) => item.id === id);
      if (!oblast) throw new Error(`OBLAST_REFERENCE_MISSING:${id}`);
      const climate = getClimate(id);
      const cached = forecastCache.get(`${seed}:${id}`);
      let bestCrop = cached;
      if (!bestCrop) {
        const old = createInitialState(seed, id as never);
        const preview = {
          ...old,
          fields: [createStartField(id, seed)],
          activeTasks: [],
          inputs: Object.fromEntries(['SKU-02', 'SKU-05', 'FERT-AN', 'FERT-TSP', 'FERT-MOP', 'HERB-01']
            .map((inputId) => [inputId, { quantity: 0, valueUah: 0 }])),
          cycleHistory: [],
          adviser: { enabled: true, seenTipIds: [] },
        } as unknown as WorldStateV40;
        const best = selectCropForecasts(preview, 'FIELD-01')
          .sort((a, b) => b.profitUah - a.profitUah)[0]!;
        bestCrop = { cropId: best.cropId, name: best.cropId === 'C-08' ? 'соя' : 'ячмінь', profitUah: best.profitUah };
        forecastCache.set(`${seed}:${id}`, bestCrop);
      }
      const rentLabel = oblast.rent.assumption
        ? `довідкове, за сусідньою областю: ${oblast.rent.neighborName ?? 'невідомо'}`
        : 'S7, 11.2025';
      return {
        id, name: value.name, fieldCount: value.totalFields,
        rentUahPerHaYear: oblast.rent.value, rentLabel,
        annualPrecipMm: Math.round(climate.precipMm.reduce((sum, amount) => sum + amount, 0)),
        julyMeanC: Math.round((climate.tMaxC[6]! + climate.tMinC[6]!) / 2),
        bestCrop,
      };
    })
    .sort((a, b) => collator.compare(
      a.name.replace(/^(м\. |АР )/, ''),
      b.name.replace(/^(м\. |АР )/, ''),
    ));
}

export function shouldShowStartScreen({ hasSave, hasBackup, saveDisabled }: {
  hasSave: boolean;
  hasBackup: boolean;
  saveDisabled: boolean;
}): boolean {
  return !hasSave && !hasBackup && !saveDisabled;
}
