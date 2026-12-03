import type { WorldState } from '../../../core/types';
import { getCrop, type CropDefinition } from '../../../data/catalog';
import { FIELD_CROP_IDS } from '../../fieldConstants';
import { formatMoney } from '../../format';
import { messageForCode } from '../../messageForCode';
import { selectFieldWorks, selectSowingWindow, type FieldWorkType } from '../../selectors/fieldWorks';
import type { FieldViewModel } from '../../selectors/fields';
import { renderFieldProgress } from './renderFieldProgress';

const LABELS: Record<FieldWorkType, string> = {
  RENT_FIELD: 'Орендувати', ANALYZE_SOIL: 'Аналіз ґрунту', SOW_CROP: 'Посіяти', HARVEST_FIELD: 'Зібрати',
};
const number = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3 });
const quantity = (value: number | null, unit: string): string => value === null ? '—' : `${number.format(value)} ${unit}`;

export function renderFieldWorks(state: WorldState, field: FieldViewModel, cropId: CropDefinition['id']): string {
  const task = field.activeTask?.kind === 'DELIVERY' ? null : field.activeTask;
  const inWindow = selectSowingWindow(state.calendarDate, cropId);
  return `<div class="polya-works">
    ${task ? `<section class="polya-state-card" aria-label="Поточна робота">
      ${renderFieldProgress(task)}<p>До завершення: ${quantity(task.remainingMinutes / 60, 'год')}</p>
    </section>` : '<p>На полі зараз немає активної роботи.</p>'}
    <label class="polya-crop-choice">Культура для посіву
      <select data-crop-choice data-focus-key="polya-crop-choice" aria-label="Культура для посіву">
        ${FIELD_CROP_IDS.map((id) => `<option value="${id}"${id === cropId ? ' selected' : ''}>${getCrop(id).name}</option>`).join('')}
      </select>
    </label>
    <p class="polya-sowing-window">${inWindow === null ? '—' : inWindow ? 'У вікні сівби' : 'Поза вікном'}</p>
    <div class="polya-state-grid">
      ${selectFieldWorks(state, field.fieldId, cropId).map((work) => `<section class="polya-state-card">
        <h2>${LABELS[work.type]}</h2>
        <dl>${([
    ['Гроші', formatMoney(work.costs.moneyUah)],
    ['Насіння', quantity(work.costs.seedKg, 'кг')],
    ['Пальне', quantity(work.costs.fuelLiters, 'л')],
    ['Тривалість', quantity(work.costs.hours, 'год')],
    ['Машина / підрядник', work.costs.machine ?? '—'],
    ['Оператор', work.costs.operator ?? '—'],
  ]).map(([label, value]) => `<div class="polya-state-row"><dt>${label}</dt><dd${value === '—' ? ' title="Ядро не надає даних для цієї операції"' : ''}>${value}</dd></div>`).join('')}</dl>
        <button type="button" class="polya-machines-button" data-field-work="${work.type}"
          data-focus-key="field-work-${work.type}"${work.enabled ? '' : ` disabled aria-describedby="reason-${work.type}"`}>${LABELS[work.type]}</button>
        ${work.refusalCode ? `<p class="polya-work-reason" id="reason-${work.type}">${messageForCode(work.refusalCode)}</p>` : ''}
      </section>`).join('')}
    </div>
  </div>`;
}
