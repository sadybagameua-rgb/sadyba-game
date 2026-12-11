import { renderButton } from '../../components';
import type { SadybaOverviewView } from '../../selectors/sadyba';

export function renderSadybaPeek(view: SadybaOverviewView, selectedCropId: string): string {
  const { goal, step, work } = view;
  const cropPicker = view.canChooseCrop ? `
    <label class="sadyba-crop-picker">Культура
      <select data-crop-choice aria-label="Культура для посіву">
        <option value="C-03" ${selectedCropId === 'C-03' ? 'selected' : ''}>Ярий ячмінь</option>
        <option value="C-08" ${selectedCropId === 'C-08' ? 'selected' : ''}>Соя</option>
      </select>
    </label>` : '';
  return `<section class="sadyba-next-step" aria-labelledby="sadyba-goal-title">
    <div class="sadyba-step" aria-label="План першого врожаю: ${step.label}"><span>${step.label}</span><div class="sadyba-step-dots">${[1, 2, 3, 4].map((index) => `<span${index <= step.index ? ' class="is-complete"' : ''}></span>`).join('')}</div></div>
    <h3 id="sadyba-goal-title">${goal.title}</h3>
    ${renderButton({ className: 'primary-button goal-action', attributes: ` data-action="goal" data-focus-key="goal-action"${goal.disabled || !goal.command ? ' disabled aria-disabled="true"' : ''}`, content: goal.action })}
    ${goal.disabled ? '<p class="goal-unavailable">Дія зараз недоступна.</p>' : ''}
    ${work ? `<div class="sadyba-work"><div role="progressbar" aria-label="Прогрес роботи" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${work.progressPct}"><span style="transform:scaleX(${work.progressPct / 100})"></span></div><span>${work.label}</span></div>` : ''}
    ${cropPicker}
  </section>`;
}
