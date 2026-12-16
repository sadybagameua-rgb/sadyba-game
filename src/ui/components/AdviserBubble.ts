import { renderButton } from './Button';
import { escapeHtml } from '../html';
import { icon } from '../icons';
import type { AdviserTip } from '../selectors/adviser';

export function renderAdviserBubble(tip: AdviserTip | null, expanded = true): string {
  if (!tip) return '';
  const action = tip.actionLabel && tip.actionAttr
    ? renderButton({ className: 'adviser-action', attributes: ` ${tip.actionAttr}`, content: escapeHtml(tip.actionLabel) })
    : '';
  return `<aside class="adviser-bubble" role="status" aria-live="polite">
    <span class="adviser-portrait" aria-hidden="true">${icon('sprout', 24)}</span>
    <details class="adviser-copy adviser-expand"${expanded ? ' open' : ''}><summary>Степан Іванович · Порада</summary><p>${escapeHtml(tip.text)}</p>
      <details class="adviser-explanation"><summary class="ui-button ui-button--secondary">Чому?</summary><p>Чому: ${escapeHtml(tip.why)}</p><p>Без цього: ${escapeHtml(tip.ifNot)}</p></details>
      <div class="adviser-actions">${action}${renderButton({ className: 'adviser-off', attributes: ' data-adviser-off aria-label="Вимкнути поради"', content: `<span class="adviser-button-icon">${icon('close', 20)}</span><span class="adviser-button-label">Вимкнути поради</span>` })}</div>
    </details>
    ${renderButton({ className: 'adviser-seen', attributes: ` data-adviser-seen="${escapeHtml(tip.id)}" aria-label="Зрозумів"`, content: `<span class="adviser-button-icon">${icon('checks', 20)}</span><span class="adviser-button-label">Зрозумів</span>` })}
  </aside>`;
}
