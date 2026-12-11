import { describe, expect, it } from 'vitest';
import { renderAdviserBubble } from './AdviserBubble';

describe('бульбашка агронома', () => {
  it('має доступну роль і кнопки керування порадою', () => {
    const html = renderAdviserBubble({ id: 'welcome', text: 'Почнімо.', actionLabel: 'Орендувати', actionAttr: 'data-action="goal"' });
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('data-adviser-seen="welcome"');
    expect(html).toContain('data-adviser-off');
    expect(html).toContain('data-action="goal"');
  });
});
