import { describe, expect, it } from 'vitest';
import { renderStartOblastScreen } from './StartOblastScreen';

describe('екран початку господарства', () => {
  it('показує весняний старт і перемикач порад', () => {
    const html = renderStartOblastScreen();
    expect(html).toContain('весна, 1 березня');
    expect(html).not.toContain('1 березня 2026');
    expect(html).not.toContain('грн грн');
    expect(html).toContain('data-adviser-toggle');
    expect(html).toContain('data-action="start-game"');
  });
});
