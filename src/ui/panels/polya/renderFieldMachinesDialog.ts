import type { WorldState } from '../../../core/types';
import { renderButton, renderModal, renderProgress } from '../../components';
import { icon } from '../../icons';
import { selectFieldMachines } from '../../selectors/fieldMachines';
import { TASK_LABELS } from './renderFieldProgress';

const formatNumber = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });

export function renderFieldMachinesDialog(state: WorldState, fieldId: string): string {
  const cards = selectFieldMachines(state, fieldId);
  const header = `<header class="field-machines-header">
        <h2 id="field-machines-title">Техніка на полі · Поле №${fieldId.replace(/^FIELD-/, '')}</h2>
        ${renderButton({ className: 'field-machines-close', attributes: ' data-action="close-field-machines" data-focus-key="field-machines-close" aria-label="Закрити вікно"', content: icon('close', 24) })}
      </header>`;
  const content = `<div class="field-machines-content">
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
              ${renderProgress({ className: 'polya-operation-progress', label: 'Виконано', value: card.progressPct, text: `${card.progressPct} %`, fillClass: 'polya-operation-fill', labelClass: 'polya-operation-label' })}
            </div>
          </article>`).join('')}
      </div>`;
  return renderModal({
    overlayClass: 'field-machines-overlay',
    dialogClass: 'field-machines-dialog',
    labelledBy: 'field-machines-title',
    header,
    content,
  });
}
