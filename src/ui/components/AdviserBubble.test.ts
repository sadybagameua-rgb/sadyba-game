import { describe, expect, it } from 'vitest';
import { renderAdviserBubble } from './AdviserBubble';

describe('бульбашка агронома', () => {
  it('має доступну роль і кнопки керування порадою', () => {
    const html = renderAdviserBubble({ id: 'welcome', text: 'Почнімо.', why: 'Потрібна земля.', ifNot: 'Роботи недоступні.', actionLabel: 'Орендувати', actionAttr: 'data-action="goal"' });
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('data-adviser-seen="welcome"');
    expect(html).toContain('data-adviser-off');
    expect(html).toContain('data-action="goal"');
    expect(html).toContain('Чому?');
    expect(html).toContain('Без цього: Роботи недоступні.');
  });

  it('дозволяє згорнути пораду, залишаючи текст і керування доступними', () => {
    const html = renderAdviserBubble({ id: 'tip', text: 'Порада.', why: 'Причина.', ifNot: 'Наслідок.' }, false);
    expect(html).toContain('<details class="adviser-copy adviser-expand">');
    expect(html).toContain('<summary>Степан Іванович · Порада</summary>');
    expect(html).toContain('Порада.');
    expect(html).toContain('data-adviser-seen="tip"');
  });
});
