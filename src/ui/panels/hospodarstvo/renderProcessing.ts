import { formatMoney, formatTons } from '../../format';
import { getProcessingRecipe } from '../../../data/catalog';
import type { ProcessingView } from '../../selectors/sadyba';

export function renderProcessing(view: ProcessingView): string {
  const recipe = getProcessingRecipe('PR-01');
  if (!view.owned) {
    return `<section><h3>${view.recipeName}</h3><p>Потужність ${recipe.capacityTonsPerGameDay} т/добу · ${formatMoney(recipe.plantPriceUah)}</p><button type="button" class="ui-button ui-button--secondary sell-button" data-build-processing${view.install.enabled ? '' : ' disabled'}>Встановити лінію</button></section>`;
  }
  return `<div class="sadyba-processing">
    <p>${view.operatorHired ? `Оператор переробки у штаті · сьогодні доступно ${view.capacityLeftTons.toFixed(3)} т.` : 'Для запуску лінії потрібен оператор переробки. <a href="#/pratsivnyky/naimannia">Найняти — у «Людях»</a>'}</p>
    <section><h3>Сировина · соя</h3>
      ${view.inputs.map((batch, index) => `<article class="batch-row"><strong>Партія сої ${index + 1}</strong><span>${formatTons(batch.availableTons)} · доступно зараз ${formatTons(batch.quantityTons)}</span><button type="button" class="ui-button ui-button--secondary sell-button" data-process-soy="${batch.batchId}" data-process-quantity="${batch.quantityTons}"${batch.process.enabled ? '' : ' disabled'}>Переробити ${batch.quantityTons.toFixed(3)} т</button></article>`).join('') || '<p>Партій сої для переробки поки немає.</p>'}
    </section>
    <a href="#/mapa/hospodarstvo/sklad">Готова продукція — на складі</a>
  </div>`;
}
