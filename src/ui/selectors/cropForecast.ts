import { getAgronomy, getCrop, getInput, getOperation } from '../../data/catalog';
import { fieldOblasts } from '../../data/fields/schema';
import { assumptions } from '../../core/config';
import { anchorPrice } from '../../core/market';
import { fertilizerPlan, herbicideNeedL, nutrientFactor, seedNeedKg, expectedYieldT } from '../../core/agronomy';
import { quoteOperation } from '../../core/operations';
import { getField, taskForField } from '../../core/fields';
import type { CostCategory, CropId, Executor, FieldV40, InputId, WorldStateV40 } from '../../core/types';
import { formatMoney } from '../format';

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
  const canStillSow = state.calendarDate.slice(5) <= crop.sowingWindow.end;
  const nextYear = !canStillSow && field.cropId === null;
  const sowingYear = Number(state.calendarDate.slice(0, 4)) + (nextYear ? 1 : 0);
  const sowingDate = nextYear || state.calendarDate.slice(5) < crop.sowingWindow.start
    ? `${sowingYear}-${crop.sowingWindow.start}` : state.calendarDate;
  const expectedHarvestDate = addDays(sowingDate,
    Math.ceil((cropId === 'C-03'
      ? assumptions.barleyGrowthDurationGameMinutes
      : assumptions.soybeanGrowthDurationGameMinutes) / 1440));
  const lines: ForecastLine[] = [];
  const addCost = (category: CostCategory, label: string, amount: number, note: string | null = null, source: string | null = null) => {
    if (amount > 0) lines.push({ category, label, amountUah: Math.ceil(amount), note, source });
  };
  const task = taskForField(state, field.fieldId);
  const activeKinds = new Set(task ? [task.kind] : []);
  const alreadySpent = new Set<CostCategory>();
  for (const [category, amount] of Object.entries(field.cycle.costs) as [CostCategory, number][]) {
    if (amount > 0) {
      addCost(category, 'Вже витрачено', amount);
      alreadySpent.add(category);
    }
  }
  if (!alreadySpent.has('RENT') && field.tenure !== 'OWNED') {
    addCost('RENT', 'Оренда поля', rateFor(field) * field.areaHa, null,
      fieldOblasts.find((item) => item.id === field.oblastId)?.rent.source ?? null);
  }
  const fertilizer = fertilizerPlan(field, cropId);
  if (!field.soilAnalyzed && !activeKinds.has('SOIL_ANALYSIS')) {
    addCost('SOIL', 'Аналіз ґрунту', 4_000, 'Зменшить витрати на добрива', 'ASSUMPTION: вартість аналізу');
  }
  const addInputCost = (inputId: InputId, required: number, category: CostCategory) => {
    const input = getInput(inputId);
    const stock = state.inputs[inputId];
    const fromStock = Math.min(required, stock.quantity);
    const stockCost = stock.quantity > 0 ? stock.valueUah * fromStock / stock.quantity : 0;
    const shortfall = Math.max(0, required - stock.quantity);
    const purchaseQuantity = shortfall > 0 ? Math.ceil(shortfall / input.packUnits) * input.packUnits : 0;
    addCost(category, input.name, stockCost + purchaseQuantity * input.priceUahPerUnit, null, input.source);
  };
  if (!field.cropId && !activeKinds.has('SOWING')) {
    addInputCost(crop.seedSku as InputId, seedNeedKg(field, cropId), 'SEED');
  }
  if (!activeKinds.has('FERTILIZE')) {
    for (const item of fertilizer) addInputCost(item.inputId, item.totalKg, 'FERTILIZER');
  }
  const needsSpray = !field.growth?.weedsControlled && !field.growth?.weedWindowMissed;
  if (needsSpray && !activeKinds.has('SPRAY')) {
    addInputCost('HERB-01', herbicideNeedL(field), 'HERBICIDE');
  }
  const futureOperations = [
    { id: 'TILL' as const, needed: !field.tilled && !field.cropId && !activeKinds.has('TILL') && !activeKinds.has('DISC') },
    { id: 'FERTILIZE' as const, needed: fertilizer.length > 0 && !activeKinds.has('FERTILIZE') },
    { id: 'SOW' as const, needed: !field.cropId && !activeKinds.has('SOWING') },
    { id: 'SPRAY' as const, needed: needsSpray && !activeKinds.has('SPRAY') },
    { id: 'HARVEST' as const, needed: !activeKinds.has('HARVEST') },
  ];
  for (const { id: operation, needed } of futureOperations) {
    if (!needed) continue;
    const quote = quoteOperation(state, field.fieldId, operation, executor, cropId);
    const amount = executor === 'CONTRACTOR'
      ? quote.feeUah
      : quote.fuelLiters * state.market.prices['SKU-55'];
    addCost(executor === 'OWN' ? 'FUEL' : 'SERVICES', getOperation(operation).name, amount,
      executor === 'OWN' ? 'Пальне за поточною ціною' : null);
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
  const tons = field.cropId === cropId && field.growth ? expectedYieldT(field)
    : Number((field.areaHa * getAgronomy(cropId).referenceYieldTPerHa * nutrientFactor(afterFertilizing, cropId)
      * (1 - (field.riskLossPct ?? 0) / 100)).toFixed(3));
  const yieldTPerHa = tons / field.areaHa;
  const priceUahPerT = anchorPrice(cropId, expectedHarvestDate);
  const revenueUah = Number((tons * priceUahPerT).toFixed(2));
  const costsUah = lines.reduce((sum, line) => sum + line.amountUah, 0);
  const profitUah = Number((revenueUah - costsUah).toFixed(2));
  const warnings = [
    ...(!canStillSow ? ['Вікно сівби минуло'] : []),
    ...(profitUah < 0 ? [`Прогноз у мінусі: оренда ${formatMoney(rateFor(field))}/га з’їдає маржу`] : []),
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

