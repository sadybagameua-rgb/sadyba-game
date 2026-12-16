import { breakEvenPriceUahPerTon } from '../../../core/economics';
import { getField } from '../../../core/fields';
import type { WorldStateV40 } from '../../../core/types';
import { getCrop, getRisk } from '../../../data/catalog';
import { renderButton } from '../../components/Button';
import { formatGameDate, formatMoney, formatPricePerTon, formatTons } from '../../format';
import { escapeHtml } from '../../html';
import { selectCropForecasts } from '../../selectors/cropForecast';

export function renderCropComparison(state: WorldStateV40, fieldId: string): string {
  const field = getField(state, fieldId);
  const previousCrop = field.previousCropId === 'C-03' || field.previousCropId === 'C-08'
    ? getCrop(field.previousCropId).name : field.previousCropId === null ? 'Ще не було' : 'Невідома культура';
  return `<section class="crop-comparison"><h2>Що сіяти далі</h2>
    <p>Попередня культура: ${escapeHtml(previousCrop)} · <a class="ui-button ui-button--secondary" href="#/polya">Сівозміна</a></p>
    <p>Порівняння за сьогоднішніми цінами; прогноз урожаю не є гарантією.</p>
    ${selectCropForecasts(state, fieldId).map((forecast) => {
    const crop = getCrop(forecast.cropId);
    const year = Number(state.calendarDate.slice(0, 4)) + (forecast.canStillSow ? 0 : 1);
    const start = formatGameDate(`${year}-${crop.sowingWindow.start}`);
    const end = formatGameDate(`${year}-${crop.sowingWindow.end}`);
    const price = state.market.prices[forecast.cropId];
    const breakEven = breakEvenPriceUahPerTon(forecast.costsUah, forecast.tons);
    const pest = getRisk(forecast.cropId === 'C-03' ? 'PEST_BARLEY' : 'PEST_SOY');
    const reason = forecast.canStillSow ? null : `Вікно сівби цього року минуло; наступне відкриється ${start}.`;
    return `<article class="crop-comparison-row">
      <h3>${escapeHtml(crop.name)}</h3><p>Вікно сівби: ${start} — ${end}</p>
      <p>Витрати ${formatMoney(forecast.costsUah / field.areaHa)}/га · урожай ${formatTons(forecast.tons)}</p>
      <p>Виручка ${formatMoney(forecast.tons * price)} за ціною ${formatPricePerTon(price)}</p>
      <p>Беззбиткова ціна: ${breakEven === null ? 'Немає прогнозованого врожаю для розрахунку' : formatPricePerTon(breakEven)}</p>
      <p>Можливі ${escapeHtml(getRisk('HAIL').name.toLowerCase())} і ${escapeHtml(pest.name.toLowerCase())}.</p>
      ${field.cropId === null ? renderButton({ attributes: ` data-crop-comparison-choice="${forecast.cropId}" data-forecast-field="${escapeHtml(fieldId)}"`,
        availability: { enabled: forecast.canStillSow, reason, nextStep: null },
        reasonId: `comparison-reason-${fieldId}-${forecast.cropId}`, content: `Обрати: ${escapeHtml(crop.name)}` }) : ''}
    </article>`;
  }).join('')}</section>`;
}
