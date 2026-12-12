import { describe, expect, it } from 'vitest';
import { refusalMessages } from '../messageForCode';
import { renderButton } from '../components/Button';
import { explainRefusal, refusalNextSteps } from './action';

describe('пояснення недоступних дій', () => {
  it.each(Object.keys(refusalMessages))('має явний запис і людську причину для %s', (code) => {
    expect(Object.hasOwn(refusalNextSteps, code)).toBe(true);
    const action = explainRefusal(code);
    expect(action.enabled).toBe(false);
    expect(action.reason).toBeTruthy();
    expect(action.reason).not.toMatch(/\b[A-Z][A-Z_]{5,}\b|undefined|NaN/);
  });

  it('зв’язує кнопку з видимою причиною та наступним кроком', () => {
    const html = renderButton({ content: 'Придбати', availability: explainRefusal('INSUFFICIENT_FUNDS'), reasonId: 'buy-reason' });
    expect(html).toContain('disabled aria-describedby="buy-reason"');
    expect(html).toContain('id="buy-reason"');
    expect(html).toContain('href="#/bazar"');
    expect(() => renderButton({ content: 'Придбати', availability: explainRefusal('INSUFFICIENT_FUNDS') })).toThrow('DISABLED_ACTION_DESCRIPTION_REQUIRED');
  });
});
