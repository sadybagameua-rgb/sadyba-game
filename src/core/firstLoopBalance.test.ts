import { describe, expect, it } from 'vitest';
import { getCrop, getInput, getOperation } from '../data/catalog';
import { assumptions } from './config';
import { fertilizerPlan, herbicideNeedL, seedNeedKg, soilSupply } from './agronomy';
import { executeV40FieldOperation, executeV40Sale, executeV40SetupCommand } from './engineV40';
import { createInitialStateV40 } from './initialStateV40';
import { anchorPrice } from './market';
import { quoteOperation } from './operations';
import { fieldRentUah } from './lease';
import { startOblastIds } from './data/fieldCatalog/catalogState';
import type { CommandV40, CropId, InputId, OperationId, WorldStateV40 } from './types';
import { advanceOfflineTimeV40 } from '../ui/gameClock';
import { advanceDays } from '../testUtils/testClock';
import { selectCropForecast } from '../ui/selectors/cropForecast';

function withMarketPrices(state: WorldStateV40, date: string): WorldStateV40 {
  return {
    ...state,
    market: {
      ...state.market,
      prices: {
        ...state.market.prices,
        'C-03': anchorPrice('C-03', date),
        'C-08': anchorPrice('C-08', date),
        'SKU-55': anchorPrice('SKU-55', date),
      },
    },
  };
}

function fullCareState(oblastId: typeof startOblastIds[number], seed = 20260301): WorldStateV40 {
  const state = createInitialStateV40(seed, oblastId);
  const field = state.fields[0]!;
  field.tenure = 'LEASED';
  field.leaseUntilMinute = assumptions.parcelRentTermGameMinutes;
  field.soilAnalyzed = true;
  field.npk = soilSupply(seed, field.fieldId);
  field.cycle.costs.RENT = fieldRentUah(field);
  field.cycle.costs.SOIL = assumptions.soilAnalysisCostUah;
  return state;
}

function issueSetup(state: WorldStateV40, command: Extract<CommandV40, {
  commandType: 'BUY_INPUT' | 'RENT_FIELD' | 'ANALYZE_SOIL' | 'ADVISER_SET' | 'ADVISER_TIP_SEEN'
}>): WorldStateV40 {
  const result = executeV40SetupCommand(state, command);
  if (!result.ok) throw new Error(`BALANCE_SCENARIO_FAILED:${result.code}`);
  return result.state;
}

function issueOperation(state: WorldStateV40, operation: OperationId, cropId: CropId): WorldStateV40 {
  const field = state.fields[0]!;
  const quote = quoteOperation(state, field.fieldId, operation, 'CONTRACTOR', cropId);
  if (!quote.ok) throw new Error(`BALANCE_OPERATION_BLOCKED:${operation}:${quote.code}`);
  const common = {
    commandKey: `balance-${operation}-${state.gameMinute}-${state.processedCommandKeys.length}`,
    issuedAtGameMinute: state.gameMinute,
  };
  const command: Extract<CommandV40, { commandType: 'TILL_FIELD' | 'FERTILIZE_FIELD'
    | 'SPRAY_FIELD' | 'SOW_CROP' | 'HARVEST_FIELD' }> = operation === 'TILL'
    ? { ...common, commandType: 'TILL_FIELD', payload: { fieldId: field.fieldId, executor: 'CONTRACTOR' } }
    : operation === 'FERTILIZE'
      ? { ...common, commandType: 'FERTILIZE_FIELD', payload: { fieldId: field.fieldId, executor: 'CONTRACTOR', cropId } }
      : operation === 'SPRAY'
        ? { ...common, commandType: 'SPRAY_FIELD', payload: { fieldId: field.fieldId, executor: 'CONTRACTOR' } }
        : operation === 'SOW'
          ? { ...common, commandType: 'SOW_CROP', payload: { fieldId: field.fieldId, executor: 'CONTRACTOR', cropId } }
          : { ...common, commandType: 'HARVEST_FIELD', payload: { fieldId: field.fieldId, executor: 'CONTRACTOR' } };
  const result = executeV40FieldOperation(state, command);
  if (!result.ok) throw new Error(`BALANCE_OPERATION_FAILED:${operation}:${result.code}`);
  return result.state;
}

