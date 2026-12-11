import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { formatTemperature, selectHomeWeather, selectOblastWeather } from './weather';

describe('погода на мапі', () => {
  it('використовує збережену домашню погоду та окремі обласні послідовності', () => {
    const state = createInitialState(42, 'UA-32');
    expect(selectOblastWeather(state, 'UA-32')).toEqual(selectHomeWeather(state));
    expect(selectOblastWeather(state, 'UA-51')).not.toEqual(selectHomeWeather(state));
    expect(formatTemperature(-0.4)).toBe('0 °C');
    expect(formatTemperature(-3)).toBe('−3 °C');
  });
});
