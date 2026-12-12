import { migrateToV40 } from '../../../core/saveV40Migration';
import type { WorldState, WorldStateV40 } from '../../../core/types';
import { getCrop, getMachine, getSpecialty, type CropDefinition } from '../../../data/catalog';
import { FIELD_CROP_IDS } from '../../fieldConstants';
import { renderBadge, renderButton, renderCard } from '../../components';
import { formatDuration, formatLiters, formatMoney, formatNumber } from '../../format';
import { messageForCode } from '../../messageForCode';
import { selectFieldWorks, selectSowingWindow } from '../../selectors/fieldWorks';
import type { FieldViewModel } from '../../selectors/fields';
import { renderFieldProgress } from './renderFieldProgress';
import { explainRefusal } from '../../selectors/action';
import { moodLevel } from '../../../core/mood';
import { selectOperationCostComparison } from '../../selectors/finance';

const quantity = (value: number | null, unit: string): string => value === null ? '—'
  : unit === 'год' ? formatDuration(value * 60)
    : unit === 'л' ? formatLiters(value) : `${formatNumber(value, 3)} ${unit}`;

function executorLabel(state: WorldStateV40, option: ReturnType<typeof selectFieldWorks>[number]['executors'][number]): string {
  if (option.executor === 'CONTRACTOR') return `Підрядник · ${formatMoney(option.feeUah)} · ${formatDuration(option.durationMinutes)}`;
  const machines = option.machineUnitIds.map((id) => {
    const machine = state.machines.find((item) => item.unitId === id);
    return machine ? getMachine(machine.modelId).name : 'машина не призначена';
  }).join(', ');
  const operator = state.workers.find((worker) => worker.workerId === option.operatorWorkerId);
  const equipment = machines || 'власна техніка не призначена';
  const mood = operator ? { good: 'добрий', ok: 'нормальний', low: 'низький', critical: 'критичний' }[moodLevel(operator.moodPct)] : null;
  return `Власна техніка · ${formatLiters(option.fuelLiters)} · ${formatDuration(option.durationMinutes)} · ${equipment}${operator ? ` · ${getSpecialty(operator.specialtyId).name} · настрій ${mood}` : ''}`;
}

export function renderFieldWorks(
  state: WorldState,
  field: FieldViewModel,
  cropId: CropDefinition['id'],
  stateV40: WorldStateV40 = migrateToV40(state),
): string {
  const task = field.activeTask?.kind === 'DELIVERY' ? null : field.activeTask;
  const inWindow = selectSowingWindow(state.calendarDate, cropId);
  return `<div class="polya-works">
    ${task ? renderCard(`
      ${renderFieldProgress(task)}<p>До завершення: ${quantity(task.remainingMinutes / 60, 'год')}</p>
    `, 'polya-state-card', 'section', ' aria-label="Поточна робота"') : '<p>На полі зараз немає активної роботи.</p>'}
    <label class="polya-crop-choice">Культура для посіву
      <select data-crop-choice data-focus-key="polya-crop-choice" aria-label="Культура для посіву">
        ${FIELD_CROP_IDS.map((id) => `<option value="${id}"${id === cropId ? ' selected' : ''}>${getCrop(id).name}</option>`).join('')}
      </select>
    </label>
    ${renderBadge(inWindow === null ? '—' : inWindow ? 'У вікні сівби' : 'Поза вікном', 'polya-sowing-window', 'p')}
    <button type="button" class="ui-button ui-button--secondary polya-machines-button" data-open-crop-forecast>Порівняти прогноз культур</button>
    <div class="polya-state-grid">
      ${selectFieldWorks(stateV40, field.fieldId, cropId).map((work) => renderCard(`
        <h2>${work.label}</h2>
        ${work.operation === 'ANALYZE_SOIL' ? '' : `<p>${selectOperationCostComparison(stateV40, field.fieldId, work.operation).detail}</p>`}
        ${renderBadge(work.statusText, `polya-work-status is-${work.status}`, 'p')}
        <dl>${work.executors.map((option) => `
          <div class="polya-state-row">
            <dt>${option.executor === 'OWN' ? 'Власна техніка' : 'Підрядник'}</dt>
            <dd>${option.executor === 'OWN'
              ? `${quantity(option.fuelLiters, 'л')} · ${quantity(option.hours, 'год')}`
              : `${formatMoney(option.feeUah)} · ${quantity(option.hours, 'год')}`}</dd>
          </div>`).join('')}</dl>
        <div class="polya-work-actions">${work.executors.map((option) => {
          const label = executorLabel(stateV40, option);
          const reasonId = `reason-${field.fieldId}-${work.operation}-${option.executor}`;
          return `${renderButton({
            className: 'polya-machines-button',
            attributes: ` data-field-op="${work.operation}" data-executor="${option.executor}" data-field-id="${field.fieldId}" data-focus-key="field-work-${field.fieldId}-${work.operation}-${option.executor}"`,
            availability: option.enabled ? undefined : explainRefusal(option.refusalCode ?? 'FIELD_NOT_AVAILABLE', stateV40, field.fieldId),
            reasonId,
            content: label,
          })}`;
        }).join('')}</div>
        ${work.reason && work.executors.length === 0 ? `<p class="polya-work-reason">${messageForCode(work.reason)}</p>` : ''}
      `, 'polya-state-card')).join('')}
    </div>
  </div>`;
}
