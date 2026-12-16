import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from './initialStateV40';
import { migrateToV41, projectV41ForExecution, projectV41ToV39 } from './saveV41Migration';
import { quoteSale } from './sales';
import { executeV40Sale } from './engineV40';
import { executeV41Command, executeV41TimeCommand } from './engineV41';
import { marketPrice } from './market';
import { stepMarketSignals } from './marketSignals';
import { selectPriceChart } from '../ui/selectors/marketChart';
import { selectMarketTodo } from '../ui/selectors/todoSources';
import { serializeSaveV41, deserializeSaveV41 } from './save';

function stock() {
  const state = migrateToV41(createInitialStateV40());
  state.batches = [
    { batchId: 'new', skuCode: 'SKU-26', quantityTons: 4, reservedTons: 0, moisturePct: 12, qualityPct: 95,
      harvestedAtMinute: 0, expiresAtMinute: 180 * 1440, storageId: 'ST-LOCAL', cycleRef: null },
    { batchId: 'old', skuCode: 'SKU-26', quantityTons: 2, reservedTons: 0.5, moisturePct: 12, qualityPct: 95,
      harvestedAtMinute: -1440, expiresAtMinute: 180 * 1440, storageId: 'ST-LOCAL', cycleRef: null },
  ];
  return state;
}

describe('торгівля й цінові сигнали', () => {
  it('оцінює незмінно, продає найстарші вільні партії й збігається з реальною виручкою та тиском', () => {
    const current = stock();
    current.payrollArrearsUah = 100_000;
    const before = structuredClone(current);
    let state = projectV41ForExecution(current);
    const quote = quoteSale(state, 'C-08', 3.5);
    expect(current).toEqual(before);
    expect(quote.ok).toBe(true);
    expect(quote.commands.map((command) => command.payload)).toEqual([
      { batchId: 'old', quantityTons: 1.5 }, { batchId: 'new', quantityTons: 2 },
    ]);
    for (const command of quote.commands) {
      const result = executeV40Sale(state, command);
      expect(result.ok).toBe(true);
      state = result.state;
    }
    expect(state.ledger.filter((entry) => entry.kind === 'INCOME').reduce((sum, entry) => sum + entry.amount, 0))
      .toBeCloseTo(quote.revenueUah, 2);
    expect(marketPrice(state, 'C-08')).toBe(quote.priceAfterUahPerTon);
    expect(quote.priceAfterUahPerTon).toBeLessThan(marketPrice(current, 'C-08'));
    const chart = selectPriceChart({ ...projectV41ToV39(current), ledger: state.ledger }, 'C-08', 90);
    expect(chart.sales.map((sale) => sale.label)).toEqual(['Продано 1,5 т', 'Продано 2 т']);
  });

  it('відмовляє на завищену, нечислову й надто дробову кількість', () => {
    const state = projectV41ForExecution(stock());
    for (const quantity of [0, NaN, 5.6, 0.0001]) expect(quoteSale(state, 'C-08', quantity).ok).toBe(false);
    expect(quoteSale(state, 'C-08', 1).ok).toBe(true);
  });

  it('перевіряє сигнал щодоби, прибирає після спрацювання й залишає справу та один запис', () => {
    const current = stock();
    const set = executeV41Command(current, { commandKey: 'set', commandType: 'SET_PRICE_ALERT',
      payload: { marketId: 'C-03', targetUahPerTon: 1, direction: 'ABOVE' }, issuedAtGameMinute: 0 });
    const advance = executeV41TimeCommand(set.state, { commandKey: 'day', commandType: 'ADVANCE_TIME',
      payload: { minutes: 1440 }, issuedAtGameMinute: 0 });
    expect(advance.ok).toBe(true);
    expect(advance.state.priceAlerts).toEqual([]);
    expect(advance.state.eventLog.filter((line) => line.includes('Ціновий сигнал:'))).toHaveLength(1);
    expect(selectMarketTodo(advance.state).some((item) => item.id.startsWith('price-signal:'))).toBe(true);
    const next = executeV41TimeCommand(advance.state, { commandKey: 'next', commandType: 'ADVANCE_TIME',
      payload: { minutes: 1440 }, issuedAtGameMinute: 1440 });
    expect(next.state.eventLog.filter((line) => line.includes('Ціновий сигнал:'))).toHaveLength(1);
  });

  it('зберігає лінійне затухання новини між добами й нуль після завершення', () => {
    let state = stock();
    const base = marketPrice(state, 'C-08');
    state.marketShocks = [{ marketId: 'C-08', pct: 10, untilMinute: 2 * 1440 }];
    expect(marketPrice(state, 'C-08')).toBeCloseTo(base * 1.1, 2);
    state.gameMinute = 720;
    expect(marketPrice(state, 'C-08')).toBeCloseTo(base * 1.075, 2);
    state.gameMinute = 1440;
    state = stepMarketSignals(state, 720);
    expect(marketPrice(state, 'C-08')).toBeCloseTo(base * 1.05, 2);
    state.gameMinute = 2160;
    expect(marketPrice(state, 'C-08')).toBeCloseTo(base * 1.025, 2);
    state.gameMinute = 2880;
    expect(marketPrice(state, 'C-08')).toBe(base);
    expect(stepMarketSignals(state, 2160).marketShocks).toEqual([]);
  });

  it('зберігає базову історію під час продажу з ринковим шоком', () => {
    const state = stock();
    state.batches[1]!.harvestedAtMinute = 0;
    state.marketShocks = [{ marketId: 'C-08', pct: 10, untilMinute: 2 * 1440 }];
    const sale = executeV40Sale(projectV41ForExecution(state), {
      commandKey: 'shock-sale', commandType: 'SELL_BATCH',
      payload: { batchId: 'new', quantityTons: 1 }, issuedAtGameMinute: 0,
    });
    expect(sale.ok).toBe(true);
    expect(sale.state.market.history['C-08'].at(-1)).toBe(sale.state.market.prices['C-08']);
    expect(marketPrice(sale.state, 'C-08')).not.toBe(sale.state.market.prices['C-08']);
  });

  it('передає кількість продажу й товар через суворе збереження v41', async () => {
    const state = stock();
    state.ledger.push({ key: 'sale', minute: 0, kind: 'INCOME', currency: 'UAH', amount: 10_000,
      description: 'Продаж урожаю: Соя', marketId: 'C-08', quantityTons: 1 });
    state.balance.UAH += 10_000;
    state.processedCommandKeys.push('sale');
    state.batches[1]!.harvestedAtMinute = 0;
    const loaded = await deserializeSaveV41(await serializeSaveV41(state));
    expect(loaded?.ledger[0]).toMatchObject({ marketId: 'C-08', quantityTons: 1 });
  });
});
