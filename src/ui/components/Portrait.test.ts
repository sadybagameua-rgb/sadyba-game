import { describe, expect, it } from 'vitest';
import { renderPortrait } from './Portrait';
import type { PortraitSpec } from '../selectors/workerIdentity';

describe('процедурний портрет', () => {
  it('має доступну назву, токени кольорів і різні зображення', () => {
    const spec: PortraitSpec = { gender: 'm', skin: 0, hairStyle: 0, hairColor: 0, cloth: 0, headwear: 'cap', accent: 0 };
    const image = renderPortrait(spec, { label: 'Працівник', size: 'sm' });
    expect(image).toContain('aria-label="Портрет: Працівник"');
    expect(image).not.toContain(String.fromCharCode(35));
    expect(image).not.toContain('rgb' + String.fromCharCode(40));
    expect(image.match(/<(path|circle|rect|ellipse)\b/g)!.length).toBeGreaterThanOrEqual(8);
    expect(renderPortrait({ ...spec, gender: 'f', hairStyle: 4 }, { label: 'Працівник', size: 'sm' })).not.toBe(image);
  });
});
