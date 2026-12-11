import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createStartField } from '../../core/fields';
import type { WorldStateV40 } from '../../core/types';
import { selectNextExpansion } from './nextExpansion';

describe('наступна ціль після циклу', () => {
  it('пропонує повторний цикл і власну техніку', () => {
    const old = createInitialState();
    const state = {
      ...old, fields: [createStartField('UA-32')], activeTasks: [], inputs: {},
      cycleHistory: [], adviser: { enabled: true, seenTipIds: [] },
    } as unknown as WorldStateV40;
    const options = selectNextExpansion(state);
    expect(options.some((item) => item.id === 'REPEAT_CYCLE')).toBe(true);
    expect(options.some((item) => item.id === 'OWN_EQUIPMENT')).toBe(true);
  });
});