function advanceDaysV40(state: WorldStateV40, days: number, offline: boolean): WorldStateV40 {
  if (!offline) return advanceDays(state, days);
  let next = state;
  let remaining = days;
  while (remaining > 0) {
    const chunk = Math.min(remaining, 14);
    const lastRealTimestamp = next.lastRealTimestamp || 1_000;
    const result = advanceOfflineTimeV40(
      { ...next, lastRealTimestamp },
      lastRealTimestamp + chunk * 3_600_000,
    );
    if (result.error || result.minutes !== chunk * 1440) {
      throw new Error(`OFFLINE_BALANCE_CLOCK_FAILED:${result.error ?? result.minutes}`);
    }
    next = result.state;
    remaining -= chunk;
  }
  return next;
}

function runCompleteLoop(offline: boolean): { state: WorldStateV40; playerDecisions: number } {
  let state = createInitialStateV40(20260301, 'UA-32');
  const startingBalance = state.balance.UAH;
  let playerDecisions = 0;
  const setup = <T extends Extract<CommandV40, {
    commandType: 'BUY_INPUT' | 'RENT_FIELD' | 'ANALYZE_SOIL' | 'ADVISER_SET' | 'ADVISER_TIP_SEEN'
  }>>(command: Omit<T, 'commandKey' | 'issuedAtGameMinute'>) => {
    const fullCommand = {
      ...command,
      commandKey: `loop-${state.gameMinute}-${playerDecisions}`,
      issuedAtGameMinute: state.gameMinute,
    } as T;
    state = issueSetup(state, fullCommand);
    playerDecisions += 1;
  };
  const advance = (days: number) => { state = advanceDaysV40(state, days, offline); };
  const run = (operation: OperationId, cropId: CropId) => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const field = state.fields[0]!;
      const quote = quoteOperation(state, field.fieldId, operation, 'CONTRACTOR', cropId);
      if (quote.ok) {
        state = issueOperation(state, operation, cropId);
        playerDecisions += 1;
        advance(1);
        return;
      }
      if (quote.code !== 'WEATHER_BLOCKED') {
        throw new Error(`BALANCE_OPERATION_BLOCKED:${operation}:${quote.code}`);
      }
      advance(1);
    }
    throw new Error(`BALANCE_WEATHER_DID_NOT_CLEAR:${operation}`);
  };

  setup({ commandType: 'RENT_FIELD', payload: { fieldId: 'FIELD-01' } });
  setup({ commandType: 'ANALYZE_SOIL', payload: { fieldId: 'FIELD-01' } });
  advance(1);
  const field = state.fields[0]!;
  const cropId: CropId = 'C-08';
  const seed: InputId = 'SKU-05';
  const seedItem = getInput(seed);
  const seedQuantity = Math.ceil(seedNeedKg(field, cropId) / seedItem.packUnits) * seedItem.packUnits;
  setup({ commandType: 'BUY_INPUT', payload: { inputId: seed, quantity: seedQuantity } });
  for (const item of fertilizerPlan(field, cropId)) {
    setup({ commandType: 'BUY_INPUT', payload: { inputId: item.inputId, quantity: item.buyKg } });
  }
  const herbicide = getInput('HERB-01');
  const herbicideQuantity = Math.ceil(herbicideNeedL(field) / herbicide.packUnits) * herbicide.packUnits;
  setup({ commandType: 'BUY_INPUT', payload: { inputId: 'HERB-01', quantity: herbicideQuantity } });
  run('TILL', cropId);
  run('FERTILIZE', cropId);
  advance(1);
  while (state.calendarDate.slice(5) < getCrop(cropId).sowingWindow.start) advance(1);
  run('SOW', cropId);
  advance(1);
  while (state.fields[0]!.progressPct < 5) advance(1);
  run('SPRAY', cropId);
  while (state.fields[0]!.stage !== 'READY') advance(1);
  run('HARVEST', cropId);
  advance(1);
  const batch = state.batches.find((item) => item.cycleRef === 'FIELD-01#1');
  if (!batch) throw new Error('BALANCE_HARVEST_BATCH_MISSING');
  const sold = executeV40Sale(state, {
    commandKey: `loop-sale-${state.gameMinute}`,
    commandType: 'SELL_BATCH',
    payload: { batchId: batch.batchId, quantityTons: batch.quantityTons },
    issuedAtGameMinute: state.gameMinute,
  });
  if (!sold.ok) throw new Error(`BALANCE_SALE_FAILED:${sold.code}`);
  state = sold.state;
  playerDecisions += 1;

  const ledgerBalance = Number((startingBalance + state.ledger.reduce((balance, entry) =>
    balance + (entry.kind === 'INCOME' ? entry.amount : -entry.amount), 0)).toFixed(2));
  expect(Number(state.balance.UAH.toFixed(2))).toBe(ledgerBalance);
  return { state, playerDecisions };
}

