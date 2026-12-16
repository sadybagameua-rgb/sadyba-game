import { describe, expect, it } from 'vitest';
import { renderStatTile } from './StatTile';
import { expectNoInlineColors } from './testUtils';

describe('renderStatTile', () => {
  it('escapes player-provided text and includes an optional hint', () => {
    const html = renderStatTile({ label: '<script>', value: '12', hint: 'Останній місяць' });
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<strong>12</strong>');
    expect(html).toContain('<small>Останній місяць</small>');
    expect(html).not.toContain('style="');
    expectNoInlineColors(html);
  });
});
