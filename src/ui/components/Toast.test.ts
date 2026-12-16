import { describe, expect, it } from 'vitest';
import { renderToast } from './Toast';
import { expectNoInlineColors } from './testUtils';

describe('renderToast', () => {
  it('escapes text and emits status, timeout, action, and close controls', () => {
    const html = renderToast({
      id: 'offline', kind: 'info', text: '<script>', actionLabel: 'Журнал',
      actionAttr: 'data-action="open-journal"', autoDismissMs: 8000,
    });
    expect(html).toContain('role="status"');
    expect(html).toContain('data-autodismiss-ms="8000"');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('data-action="open-journal"');
    expect(html).toContain('aria-label="Закрити"');
    expectNoInlineColors(html);
  });

  it('uses alert semantics for errors and rejects malformed action attributes', () => {
    expect(renderToast({ id: 'error', kind: 'error', text: 'Помилка', autoDismissMs: 0 }))
      .toContain('role="alert"');
    expect(() => renderToast({
      id: 'bad', kind: 'info', text: 'Помилка', actionLabel: 'Open', actionAttr: 'onclick="bad()"', autoDismissMs: 0,
    })).toThrow('INVALID_TOAST_ACTION_ATTRIBUTE');
    expectNoInlineColors(renderToast({ id: 'plain', kind: 'info', text: 'Текст', autoDismissMs: 0 }));
  });
});
