import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectAdviserTip } from './adviser';

function state(enabled = true) {
  const current = createInitialStateV40();
  current.adviser.enabled = enabled;
  return current;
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
