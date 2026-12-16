import { describe, expect, it } from 'vitest';
import { refusalMessages } from '../messageForCode';
import { renderButton } from '../components/Button';
import { explainRefusal, refusalNextSteps } from './action';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { quoteOperation } from '../../core/operations';
import { isRainBlocked, weatherForDate } from '../../core/weather';

describe('пояснення недоступних дій', () => {
  it('не призначає зайняту машину другому полю і пропонує наступний крок', () => {
    const state = createInitialStateV40();
    const first = state.fields[0]!;
    first.tenure = 'LEASED';
    first.moisturePct = 32;
    const second = { ...structuredClone(first), fieldId: 'FIELD-02' };
    state.fields.push(second);
    const date = Array.from({ length: 31 }, (_, index) => `2026-03-${String(index + 1).padStart(2, '0')}`)
      .find((day) => !isRainBlocked(weatherForDate(state.seed, second.oblastId, day)));
    if (!date) throw new Error('NO_DRY_DAY');
    state.calendarDate = date;
    state.machines = [
      { unitId: 'TRACTOR-1', modelId: 'M-03', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
      { unitId: 'IMPLEMENT-1', modelId: 'M-14', conditionPct: 100, engineHours: 0, hoursSinceTo250: 0 },
    ];
    state.activeTasks.push({ taskId: 'first-work', kind: 'TILL', targetFieldId: first.fieldId, executor: 'OWN',
      durationMinutes: 60, remainingMinutes: 30, machineUnitIds: ['TRACTOR-1', 'IMPLEMENT-1'] });
    const quote = quoteOperation(state, second.fieldId, 'TILL', 'OWN');
    expect(quote.code).toBe('MACHINE_BUSY');
    const refusal = explainRefusal(quote.code!, state, second.fieldId);
    expect(refusal.reason).toContain('оберіть підрядника');
    expect(refusal.nextStep?.route).toBe('#/polya');
  });

  it.each(Object.keys(refusalMessages))('має явний запис і людську причину для %s', (code) => {
    expect(Object.hasOwn(refusalNextSteps, code)).toBe(true);
    const action = explainRefusal(code);
    expect(action.enabled).toBe(false);
    expect(action.reason).toBeTruthy();
    expect(action.reason).not.toMatch(/\b[A-Z][A-Z_]{5,}\b|undefined|NaN/);
  });

  it('зв’язує кнопку з видимою причиною та наступним кроком', () => {
    const html = renderButton({ content: 'Придбати', availability: explainRefusal('INSUFFICIENT_FUNDS'), reasonId: 'buy-reason' });
    expect(html).toContain('disabled aria-disabled="true" aria-describedby="buy-reason"');
    expect(html).toContain('id="buy-reason"');
    expect(html).toContain('href="#/bazar"');
    expect(() => renderButton({ content: 'Придбати', availability: explainRefusal('INSUFFICIENT_FUNDS') })).toThrow('DISABLED_ACTION_DESCRIPTION_REQUIRED');
  });
});
