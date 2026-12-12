import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectAdviserTip } from './adviser';

function state(enabled = true) {
  const current = createInitialStateV40();
  current.adviser.enabled = enabled;
  return current;
}

describe('поради агронома', () => {
  it.each(['C-03', 'C-08'] as const)('після сівби %s пояснює друге поле коротко й чесно', (cropId) => {
    const current = state();
    current.calendarDate = '2026-06-01';
    const field = current.fields[0]!;
    field.tenure = 'LEASED';
    field.cropId = cropId;
    field.stage = 'GROWING';
    const tip = selectAdviserTip(current, 'GROW');
    expect(tip?.id).toBe('second-field');
    expect(tip?.text.length).toBeLessThanOrEqual(140);
    expect(tip?.text).toContain('на наступну весну');
    expect(tip?.actionAttr).toBe('data-todo-target="goal:second-field"');
  });

  it('показує першу актуальну пораду, доки її не закрили', () => {
    const current = state();
    expect(selectAdviserTip(current, 'RENT')?.id).toBe('welcome');
    current.adviser.seenTipIds.push('welcome');
    expect(selectAdviserTip(current, 'RENT')).toBeNull();
  });

  it('не показує бульбашку, коли радника вимкнено', () => {
    expect(selectAdviserTip(state(false), 'RENT')).toBeNull();
  });

  it('показує наступну пораду лише після відповідного етапу', () => {
    const current = state();
    const field = current.fields[0]!;
    field.tenure = 'LEASED';
    field.soilAnalyzed = false;
    expect(selectAdviserTip(current, 'SOIL')?.id).toBe('soil');

    field.soilAnalyzed = true;
    expect(selectAdviserTip(current, 'CROP')?.id).toBe('crop');
  });

  it('не повертає закриту пораду, але знаходить наступну актуальну', () => {
    const current = state();
    const field = current.fields[0]!;
    field.tenure = 'LEASED';
    field.soilAnalyzed = true;
    field.tilled = true;
    current.adviser.seenTipIds.push('crop');
    current.eventLog.push('Соя страждає від посухи.');
    expect(selectAdviserTip(current, 'CROP')?.id).toBe('drought');
    current.adviser.seenTipIds.push('drought');
    expect(selectAdviserTip(current, 'CROP')).toBeNull();
  });
});
