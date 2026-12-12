import { describe, expect, it } from 'vitest';
import { renderSheet } from './Sheet';
import { expectNoInlineColors } from './testUtils';

describe('renderSheet', () => {
  it('рендерить доступний аркуш із заголовком, станом і вмістом', () => {
    const html = renderSheet({
      id: 'hospodarstvo', title: 'Господарство', titleId: 'hospodarstvo-title', state: 'half',
      size: 'narrow', content: '<p>Зміст</p>', closable: true,
    });
    expect(html).toContain('data-sheet="hospodarstvo"');
    expect(html).toContain('data-sheet-state="half"');
    expect(html).toContain('role="dialog" aria-modal="false"');
    expect(html).toContain('aria-labelledby="hospodarstvo-title"');
    expect(html).toContain('data-sheet-toggle');
    expect(html).toContain('data-sheet-close="hospodarstvo"');
    expect(html).toContain('<p>Зміст</p>');
    expectNoInlineColors(html);
  });

  it('екранує заголовок і підтримує модальний стан', () => {
    const html = renderSheet({
      id: 'journal', title: '<script>', titleId: 'journal-title', state: 'full',
      size: 'narrow', content: '', closable: false, modal: true,
    });
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('aria-modal="true"');
    expect(html).not.toContain('data-sheet-close');
    expectNoInlineColors(html);
  });

  it('підтримує спеціальну дію закриття, зберігаючи ключ фокусу аркуша', () => {
    const html = renderSheet({
      id: 'field-machines', title: 'Техніка на полі', titleId: 'field-machines-title',
      state: 'full', size: 'narrow', content: '', closable: true, modal: true,
      closeAction: 'close-field-machines', closeLabel: 'Закрити вікно',
    });
    expect(html).toContain('data-sheet-close="field-machines" data-action="close-field-machines"');
    expect(html).toContain('data-focus-key="field-machines-close"');
    expect(html).toContain('aria-label="Закрити вікно"');
  });
});
