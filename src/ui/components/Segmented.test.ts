import { describe, expect, it } from 'vitest';
import { renderSegmented } from './Segmented';

describe('renderSegmented', () => {
  it('renders route links with current-page semantics', () => {
    const html = renderSegmented({
      label: 'Підвкладки', dataAttr: 'data-tab',
      items: [{ id: 'sklad', label: 'Склад', href: '#/dvir/sklad', active: true }],
    });
    expect(html).toContain('<nav class="segmented" aria-label="Підвкладки">');
    expect(html).toContain('href="#/dvir/sklad"');
    expect(html).toContain('aria-current="page"');
  });

  it('renders escaped tab labels and rejects a mixed control group', () => {
    const html = renderSegmented({
      label: 'Tabs', dataAttr: 'data-tab',
      items: [{ id: 'a', label: '<script>', active: true }],
    });
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('role="tablist"');
    expect(() => renderSegmented({
      label: 'Tabs', dataAttr: 'data-tab',
      items: [{ id: 'a', label: 'A', active: true }, { id: 'b', label: 'B', href: '#/b', active: false }],
    })).toThrow('MIXED_SEGMENTED_ITEM_KINDS');
  });
});
