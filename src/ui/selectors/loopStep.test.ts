import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { executeV40SetupCommand } from '../../core/engineV40';
import type { WorldStateV40 } from '../../core/types';
import { selectLoopStep } from './loopStep';
import { renderLoopStepCard } from '../panels/sadyba/renderLoopStep';

function state(): WorldStateV40 {
  return createInitialStateV40();
}

describe('картка кроку петлі', () => {
  it('показує прогрес, одну основну дію й інформацію про наступну подію', () => {
    const view = selectLoopStep(state(), 'C-08');
    const html = renderLoopStepCard(view, 'C-08');
    expect(html).toContain(`Крок ${view.index}/12`);
    expect(html.match(/data-action="goal"/g)).toHaveLength(1);
    expect(html).not.toContain('⏩');
    expect(html).not.toContain('data-skip');
  });

  it('creates an engine-accepted command for the first step', () => {
    const current = state();
    const view = selectLoopStep(current, 'C-08');
    expect(view.id).toBe('RENT');
    const command = view.primary.command;
    expect(command?.commandType).toBe('RENT_FIELD');
    if (!command || command.commandType !== 'RENT_FIELD') throw new Error('RENT_COMMAND_MISSING');
    const result = executeV40SetupCommand(current, command);
    expect(result.ok).toBe(view.primary.enabled);
  });

  it('shows the sowing window as information without a time-advance action', () => {
    const current = state();
    const field = current.fields[0]!;
    field.tenure = 'LEASED';
    field.soilAnalyzed = true;
    field.tilled = true;
    field.npk = { n: 1000, p: 1000, k: 1000 };
    for (const stock of Object.values(current.inputs)) stock.quantity = 1_000_000;
    const view = selectLoopStep(current, 'C-08', field.fieldId, true);
    expect(view.id).toBe('SOW');
    expect(view.primary.enabled).toBe(false);
    expect(view.nextEvent?.text).toContain('Вікно сівби');
    expect(view.secondary.some((item) => item.attr.includes('advance'))).toBe(false);
  });

  it('shows the next growth phase as a non-action event hint', () => {
    const current = state();
    const field = current.fields[0]!;
    field.tenure = 'LEASED';
    field.soilAnalyzed = true;
    field.cropId = 'C-08';
    field.stage = 'GROWING';
    field.progressPct = 20;
    field.growthRemainingMinutes = 5000;
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0,
      lateLossPct: 0, weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    const view = selectLoopStep(current, 'C-08');
    expect(view.id).toBe('GROW');
    expect(view.nextEvent?.text).toContain('Фаза');
    expect(view.primary.enabled).toBe(false);
  });
});
