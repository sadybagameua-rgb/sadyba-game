import type { WorldState } from '../../../core/types';
import { icon } from '../../icons';
import { selectFieldMachines } from '../../selectors/fieldMachines';
import { TASK_LABELS } from './renderFieldProgress';

const formatNumber = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });

export function renderFieldMachinesDialog(state: WorldState, fieldId: string): string {
  const cards = selectFieldMachines(state, fieldId);
  return `<div class="field-machines-overlay">
    <div class="field-machines-dialog" role="dialog" aria-modal="true" aria-labelledby="field-machines-title">
      <header class="field-machines-header">
        <h2 id="field-machines-title">Техніка на полі · Поле №${fieldId.replace(/^FIELD-/, '')}</h2>
        <button type="button" class="field-machines-close" data-action="close-field-machines" data-focus-key="field-machines-close" aria-label="Закрити вікно">${icon('close', 24)}</button>
      </header>
      <div class="field-machines-content">
        ${cards.length === 0 ? '<p>На полі зараз немає техніки.</p>' : cards.map((card) => `
          <article class="field-machine-card">
            <div class="field-machine-icon">${icon('tractor', 72)}</div>
            <div>
              <h3>${card.modelName ?? '—'}</h3>
              <p>Оператор: ${card.operator ?? '—'}</p>
              <p>Дія: ${TASK_LABELS[card.action]}</p>
              <p>Виконано: ${formatNumber.format(card.completedHa)} з ${formatNumber.format(card.areaHa)} га</p>
              <p>Залишилось: ${formatNumber.format(card.remainingMinutes / 60)} год</p>
              <p>Пальне: ${card.fuelPct === null ? '—' : `${formatNumber.format(card.fuelPct)} %`}</p>
              <div class="polya-operation-progress" role="progressbar" aria-label="Виконано" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${card.progressPct}">
                <span class="polya-operation-fill" style="width: ${card.progressPct}%"></span><span class="polya-operation-label">${card.progressPct} %</span>
              </div>
            </div>
          </article>`).join('')}
      </div>
    </div>
  </div>`;
}
