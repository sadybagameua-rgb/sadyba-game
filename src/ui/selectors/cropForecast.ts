import { getAgronomy, getCrop, getInput, operationCatalog } from '../../data/catalog';
import { fieldOblasts } from '../../data/fields/schema';
import { anchorPrice } from '../../core/market';
import { fertilizerPlan, herbicideNeedL, nutrientFactor, seedNeedKg } from '../../core/agronomy';
import { quoteOperation } from '../../core/operations';
import { getField } from '../../core/fields';
import type { CostCategory, CropId, Executor, FieldV40, WorldStateV40 } from '../../core/types';

export interface ForecastLine {
  category: CostCategory | 'REVENUE';
  label: string;
  amountUah: number;
  note: string | null;
  source: string | null;
}

export interface CropForecast {
  cropId: CropId;
  fieldId: string;
  executor: Executor;
  sowingWindowText: string;
  canStillSow: boolean;
  expectedHarvestDate: string;
  yieldTPerHa: number;
  tons: number;
  priceUahPerT: number;
  priceNote: string;
  lines: ForecastLine[];
  costsUah: number;
  revenueUah: number;
  profitUah: number;
  marginPct: number;
  recommended: boolean;
  warnings: string[];
}

function addDays(date: string, days: number): string {
  const result = new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000);
  return result.toISOString().slice(0, 10);
}

function rateFor(field: FieldV40): number {
  return fieldOblasts.find((oblast) => oblast.id === field.oblastId)?.rent.value ?? 0;
}

function makeForecast(state: WorldStateV40, field: FieldV40, cropId: CropId, executor: Executor): CropForecast {
  const crop = getCrop(cropId);
  const daysUntilSowing = state.calendarDate.slice(5) < crop.sowingWindow.start
    ? Math.max(0, Math.ceil((Date.parse(`${state.calendarDate.slice(0, 4)}-${crop.sowingWindow.start}T00:00:00Z`)
      - Date.parse(`${state.calendarDate}T00:00:00Z`)) / 86_400_000))
    : 0;
  const sowingDate = addDays(state.calendarDate, daysUntilSowing);
  const expectedHarvestDate = addDays(sowingDate,
    cropId === 'C-03' ? 125 : 145);
  const canStillSow = state.calendarDate.slice(5) <= crop.sowingWindow.end;
  const lines: ForecastLine[] = [];
  const addCost = (category: CostCategory, label: string, amount: number, note: string | null = null, source: string | null = null) => {
    if (amount > 0) lines.push({ category, label, amountUah: Math.ceil(amount), note, source });
  };
  addCost('RENT', 'Оренда поля', field.cycle.costs.RENT || rateFor(field) * field.areaHa,
    field.cycle.costs.RENT ? 'Уже сплачено в цьому циклі' : null, fieldOblasts.find((item) => item.id === field.oblastId)?.rent.source ?? null);
  const fertilizer = fertilizerPlan(field, cropId);
  if (!field.soilAnalyzed) addCost('SOIL', 'Аналіз ґрунту', 4_000, 'Зменшить витрати на добрива', 'ASSUMPTION: вартість аналізу');
  const seedInput = getInput(crop.seedSku);
  const seedRequired = seedNeedKg(field, cropId);
  addCost('SEED', 'Насіння', Math.max(0, seedRequired - state.inputs[crop.seedSku as keyof typeof state.inputs].quantity) * seedInput.priceUahPerUnit, null, seedInput.source);
  for (const item of fertilizer) {
    const input = getInput(item.inputId);
    const available = state.inputs[item.inputId];
    addCost('FERTILIZER', input.name,
      Math.max(0, item.totalKg - available.quantity) * input.priceUahPerUnit, null, input.source);
  }
  const herbicide = getInput('HERB-01');
  addCost('HERBICIDE', herbicide.name, Math.max(0, herbicideNeedL(field) - state.inputs['HERB-01'].quantity) * herbicide.priceUahPerUnit, null, herbicide.source);
  for (const operation of operationCatalog) {
    const quote = quoteOperation(state, field.fieldId, operation.id, executor, cropId);
    const category: CostCategory = operation.id === 'FERTILIZE' || operation.id === 'SPRAY' || operation.id === 'SOW'
      || operation.id === 'TILL' || operation.id === 'HARVEST' ? 'SERVICES' : 'SERVICES';
    const amount = executor === 'CONTRACTOR'
      ? quote.feeUah
      : quote.fuelLiters * state.market.prices['SKU-55'];
    addCost(category, operation.name, amount, executor === 'OWN' ? 'Пальне за поточною ціною' : null, operation.source);
  }
  for (const category of Object.keys(field.cycle.costs) as CostCategory[]) {
    if (field.cycle.costs[category] > 0) addCost(category, 'Вже витрачено', field.cycle.costs[category]);
  }
  const norm = getCrop(cropId).npk;
  const afterFertilizing: FieldV40 = {
    ...field,
    appliedNpk: {
      n: Math.max(field.appliedNpk.n, norm.n - field.npk.n),
      p: Math.max(field.appliedNpk.p, norm.p - field.npk.p),
      k: Math.max(field.appliedNpk.k, norm.k - field.npk.k),
    },
  };
  const yieldTPerHa = getAgronomy(cropId).referenceYieldTPerHa * nutrientFactor(afterFertilizing, cropId);
  const tons = Number((field.areaHa * yieldTPerHa).toFixed(3));
  const priceUahPerT = anchorPrice(cropId, expectedHarvestDate);
  const revenueUah = Number((tons * priceUahPerT).toFixed(2));
  const costsUah = lines.reduce((sum, line) => sum + line.amountUah, 0);
  const profitUah = Number((revenueUah - costsUah).toFixed(2));
  const warnings = [
    ...(!canStillSow ? ['Вікно сівби минуло'] : []),
    ...(profitUah < 0 ? [`Прогноз у мінусі: оренда ${rateFor(field)} грн/га з’їдає маржу`] : []),
    'Без гербіциду −25 %',
  ];
  return {
    cropId, fieldId: field.fieldId, executor,
    sowingWindowText: `${crop.sowingWindow.start} — ${crop.sowingWindow.end}`,
    canStillSow, expectedHarvestDate, yieldTPerHa: Number(yieldTPerHa.toFixed(3)), tons, priceUahPerT,
    priceNote: 'За сезонною опорною ціною, без коливань ринку',
    lines, costsUah, revenueUah, profitUah,
    marginPct: costsUah > 0 ? Number((100 * profitUah / costsUah).toFixed(1)) : 0,
    recommended: false, warnings,
  };
}

export function selectCropForecast(
  state: WorldStateV40,
  fieldId: string,
  cropId: CropId,
  executor: Executor = 'CONTRACTOR',
): CropForecast {
  return makeForecast(state, getField(state, fieldId), cropId, executor);
}

export function selectCropForecasts(state: WorldStateV40, fieldId: string): CropForecast[] {
  const field = getField(state, fieldId);
  const forecasts = (['C-03', 'C-08'] as const).map((cropId) => makeForecast(state, field, cropId, 'CONTRACTOR'));
  const recommended = forecasts.filter((item) => item.canStillSow)
    .sort((a, b) => b.profitUah - a.profitUah)[0]?.cropId;
  return forecasts.map((forecast) => ({ ...forecast, recommended: forecast.cropId === recommended }));
}

