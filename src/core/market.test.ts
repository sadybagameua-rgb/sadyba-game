import { describe, expect, it } from 'vitest';
import { getMarketEntry } from '../data/catalog';
import { dateForGameMinute } from './calendar';
import { assumptions } from './config';
import { createInitialState } from './initialState';
import { legacySeedPrice, legacyWaterPrice } from './legacyPrices';
import { anchorPrice, applyMarketTrade, catchUpMarket, corridor, createInitialMarket, MARKET_IDS, marketPrice, seasonFactor, stepMarketDay } from './market';

const dateOf = (day: number) => dateForGameMinute(day * 1440);

describe('живий ринок', () => {
  it('плавно переводить ціну води, яєць і насіння ячменю зі старого збереження', () => {
    const state = createInitialState(42);
    state.legacyPriceTransition = { startGameMinute: state.gameMinute };
    const newEggPrice = state.market.prices['SKU-64'];

    expect(legacyWaterPrice(state, 20.36)).toBe(45);
    expect(marketPrice(state, 'SKU-64')).toBe(4200);
    expect(legacySeedPrice(state, 'C-03', 14700)).toBe(13800);

    state.gameMinute += 15 * 24 * 60;
    expect(legacyWaterPrice(state, 20.36)).toBe(32.68);
    expect(marketPrice(state, 'SKU-64')).toBe(Number(((4200 + newEggPrice) / 2).toFixed(2)));
    expect(legacySeedPrice(state, 'C-03', 14700)).toBe(14250);

    state.gameMinute += 15 * 24 * 60;
    expect(legacyWaterPrice(state, 20.36)).toBe(20.36);
    expect(marketPrice(state, 'SKU-64')).toBe(newEggPrice);
    expect(legacySeedPrice(state, 'C-03', 14700)).toBe(14700);
  });

  it('відтворює сезонність та опорні ціни на дату джерела', () => {
    const barley = getMarketEntry('C-03');
    expect(seasonFactor(null, dateOf(0))).toBe(1);
    expect(seasonFactor(barley.season, '2026-08-02')).toBeCloseTo(0.94);
    expect(seasonFactor(barley.season, '2027-01-31')).toBeCloseTo(1.06, 3);
    expect(seasonFactor(getMarketEntry('C-08').season, '2026-09-23')).toBeCloseTo(0.94);
    expect(anchorPrice('C-03', barley.asOf)).toBe(6700);
    expect(anchorPrice('C-08', '2026-11-30')).toBe(16997);
    expect(anchorPrice('SKU-55', dateOf(0))).toBe(92.91);
    const market = createInitialMarket();
    expect(market.history['SKU-55']).toEqual([92.91]);
    expect(market.prices['C-03']).toBe(Number(anchorPrice('C-03', dateOf(0)).toFixed(2)));
    for (let day = 0; day < 365; day += 1) {
      expect(seasonFactor(barley.season, dateOf(day))).toBeGreaterThanOrEqual(0.94);
      expect(seasonFactor(barley.season, dateOf(day))).toBeLessThanOrEqual(1.06);
    }
  });

  it('застосовує угоди чисто, перезаписує сьогоднішню точку й зменшує тиск', () => {
    const initial = createInitialMarket();
    const copy = structuredClone(initial);
    const bought = applyMarketTrade(initial, 'SKU-55', 2000, dateOf(0));
    expect(initial).toEqual(copy);
    expect(bought.pressure['SKU-55']).toBe(0.4);
    expect(bought.prices['SKU-55']).toBe(96.63);
    expect(bought.history['SKU-55']).toEqual([96.63]);
    const sold = applyMarketTrade(bought, 'C-03', -70, dateOf(0));
    expect(sold.pressure['C-03']).toBe(-0.14);
    expect(sold.prices['C-03']).toBeLessThan(initial.prices['C-03']);
    expect(stepMarketDay(sold, 1, 1, dateOf(1)).pressure['SKU-55']).toBeCloseTo(0.36);
  });

  it('відтворює доби без пропусків, не мутує вхід і зберігає коридор', () => {
    const initial = createInitialMarket();
    const copy = structuredClone(initial);
    expect(() => stepMarketDay(initial, 1, 2, dateOf(2))).toThrow('MARKET_DAY_SKIPPED');
    const first = catchUpMarket(initial, 1, 400, dateOf);
    expect(initial).toEqual(copy);
    expect(first).toEqual(catchUpMarket(initial, 1, 400, dateOf));
    expect(first.prices).not.toEqual(catchUpMarket(initial, 2, 400, dateOf).prices);
    expect(first.history['SKU-55']).toHaveLength(assumptions.marketHistoryDays);
    for (const id of MARKET_IDS) {
      expect(first.prices[id]).toBeGreaterThanOrEqual(corridor(id).min);
      expect(first.prices[id]).toBeLessThanOrEqual(corridor(id).max);
    }
    let stepped = initial;
    for (let day = 1; day <= 14; day += 1) stepped = stepMarketDay(stepped, 1, day, dateOf(day));
    expect(stepped).toEqual(catchUpMarket(initial, 1, 14, dateOf));
  });

  it('обмежує ціни навіть за тривалих екстремальних угод', () => {
    for (const seed of [1, 2, 3]) {
      let market = createInitialMarket();
      for (let day = 1; day <= 5000; day += 1) {
        market = stepMarketDay(market, seed, day, dateOf(day));
        if (day % 50 === 0) {
          for (const id of MARKET_IDS) {
            const sign = day % 100 === 0 ? -1 : 1;
            market = applyMarketTrade(market, id, sign * assumptions.marketPressureLimit * getMarketEntry(id).depthUnits, dateOf(day));
          }
        }
        for (const id of MARKET_IDS) {
          const { min, max } = corridor(id);
          expect(market.prices[id]).toBeGreaterThanOrEqual(min);
          expect(market.prices[id]).toBeLessThanOrEqual(max);
          expect(market.history[id].length).toBeLessThanOrEqual(assumptions.marketHistoryDays);
        }
      }
    }
  });

  it('не здешевлює поділ однієї купівлі на частини', () => {
    const initial = createInitialMarket();
    let split = initial;
    let cost = 0;
    for (let part = 0; part < 20; part += 1) {
      cost += Math.ceil(100 * split.prices['SKU-55']);
      split = applyMarketTrade(split, 'SKU-55', 100, dateOf(0));
    }
    expect(cost).toBeGreaterThanOrEqual(Math.ceil(2000 * initial.prices['SKU-55']));
  });

  it('повертається до опорних цін зі спостережуваною мінливістю пального', () => {
    let market = createInitialMarket();
    let fuelTotal = 0;
    let soyTotal = 0;
    let soyAnchorTotal = 0;
    const fuelChanges: number[] = [];
    for (let day = 1; day <= 3000; day += 1) {
      const previousFuel = market.prices['SKU-55'];
      market = stepMarketDay(market, 20260301, day, dateOf(day));
      fuelTotal += market.prices['SKU-55'];
      soyTotal += market.prices['C-08'];
      soyAnchorTotal += anchorPrice('C-08', dateOf(day));
      fuelChanges.push(Math.log(market.prices['SKU-55'] / previousFuel));
    }
    expect(Math.abs(fuelTotal / 3000 / 92.91 - 1)).toBeLessThan(0.08);
    expect(Math.abs(soyTotal / soyAnchorTotal - 1)).toBeLessThan(0.08);
    const mean = fuelChanges.reduce((sum, value) => sum + value, 0) / fuelChanges.length;
    const sigma = Math.sqrt(fuelChanges.reduce((sum, value) => sum + (value - mean) ** 2, 0) / fuelChanges.length);
    expect(sigma).toBeGreaterThanOrEqual(0.0045);
    expect(sigma).toBeLessThanOrEqual(0.0065);
  });
});
