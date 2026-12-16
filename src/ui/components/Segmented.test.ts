import { describe, expect, it } from 'vitest';
import { renderSegmented } from './Segmented';
import { expectNoInlineColors } from './testUtils';

describe('renderSegmented', () => {
  it('renders route links with current-page semantics', () => {
    const html = renderSegmented({
      label: 'Підвкладки', dataAttr: 'data-tab',
      items: [{ id: 'sklad', label: 'Склад', href: '#/mapa/hospodarstvo/sklad', active: true }],
    });
    expect(html).toContain('<nav class="segmented" aria-label="Підвкладки">');
    expect(html).toContain('href="#/mapa/hospodarstvo/sklad"');
    expect(html).toContain('aria-current="page"');
    expectNoInlineColors(html);
  });

  it('renders escaped tab labels and rejects a mixed control group', () => {
    const html = renderSegmented({
      label: 'Tabs', dataAttr: 'data-tab',
      items: [{ id: 'a', label: '<script>', active: true }, { id: 'b', label: 'B', active: false }],
    });
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-selected="false"');
    expectNoInlineColors(html);
    expect(() => renderSegmented({
      label: 'Tabs', dataAttr: 'data-tab',
      items: [{ id: 'a', label: 'A', active: true }, { id: 'b', label: 'B', href: '#/b', active: false }],
    })).toThrow('MIXED_SEGMENTED_ITEM_KINDS');
  });

  it('preserves tab relationships, focus order, and focus keys', () => {
    const html = renderSegmented({
      label: 'Поля', dataAttr: 'data-hash',
      items: [{
        id: '#/polya', label: 'Сівозміна', active: true,
          tabId: 'polya-tab-map"&', controlsId: 'polya-tabpanel<main>', tabIndex: 0, focusKey: 'polya-tab-map"&',
      }],
    });
    expect(html).toContain('role="tablist"');
    expect(html).toContain('id="polya-tab-map&quot;&amp;"');
    expect(html).toContain('aria-controls="polya-tabpanel&lt;main&gt;"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('data-focus-key="polya-tab-map&quot;&amp;"');
  });
});
