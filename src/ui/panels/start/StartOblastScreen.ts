import { renderButton, renderCard, renderCheckbox } from '../../components';
import { formatFieldCount, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { selectStartOblasts } from '../../selectors/startOblasts';
import './start.css';

export function renderStartOblastScreen(): string {
  const oblasts = selectStartOblasts();
  const selected = oblasts.find(({ id }) => id === 'UA-32') ?? oblasts[0]!;
  const options = oblasts.map(({ id, name, fieldCount, rentUahPerHaYear, annualPrecipMm, julyMeanC, bestCrop }) => renderButton({
    className: 'start-option',
    attributes: ` data-start-oblast="${escapeHtml(id)}" data-name="${escapeHtml(name)}" data-rent="${rentUahPerHaYear}" data-precip="${annualPrecipMm}" data-july="${julyMeanC}" data-crop="${escapeHtml(bestCrop.name)}" data-profit="${bestCrop.profitUah}" aria-pressed="${id === selected.id}"`,
    content: `<span>${escapeHtml(name)}</span><span>${formatFieldCount(fieldCount)}</span>`,
  })).join('');
  return `<main class="start-screen" data-start-screen>${renderCard(`
    <h1>Нове господарство · весна, 1 березня</h1>
    <div class="start-layout">
      <div class="start-options" role="listbox" aria-label="Стартова область">${options}</div>
      <section class="start-oblast-details" data-oblast-details aria-live="polite">
        <h2 data-oblast-name>${escapeHtml(selected.name)}</h2>
        <p>Оренда <strong data-oblast-rent>${formatMoney(selected.rentUahPerHaYear)}/га на рік</strong></p>
        <p>Опади <strong data-oblast-precip>${selected.annualPrecipMm} мм/рік</strong> · липень <strong data-oblast-july>${selected.julyMeanC > 0 ? '+' : ''}${selected.julyMeanC} °C</strong></p>
        <p>Найвигідніший старт: <strong data-oblast-crop>${escapeHtml(selected.bestCrop.name)}</strong> ≈ <strong data-oblast-profit>${formatMoney(selected.bestCrop.profitUah)}</strong> за перший урожай (прогноз)</p>
      </section>
    </div>
    <div class="start-footer">
      ${renderCheckbox({ label: 'Поради агронома', checked: true, dataAttr: 'data-adviser-toggle' })}
      ${renderButton({ className: 'start-submit', attributes: ' data-action="start-game" disabled', content: 'Почати' })}
    </div>
  `, 'start-card')}</main>`;
}
