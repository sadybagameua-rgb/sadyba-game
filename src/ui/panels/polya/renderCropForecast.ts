import type { WorldStateV40 } from '../../../core/types';
import { getCrop } from '../../../data/catalog';
import { renderButton, renderCard } from '../../components';
import { renderSheet } from '../../components/Sheet';
import { formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { selectCropForecasts } from '../../selectors/cropForecast';

export function renderCropForecast(state: WorldStateV40, fieldId: string): string {
  const forecasts = selectCropForecasts(state, fieldId);
  return `<div class="crop-forecast-overlay">
    <button type="button" class="sheet-scrim" data-close-crop-forecast aria-label="Закрити прогноз культур"></button>
    ${renderSheet({
      id: 'crop-forecast',
      title: 'Прогноз культур',
      titleId: 'crop-forecast-title',
      state: 'full',
      size: 'wide',
      modal: true,
      closable: true,
      closeAction: 'close-crop-forecast',
      closeLabel: 'Закрити прогноз',
      content: `<div class="crop-forecast-grid">${forecasts.map((forecast) => {
    const crop = getCrop(forecast.cropId);
    const profitClass = forecast.profitUah >= 0 ? 'is-positive' : 'is-negative';
    return renderCard(`
          <h3>${escapeHtml(crop.name)}${forecast.recommended ? ' · Рекомендовано' : ''}</h3>
          <p>Очікуваний збір: ${forecast.tons.toLocaleString('uk-UA')} т · ${forecast.yieldTPerHa.toLocaleString('uk-UA')} т/га</p>
          <p>Збирання орієнтовно ${escapeHtml(forecast.expectedHarvestDate)} · ціна ${formatMoney(forecast.priceUahPerT)}/т</p>
          <dl>${forecast.lines.map((line) => `<div class="crop-forecast-line">
            <dt>${escapeHtml(line.label)}</dt><dd>${formatMoney(line.amountUah)}</dd>
            ${line.note ? `<dd>${escapeHtml(line.note)}</dd>` : ''}
            ${line.source ? `<dd><details><summary>Джерело</summary><p>${escapeHtml(line.source)}</p></details></dd>` : ''}
          </div>`).join('')}</dl>
          <p>Виручка ${formatMoney(forecast.revenueUah)} · Витрати ${formatMoney(forecast.costsUah)}</p>
          <p class="${profitClass}">Прогноз прибутку: ${formatMoney(forecast.profitUah)} · маржа ${forecast.marginPct.toLocaleString('uk-UA')} %</p>
          ${forecast.warnings.map((warning) => `<p class="crop-forecast-warning">${escapeHtml(warning)}</p>`).join('')}
          ${renderButton({
    className: 'primary-button',
    attributes: ` data-crop-choice="${forecast.cropId}"${forecast.canStillSow ? '' : ' disabled'}`,
    content: 'Обрати',
  })}
        `, 'crop-forecast-card');
  }).join('')}</div>`,
    })}
  </div>`;
}

