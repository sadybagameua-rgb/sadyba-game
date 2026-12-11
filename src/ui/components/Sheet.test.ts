import { describe, expect, it } from 'vitest';
import { renderSheet } from './Sheet';

describe('renderSheet', () => {
  it('рендерить доступний аркуш із заголовком, станом і вмістом', () => {
    const html = renderSheet({
      id: 'sadyba', title: 'Садиба', titleId: 'sadyba-title', state: 'peek',
      size: 'narrow', content: '<p>Зміст</p>', closable: true,
    });
    expect(html).toContain('data-sheet="sadyba"');
    expect(html).toContain('data-sheet-state="peek"');
    expect(html).toContain('role="dialog" aria-modal="false"');
    expect(html).toContain('aria-labelledby="sadyba-title"');
    expect(html).toContain('data-sheet-toggle');
    expect(html).toContain('data-sheet-close="sadyba"');
    expect(html).toContain('<p>Зміст</p>');
  });

  it('екранує заголовок і підтримує модальний стан', () => {
    const html = renderSheet({
      id: 'journal', title: '<script>', titleId: 'journal-title', state: 'full',
      size: 'narrow', content: '', closable: false, modal: true,
    });
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('aria-modal="true"');
    expect(html).not.toContain('data-sheet-close');
  });
});
