import { renderButton, renderCard } from '../../components';
import { escapeHtml } from '../../html';
import type { InputStorageView } from '../../selectors/inputStorage';
import { formatMoney, formatNumber } from '../../format';
import { explainRefusal } from '../../selectors/action';

export function renderInputStorage(view: InputStorageView): string {
  const rows = view.lines.map((line, index) => renderCard(`
    <div><strong>${escapeHtml(line.name)}</strong><small> · Є ${formatNumber(line.stockQuantity)} ${escapeHtml(line.unit)} · потрібно ${formatNumber(line.neededQuantity)} ${escapeHtml(line.unit)}</small>
      <small>Ціна ${formatNumber(line.unitPriceUah)} ₴/${escapeHtml(line.unit)}</small></div>
    ${renderButton({ className: 'storage-input-buy', attributes: ` data-buy-input="${line.inputId}" data-quantity="${line.buyQuantity}"`, availability: line.enabled ? undefined : line.buyQuantity > 0 ? explainRefusal('INSUFFICIENT_FUNDS') : { enabled: false, reason: 'Матеріалу вже достатньо для обраної культури.', nextStep: null }, reasonId: `input-buy-reason-${index}`, content: line.buyQuantity ? `Докупити ${formatNumber(line.buyQuantity)} ${line.unit} · ${formatMoney(line.costUah)}` : 'Запасу достатньо' })}
  `, 'storage-input')).join('');
  return `<section class="storage-inputs" aria-label="Насіння, добрива, засоби захисту">
    <h2>Матеріали за планом</h2>${rows}
    ${renderButton({ className: 'storage-input-buy-all', attributes: ' data-buy-all-inputs', availability: view.canBuyAll ? undefined : view.totalCostUah > 0 ? explainRefusal('INSUFFICIENT_FUNDS') : { enabled: false, reason: 'Усі матеріали за планом уже на складі.', nextStep: null }, reasonId: 'input-buy-all-reason', content: `Купити все за планом · ${formatMoney(view.totalCostUah)}` })}
    ${view.ownFuelHint ? `<p>${escapeHtml(view.ownFuelHint)}</p>` : ''}
  </section>`;
}
