import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import { createStartField } from '../../core/fields';
import type { WorldStateV40 } from '../../core/types';
import { selectLoopStep } from './loopStep';
import { renderLoopStepCard } from '../panels/sadyba/renderLoopStep';

function state(): WorldStateV40 {
  const old = createInitialState();
  return {
    ...old,
    fields: [createStartField('UA-32')],
    activeTasks: [],
    inputs: {},
    cycleHistory: [],
    adviser: { enabled: false, seenTipIds: [] },
  } as unknown as WorldStateV40;
}

describe('картка кроку петлі', () => {
  it('показує прогрес, одну основну дію й інформацію про наступну подію', () => {
    const view = selectLoopStep(state(), 'C-08');
    const html = renderLoopStepCard(view);
    expect(html).toContain(`Крок ${view.index}/12`);
    expect(html.match(/data-action="goal"/g)).toHaveLength(1);
    expect(html).not.toContain('⏩');
    expect(html).not.toContain('data-skip');
  });
});
