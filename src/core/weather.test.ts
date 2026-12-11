import { describe, expect, it } from 'vitest';
import { climateStations } from '../data/catalog';
import { fieldOblasts } from '../data/fields/schema';
import { createInitialState } from './initialState';
import { executeCommand } from './engine';
import { isRainBlocked, weatherForDate } from './weather';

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
  });
});
