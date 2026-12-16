import { escapeHtml } from '../html';
import type { TodoItem } from '../selectors/todo';
import { renderButton } from './Button';
import { renderNextStepCard } from './NextStepCard';
import { getCrop } from '../../data/catalog';

export function renderTodoList(items: readonly TodoItem[]): string {
  return `<div class="todo-list" role="list">${items.map((item) => `<article class="todo-row" role="listitem" aria-labelledby="todo-title-${escapeHtml(item.id)}">
    ${item.mapTarget ? renderButton({ variant: 'ghost', className: 'todo-target',
      attributes: ` id="todo-title-${escapeHtml(item.id)}" data-todo-target="${escapeHtml(item.id)}"`, content: escapeHtml(item.title) }) : `<h4 id="todo-title-${escapeHtml(item.id)}">${escapeHtml(item.title)}</h4>`}
    <p>${escapeHtml(item.detail)}</p>${item.dueText ? `<p>${escapeHtml(item.dueText)}</p>` : ''}
    ${renderButton({ attributes: ` data-todo-action="${escapeHtml(item.id)}"`,
      availability: item.primary, reasonId: `todo-reason-${item.id}`, content: escapeHtml(item.primary.label) })}
    ${item.id === 'goal:second-field' ? renderButton({ variant: 'ghost',
      attributes: ` data-todo-target="${escapeHtml(item.id)}"`, content: 'Показати на мапі' }) : ''}
    ${item.kind === 'GOAL' ? renderButton({ variant: 'ghost', attributes: ` data-goal-snooze="${escapeHtml(item.id)}"`, content: 'Пізніше' }) : ''}
  </article>`).join('')}</div>`;
}

export function renderTodoNextStep(items: readonly TodoItem[], fallback: string, expanded: boolean, phone: boolean): string {
  const first = items[0];
  if (!first) return `${fallback}<a class="ui-button ui-button--secondary" href="#/mapa/hospodarstvo/kalendar">Календар</a>`;
  const count = items.length - 1;
  const noun = count === 1 ? 'справа' : count <= 4 ? 'справи' : 'справ';
  const remaining = phone ? items.slice(1, 4) : items.slice(1);
  return renderNextStepCard('todo-next-title', `
    <div class="sadyba-step"><span>${first.urgency === 'NOW' ? 'Зараз' : first.urgency === 'SOON' ? 'Незабаром' : 'Ціль'}</span></div>
    <h3 id="todo-next-title">${escapeHtml(first.title)}</h3>
    ${first.primary.attr === 'data-loop-focus-crop' && first.mapTarget?.fieldId ? `<label class="todo-crop">Культура
      <select data-todo-crop data-todo-field="${escapeHtml(first.mapTarget.fieldId)}" aria-label="Культура для посіву">
        ${(['C-03', 'C-08'] as const).map((id) => `<option value="${id}">${escapeHtml(getCrop(id).name)}</option>`).join('')}
      </select></label>` : ''}
    <p class="todo-detail${first.detail === first.primary.label ? ' todo-detail--duplicate' : ''}">${escapeHtml(first.detail)}</p>${first.dueText ? `<p>${escapeHtml(first.dueText)}</p>` : ''}
    <div class="todo-actions">${renderButton({ variant: 'primary', className: 'goal-action', attributes: ` data-todo-action="${escapeHtml(first.id)}" aria-label="${escapeHtml(first.primary.label)}"`,
      availability: first.primary, reasonId: 'todo-primary-reason', content: `<span class="goal-action-label">${escapeHtml(first.primary.label)}</span><span class="goal-action-icon" aria-hidden="true">→</span>` })}
    ${first.mapTarget ? renderButton({ variant: 'ghost', className: 'todo-map',
      attributes: ` data-todo-target="${escapeHtml(first.id)}" aria-label="Показати на мапі"`, content: 'Показати на мапі' }) : ''}
    ${first.kind === 'GOAL' ? renderButton({ variant: 'ghost', attributes: ` data-goal-snooze="${escapeHtml(first.id)}"`, content: 'Пізніше' }) : ''}</div>
    ${count > 0 ? renderButton({ className: 'todo-expand', attributes: ` data-todo-expand aria-label="Показати ще ${count} ${noun}" aria-expanded="${expanded}" aria-controls="todo-more-list"`,
      content: `<span class="todo-expand-label">Ще ${count} ${noun} ▾</span><span class="todo-expand-compact" aria-hidden="true">+${count}</span>` }) : ''}
    ${count > 0 ? `<div id="todo-more-list"${expanded ? '' : ' hidden'}>${renderTodoList(remaining)}<a class="ui-button ui-button--secondary" href="#/mapa/hospodarstvo/spravy">Усі справи — Господарство · Справи</a><a class="ui-button ui-button--secondary" href="#/mapa/hospodarstvo/kalendar">Календар</a></div>` : ''}
  `, first.id);
}
