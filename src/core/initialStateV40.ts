import type { OblastId } from '../data/fields/schema';
import { createStartField } from './fields';
import { createInitialState } from './initialState';
import { migrateToV40 } from './saveV40Migration';
import type { WorldStateV40 } from './types';

export function createInitialStateV40(seed = 20260301, startOblastId: OblastId = 'UA-32'): WorldStateV40 {
  const state = migrateToV40(createInitialState(seed, startOblastId));
  state.fields = [createStartField(startOblastId, seed)];
  state.adviser.enabled = true;
  return state;
}
