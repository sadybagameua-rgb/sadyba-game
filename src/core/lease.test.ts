import { describe, expect, it } from 'vitest';
import { createInitialState } from './initialState';
import { createStartField } from './fields';
import { startFieldRentUah } from './lease';

describe('оренда домашнього поля', () => {
  it('використовує обласну річну ставку', () => {
    const state = createInitialState(20260301, 'UA-32');
    const field = createStartField('UA-32');
    expect(startFieldRentUah({ fields: [field] })).toBeGreaterThan(0);
    expect(state.catalog.startOblastId).toBe('UA-32');
  });
});
