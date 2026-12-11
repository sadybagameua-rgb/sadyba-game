import { renderButton } from '../../components';
import { escapeHtml } from '../../html';
import type { InputStorageView } from '../../selectors/inputStorage';

function money(value: number): string {
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 }).format(value);
}

export function renderInputStorage(view: InputStorageView): string {
  const rows = view.lines.map((line) => `<article class="storage-input">
    <div><strong>${escapeHtml(line.name)}</strong><small>Є ${line.stockQuantity} ${escapeHtml(line.unit)} · потрібно ${line.neededQuantity} ${escapeHtml(line.unit)}</small>
      <details><summary>Ціна й джерело</summary><p>${money(line.unitPriceUah)} ₴/${escapeHtml(line.unit)} · ${escapeHtml(line.source)}</p></details></div>
    ${renderButton({ className: 'storage-input-buy', attributes: ` data-buy-input="${line.inputId}" data-quantity="${line.buyQuantity}"${line.enabled ? '' : ' disabled'}`, content: line.buyQuantity ? `Докупити ${line.buyQuantity} ${line.unit} · ${money(line.costUah)} ₴` : 'Запасу достатньо' })}
  </article>`).join('');
  return `<section class="storage-inputs" aria-label="Насіння, добрива, засоби захисту">
    <h2>Насіння, добрива, засоби захисту</h2>${rows}
    ${renderButton({ className: 'storage-input-buy-all', attributes: ` data-buy-all-inputs${view.canBuyAll ? '' : ' disabled'}`, content: `Купити все за планом · ${money(view.totalCostUah)} ₴` })}
    ${view.ownFuelHint ? `<p>${escapeHtml(view.ownFuelHint)}</p>` : ''}
  </section>`;
}
