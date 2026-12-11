import { describe, expect, it } from 'vitest';
import { climateStations } from '../data/catalog';
import { fieldOblasts } from '../data/fields/schema';
import { createInitialState } from './initialState';
import { executeCommand } from './engine';
import { applyDailyWater, isRainBlocked, moisturePctFromWater, weatherForDate } from './weather';

describe('погода за областями', () => {
  it('покриває всі області каталогу та відтворює погоду за seed, областю і датою', () => {
    expect(new Set(climateStations.map((station) => station.oblastId)))
      .toEqual(new Set(fieldOblasts.map((oblast) => oblast.id)));
    const kyiv = weatherForDate(42, 'UA-32', '2026-07-10');
    expect(weatherForDate(42, 'UA-32', '2026-07-10')).toEqual(kyiv);
    expect(weatherForDate(42, 'UA-51', '2026-07-10')).not.toEqual(kyiv);
    expect(weatherForDate(43, 'UA-32', '2026-07-10')).not.toEqual(kyiv);
  });

  it('використовує обрану область під час добового оновлення', () => {
    const state = createInitialState(42, 'UA-51');
    const result = executeCommand(state, {
      commandKey: 'ДОБА', commandType: 'ADVANCE_TIME',
      payload: { minutes: 1440 }, issuedAtGameMinute: state.gameMinute,
    });
    expect(result.ok).toBe(true);
    expect(result.state.weather).toBe(isRainBlocked(weatherForDate(42, 'UA-51', '2026-03-02')) ? 'RAIN' : 'CLEAR');
    expect(result.state.weatherDay).toEqual(weatherForDate(42, 'UA-51', '2026-03-02'));
    expect(result.state.field.moisturePct).toBe(moisturePctFromWater(result.state.field.waterMm));
  });

  it('обмежує водний баланс ємністю та нулем', () => {
    expect(applyDailyWater(149, { tMaxC: 20, tMinC: 10, rainMm: 20, et0Mm: 2 })).toBe(146.25);
    expect(applyDailyWater(0, { tMaxC: 20, tMinC: 10, rainMm: 0, et0Mm: 10 })).toBe(0);
  });

  it('відводить зимовий надлишок, щоб у другому весняному вікні лишались дні для сівби', () => {
    let water = 48;
    let availableSowingDays = 0;
    for (let offset = 1; offset <= 415; offset++) {
      const date = new Date(Date.UTC(2026, 2, 1 + offset)).toISOString().slice(0, 10);
      const day = weatherForDate(42, 'UA-32', date);
      water = applyDailyWater(water, day);
      if (date >= '2027-03-05' && date <= '2027-04-20' && !isRainBlocked(day)
        && moisturePctFromWater(water) <= 85) availableSowingDays++;
    }
    expect(availableSowingDays).toBeGreaterThan(0);
  });
});
