import { describe, expect, it, vi } from 'vitest';
import { createPanelController } from './openPanel';

describe('керування відкритою панеллю', () => {
  it('замінює відкриту панель і закриває тільки поточну', () => {
    const onChange = vi.fn();
    const panels = createPanelController(onChange);
    panels.open('adviser');
    panels.open('field');
    panels.close('adviser');
    expect(panels.current).toBe('field');
    panels.open('settings');
    expect(panels.current).toBe('settings');
    panels.close('settings');
    expect(panels.current).toBeNull();
    expect(onChange.mock.calls).toEqual([
      ['adviser', null], ['field', 'adviser'], ['settings', 'field'], [null, 'settings'],
    ]);
  });
});
