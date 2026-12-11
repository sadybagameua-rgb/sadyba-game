import { describe, expect, it } from 'vitest';
import { renderHudChip } from './HudChip';

describe('renderHudChip', () => {
  it('renders priority, icon, compact value, and accessible full label', () => {
    const html = renderHudChip({
      icon: 'coin', value: '12 тис. ₴', label: 'Каса', ariaLabel: 'Каса: 12 000 ₴', priority: 1,
      valueDataAttribute: 'data-hud-money',
    });
    expect(html).toContain('data-hud-priority="1"');
    expect(html).toContain('aria-label="Каса: 12 000 ₴"');
    expect(html).toContain('<strong data-hud-money>12 тис. ₴</strong>');
    expect(html).toContain('class="sr-only">Каса</span>');
  });
});
