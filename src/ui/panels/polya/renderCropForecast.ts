import type { WorldStateV40 } from '../../../core/types';
import { getCrop } from '../../../data/catalog';
import { renderButton, renderCard } from '../../components';
import { renderSheet } from '../../components/Sheet';
import { formatGameDate, formatMoney, formatNumber, formatPercent, formatPricePerTon, formatTons } from '../../format';
import { escapeHtml } from '../../html';
import { selectCropForecasts } from '../../selectors/cropForecast';
import { renderCropComparison } from './renderCropComparison';

export function renderCropForecast(state: WorldStateV40, fieldId: string): string {
  const forecasts = selectCropForecasts(state, fieldId);
  return `<div class="crop-forecast-overlay">
    <button type="button" class="ui-button ui-button--secondary sheet-scrim" data-close-crop-forecast aria-label="Закрити прогноз культур"></button>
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
      content: `${renderCropComparison(state, fieldId)}<div class="crop-forecast-grid">${forecasts.map((forecast) => {
    const crop = getCrop(forecast.cropId);
    const profitClass = forecast.profitUah >= 0 ? 'is-positive' : 'is-negative';
    return renderCard(`
          <h3>${escapeHtml(crop.name)}${forecast.recommended ? ' · Рекомендовано' : ''}</h3>
          <p>Очікуваний збір: ${formatTons(forecast.tons)} · ${formatNumber(forecast.yieldTPerHa)} т/га</p>
          <p>Збирання орієнтовно ${formatGameDate(forecast.expectedHarvestDate)} · ціна ${formatPricePerTon(forecast.priceUahPerT)}</p>
          <p>${escapeHtml(forecast.priceNote)}</p>
          <dl>${forecast.lines.map((line) => `<div class="crop-forecast-line">
            <dt>${escapeHtml(line.label)}</dt><dd>${formatMoney(line.amountUah)}</dd>
            ${line.note ? `<dd>${escapeHtml(line.note)}</dd>` : ''}
          </div>`).join('')}</dl>
          <p>Виручка ${formatMoney(forecast.revenueUah)} · Витрати ${formatMoney(forecast.costsUah)}</p>
          <p class="${profitClass}">Прогноз прибутку: ${formatMoney(forecast.profitUah)} · маржа ${formatPercent(forecast.marginPct)}</p>
          ${forecast.warnings.map((warning) => `<p class="crop-forecast-warning">${escapeHtml(warning)}</p>`).join('')}
          ${renderButton({
    className: 'primary-button',
    attributes: ` data-crop-choice="${forecast.cropId}" data-forecast-field="${escapeHtml(fieldId)}"`,
    availability: { enabled: forecast.canStillSow && state.fields.find((field) => field.fieldId === fieldId)?.cropId === null,
      reason: !forecast.canStillSow ? 'Вікно сівби цього року минуло; дату наступного вікна наведено в порівнянні.'
        : state.fields.find((field) => field.fieldId === fieldId)?.cropId !== null ? 'На полі вже росте культура. Дочекайтеся збирання.' : null, nextStep: null },
    reasonId: `forecast-reason-${fieldId}-${forecast.cropId}`,
    content: 'Обрати',
  })}
        `, 'crop-forecast-card');
  }).join('')}</div>`,
    })}
  </div>`;
}

