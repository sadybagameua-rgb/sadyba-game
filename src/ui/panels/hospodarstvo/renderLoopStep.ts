import { renderButton, renderNextStepCard } from '../../components';
import { formatGameDate } from '../../format';
import { escapeHtml } from '../../html';
import { explainRefusal } from '../../selectors/action';
import type { LoopStepView } from '../../selectors/loopStep';

export function renderLoopStepCard(
  view: LoopStepView,
  selectedCropId: string,
  showDetail = true,
): string {
  const secondary = view.secondary.slice(0, 2).map((action, index) => renderButton({
    className: 'goal-secondary',
    attributes: ` ${action.attr}`,
    availability: action.enabled ? undefined : explainRefusal(action.code ?? 'FIELD_BUSY'),
    reasonId: `loop-secondary-reason-${index}`,
    content: escapeHtml(action.label),
  })).join('');
  const next = view.nextEvent
    ? `<p data-next-event>${escapeHtml(`${view.nextEvent.text} · ${formatGameDate(view.nextEvent.date)} · через ${view.nextEvent.inDays} діб`)}</p>`
    : '';
  const progress = Array.from({ length: view.total }, (_, index) =>
    `<span${index < view.index ? ' class="is-complete"' : ''}></span>`).join('');
  const cropPicker = view.id === 'CROP' || view.id === 'SOW'
    ? `<label class="sadyba-crop-picker">Культура
        <select data-crop-choice aria-label="Культура для посіву">
          <option value="C-03" ${selectedCropId === 'C-03' ? 'selected' : ''}>Ярий ячмінь</option>
          <option value="C-08" ${selectedCropId === 'C-08' ? 'selected' : ''}>Соя</option>
        </select>
      </label>`
    : '';
  return renderNextStepCard('loop-step-title', `
    <div class="sadyba-step"><span><span class="step-word">Крок </span>${view.index}/${view.total}</span>
      <div class="sadyba-step-dots" aria-hidden="true">${progress}</div>
      <div class="sadyba-step-progress" role="progressbar" aria-label="Прогрес ігрової петлі" aria-valuemin="1" aria-valuemax="${view.total}" aria-valuenow="${view.index}"><span style="transform:scaleX(${view.index / view.total})"></span></div>
    </div>
    <h3 id="loop-step-title">${escapeHtml(view.title)}</h3>
    ${showDetail && view.detail ? `<p>${escapeHtml(view.detail)}</p>` : ''}
    ${cropPicker}
    ${renderButton({ variant: 'primary', className: 'primary-button goal-action', availability: view.primary.enabled ? undefined : explainRefusal(view.primary.code ?? 'FIELD_BUSY'), reasonId: 'loop-primary-reason', attributes: ` data-focus-key="goal-action" aria-label="${escapeHtml(view.primary.label)}" ${view.primary.attr}`, content: `<span class="goal-action-label">${escapeHtml(view.primary.label)}</span><span class="goal-action-icon" aria-hidden="true">→</span>` })}
    ${secondary}${next}
  `, view.id);
}
