import { renderButton } from './Button';
import { escapeHtml } from '../html';
import { icon } from '../icons';
import type { AdviserTip } from '../selectors/adviser';

export function renderAdviserBubble(tip: AdviserTip | null): string {
  if (!tip) return '';
  const action = tip.actionLabel && tip.actionAttr
    ? renderButton({ className: 'adviser-action', attributes: ` ${tip.actionAttr}`, content: escapeHtml(tip.actionLabel) })
    : '';
  return `<aside class="adviser-bubble" role="status" aria-live="polite">
    <span class="adviser-portrait" aria-hidden="true">${icon('sprout', 24)}</span>
    <div class="adviser-copy"><strong>Степан Іванович</strong><p>${escapeHtml(tip.text)}</p>
      <div class="adviser-actions">${action}${renderButton({ className: 'adviser-seen', attributes: ` data-adviser-seen="${escapeHtml(tip.id)}"`, content: 'Зрозумів' })}
      ${renderButton({ className: 'adviser-off', attributes: ' data-adviser-off', content: 'Вимкнути поради' })}</div>
    </div>
  </aside>`;
}