describe('економічний баланс першого циклу', () => {
  it.each(startOblastIds)('%s залишає прибуток на сої з повним доглядом', (oblastId) => {
    const state = fullCareState(oblastId);
    const forecast = selectCropForecast(state, 'FIELD-01', 'C-08');
    expect(forecast.costsUah).toBeGreaterThanOrEqual(250_000);
    expect(forecast.profitUah).toBeGreaterThan(0);
  });

  it('утримує очікуваний баланс культур у UA-32 та UA-51', () => {
    const kyiv = withMarketPrices(fullCareState('UA-32'), '2026-09-08');
    const soy = selectCropForecast(kyiv, 'FIELD-01', 'C-08');
    expect(soy.profitUah).toBeGreaterThanOrEqual(150_000);
    expect(soy.profitUah).toBeLessThanOrEqual(300_000);

    const withoutAnalysis = createInitialStateV40(20260301, 'UA-32');
    const field = withoutAnalysis.fields[0]!;
    field.tenure = 'LEASED';
    field.leaseUntilMinute = assumptions.parcelRentTermGameMinutes;
    field.cycle.costs.RENT = fieldRentUah(field);
    const noAnalysis = selectCropForecast(withoutAnalysis, 'FIELD-01', 'C-08');
    const analysisLine = noAnalysis.lines.find((line) => line.category === 'SOIL');
    const actualNoAnalysisProfit = noAnalysis.profitUah + (analysisLine?.amountUah ?? 0);
    const analyzedFertilizer = soy.lines.filter((line) => line.category === 'FERTILIZER')
      .reduce((sum, line) => sum + line.amountUah, 0);
    const noAnalysisFertilizer = noAnalysis.lines.filter((line) => line.category === 'FERTILIZER')
      .reduce((sum, line) => sum + line.amountUah, 0);
    expect(soy.profitUah - actualNoAnalysisProfit)
      .toBeCloseTo(noAnalysisFertilizer - analyzedFertilizer - assumptions.soilAnalysisCostUah, 2);

    expect(selectCropForecast(kyiv, 'FIELD-01', 'C-03').profitUah).toBeLessThan(0);
    expect(selectCropForecast(fullCareState('UA-51'), 'FIELD-01', 'C-03').profitUah).toBeGreaterThan(0);
  });

  it('accounts for untreated weeds and a 0.6 water yield factor', () => {
    const forecast = selectCropForecast(fullCareState('UA-32'), 'FIELD-01', 'C-08');
    const herbicideCost = forecast.lines.filter((line) => line.category === 'HERBICIDE')
      .reduce((sum, line) => sum + line.amountUah, 0);
    const sprayService = forecast.lines.find((line) => line.category === 'SERVICES'
      && line.label === getOperation('SPRAY').name)?.amountUah ?? 0;
    const noHerbicideProfit = Number((forecast.revenueUah * 0.75
      - (forecast.costsUah - herbicideCost - sprayService)).toFixed(2));
    expect(forecast.profitUah - noHerbicideProfit)
      .toBeCloseTo(Number((forecast.revenueUah * 0.25 - herbicideCost - sprayService).toFixed(2)), 2);
    expect(Number((forecast.revenueUah * 0.6 - forecast.costsUah).toFixed(2))).toBeLessThan(0);
  });

  it('проганяє повний цикл онлайн і офлайн з тим самим балансом', () => {
    const online = runCompleteLoop(false);
    const offline = runCompleteLoop(true);
    expect(online.state.cycleHistory[0]?.revenueUah).toBeGreaterThan(0);
    expect(online.playerDecisions).toBeLessThanOrEqual(15);
    expect(offline.state.cycleHistory).toEqual(online.state.cycleHistory);
    expect(offline.state.balance).toEqual(online.state.balance);
  });
});
