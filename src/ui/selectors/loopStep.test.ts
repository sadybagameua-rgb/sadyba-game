import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import {
  executeV40FieldOperation, executeV40Sale, executeV40SetupCommand,
} from '../../core/engineV40';
import type { CommandV40 } from '../../core/types';
import { stateAtStep } from '../../testUtils/loopFixture';
import { selectLoopStep, type LoopStepId } from './loopStep';
import { renderLoopStepCard } from '../panels/hospodarstvo/renderLoopStep';

function executePrimary(state: ReturnType<typeof stateAtStep>['state'], command: CommandV40): boolean {
  if (command.commandType === 'BUY_INPUT' || command.commandType === 'RENT_FIELD'
    || command.commandType === 'ANALYZE_SOIL' || command.commandType === 'ADVISER_SET'
    || command.commandType === 'ADVISER_TIP_SEEN') {
    return executeV40SetupCommand(state, command).ok;
  }
  if (command.commandType === 'TILL_FIELD' || command.commandType === 'FERTILIZE_FIELD'
    || command.commandType === 'SPRAY_FIELD' || command.commandType === 'SOW_CROP'
    || command.commandType === 'HARVEST_FIELD') {
    return executeV40FieldOperation(state, command).ok;
  }
  if (command.commandType === 'SELL_BATCH') return executeV40Sale(state, command).ok;
  return false;
}

describe('картка кроку петлі', () => {
  it('показує прогрес, одну основну дію й інформацію про наступну подію', () => {
    const view = selectLoopStep(createInitialStateV40(), 'C-08');
    const html = renderLoopStepCard(view, 'C-08');
    expect(html).toContain(`<span class="step-word">Крок </span>${view.index}/12`);
    expect(html).toContain(`aria-valuenow="${view.index}"`);
    expect(html.match(/data-action="goal"/g)).toHaveLength(1);
    expect(html).not.toContain('⏩');
    expect(html).not.toContain('data-skip');
  });

  it('creates an engine-accepted command for the first step', () => {
    const current = createInitialStateV40();
    const view = selectLoopStep(current, 'C-08');
    expect(view.id).toBe('RENT');
    const command = view.primary.command;
    expect(command?.commandType).toBe('RENT_FIELD');
    if (!command || command.commandType !== 'RENT_FIELD') throw new Error('RENT_COMMAND_MISSING');
    const result = executeV40SetupCommand(current, command);
    expect(result.ok).toBe(view.primary.enabled);
  });

  it('shows the sowing window as information without a time-advance action', () => {
    const current = createInitialStateV40();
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
    const current = createInitialStateV40();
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

  it('показує обприскування як наступну подію перед відкриттям вікна бур’янів', () => {
    const fixture = stateAtStep('GROW');
    const field = fixture.state.fields[0]!;
    field.progressPct = 0;
    field.growth!.weedsControlled = false;
    const view = selectLoopStep(fixture.state, fixture.cropId, field.fieldId, fixture.cropChoiceConfirmed);

    expect(view.id).toBe('GROW');
    expect(view.detail).toContain('вода');
    expect(view.nextEvent?.text).toContain('Вікно обприскування');
    expect(view.primary.enabled).toBe(false);
  });

  it('приховує довгий detail у peek, залишаючи його в розгорнутій картці', () => {
    const fixture = stateAtStep('GROW');
    const view = selectLoopStep(fixture.state, fixture.cropId, 'FIELD-01', fixture.cropChoiceConfirmed);
    expect(renderLoopStepCard(view, fixture.cropId, false)).not.toContain('вода');
    expect(renderLoopStepCard(view, fixture.cropId)).toContain('вода');
  });

  it('не показує часткову закупівельну команду, якщо всього плану не можна оплатити', () => {
    const fixture = stateAtStep('INPUTS');
    fixture.state.balance.UAH = 1_000;
    const view = selectLoopStep(fixture.state, fixture.cropId, 'FIELD-01', fixture.cropChoiceConfirmed);
    expect(view.primary.enabled).toBe(false);
    expect(view.primary.command).toBeUndefined();
    expect(view.primary.commands).toBeUndefined();
  });

  it('показує обсяг продажу з комою, не округлюючи кількість у команді', () => {
    const fixture = stateAtStep('SELL');
    fixture.state.batches[0]!.quantityTons = 50.414;
    const view = selectLoopStep(fixture.state, fixture.cropId, 'FIELD-01', fixture.cropChoiceConfirmed);
    expect(view.primary.label).toBe('Продати 50,414 т');
    expect(view.primary.command).toMatchObject({ commandType: 'SELL_BATCH', payload: { quantityTons: 50.414 } });
  });

  it('після вибору культури переходить від підсумку до робіт наступного циклу', () => {
    const fixture = stateAtStep('REVIEW');
    fixture.state.adviser.seenTipIds.push('cycle-summary:FIELD-01#1');
    fixture.state.fields[0]!.plannedCropId = 'C-08';
    const view = selectLoopStep(fixture.state, 'C-08', 'FIELD-01', true);
    expect(view.id).not.toBe('REVIEW');
    expect(view.id).not.toBe('CROP');
  });

  it.each<LoopStepId>([
    'RENT', 'SOIL', 'CROP', 'INPUTS', 'TILL', 'FERTILIZE',
    'SOW', 'SPRAY', 'GROW', 'HARVEST', 'SELL', 'REVIEW',
  ])('має стан і команду, узгоджені з рушієм для кроку %s', (stepId) => {
    const fixture = stateAtStep(stepId);
    const view = selectLoopStep(
      fixture.state, fixture.cropId, 'FIELD-01', fixture.cropChoiceConfirmed,
    );
    expect(view.id).toBe(stepId);
    expect(view.index).toBe(['RENT', 'SOIL', 'CROP', 'INPUTS', 'TILL', 'FERTILIZE',
      'SOW', 'SPRAY', 'GROW', 'HARVEST', 'SELL', 'REVIEW'].indexOf(stepId) + 1);
    expect(view.total).toBe(12);
    if (view.primary.command) {
      expect(executePrimary(fixture.state, view.primary.command)).toBe(view.primary.enabled);
    }
  });
});
