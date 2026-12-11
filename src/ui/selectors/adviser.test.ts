import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createStartField } from '../../core/fields';
import type { WorldStateV40 } from '../../core/types';
import { selectAdviserTip } from './adviser';

function state(enabled = true): WorldStateV40 {
  const old = createInitialState();
  return {
    ...old,
    fields: [createStartField('UA-32')],
    activeTasks: [],
    inputs: {},
    cycleHistory: [],
    adviser: { enabled, seenTipIds: [] },
    batches: [],
  } as unknown as WorldStateV40;
}

describe('поради агронома', () => {
  it('показує першу актуальну пораду, доки її не закрили', () => {
    const current = state();
    expect(selectAdviserTip(current, 'RENT')?.id).toBe('welcome');
    current.adviser.seenTipIds.push('welcome');
    expect(selectAdviserTip(current, 'RENT')).toBeNull();
  });

  it('не показує бульбашку, коли радника вимкнено', () => {
    expect(selectAdviserTip(state(false), 'RENT')).toBeNull();
  });
});
