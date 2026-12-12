import { formatMoney, formatTons } from '../../format';
import { getProcessingRecipe } from '../../../data/catalog';
import type { ProcessingView } from '../../selectors/sadyba';
import { renderButton } from '../../components/Button';
import { escapeHtml } from '../../html';

export function renderProcessing(view: ProcessingView): string {
  const recipe = getProcessingRecipe('PR-01');
  if (!view.owned) {
    return `<section><h3>${view.recipeName}</h3><p>Потужність ${formatTons(recipe.capacityTonsPerGameDay)}/добу · ${formatMoney(recipe.plantPriceUah)}</p>${renderButton({ className: 'sell-button', attributes: ' data-build-processing', availability: view.install, reasonId: 'processing-install-reason', content: 'Встановити лінію' })}</section>`;
  }
  return `<div class="sadyba-processing">
    <p>${view.operatorHired ? `Оператор переробки у штаті · сьогодні доступно ${formatTons(view.capacityLeftTons)}.` : 'Для запуску лінії потрібен оператор переробки. <a href="#/pratsivnyky/naimannia">Найняти — у «Людях»</a>'}</p>
    <section><h3>Сировина · соя</h3>
      ${view.inputs.map((batch, index) => `<article class="batch-row"><strong>${escapeHtml(batch.label)}</strong><span>${formatTons(batch.availableTons)} · доступно зараз ${formatTons(batch.quantityTons)}</span>${renderButton({ className: 'sell-button', attributes: ` data-process-soy="${escapeHtml(batch.batchId)}" data-process-quantity="${batch.quantityTons}"`, availability: batch.process, reasonId: `processing-reason-${index}`, content: `Переробити ${formatTons(batch.quantityTons)}` })}</article>`).join('') || '<p>Партій сої для переробки поки немає.</p>'}
    </section>
    <a href="#/mapa/hospodarstvo/sklad">Готова продукція — на складі</a>
  </div>`;
}
