import { renderButton } from '../../components';
import { escapeHtml } from '../../html';
import type { LoopStepView } from '../../selectors/loopStep';

export function renderLoopStepCard(view: LoopStepView): string {
  const secondary = view.secondary.slice(0, 2).map((action) => renderButton({
    className: 'goal-secondary',
    attributes: ` ${action.attr}${action.enabled ? '' : ' disabled'}`,
    content: escapeHtml(action.label),
  })).join('');
  const next = view.nextEvent
    ? `<p data-next-event>${escapeHtml(`${view.nextEvent.text} · ${view.nextEvent.date} · через ${view.nextEvent.inDays} діб`)}</p>`
    : '';
  const progress = Array.from({ length: view.total }, (_, index) =>
    `<span${index < view.index ? ' class="is-complete"' : ''}></span>`).join('');
  return `<section class="sadyba-next-step" aria-labelledby="loop-step-title">
    <div class="sadyba-step"><span>Крок ${view.index}/${view.total}</span><div class="sadyba-step-dots">${progress}</div></div>
    <h3 id="loop-step-title">${escapeHtml(view.title)}</h3>
    ${view.detail ? `<p>${escapeHtml(view.detail)}</p>` : ''}
    ${renderButton({ className: 'primary-button goal-action', attributes: ` ${view.primary.attr}${view.primary.enabled ? '' : ' disabled'}`, content: escapeHtml(view.primary.label) })}
    ${secondary}${next}
  </section>`;
}
