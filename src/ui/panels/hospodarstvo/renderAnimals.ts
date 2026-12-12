import { formatMoney } from '../../format';
import { getInfrastructure } from '../../../data/catalog';
import type { AnimalsView } from '../../selectors/sadyba';

export function renderAnimals(view: AnimalsView): string {
  if (!view.owned) {
    const house = getInfrastructure('INF-11');
    return `<section class="sadyba-animals"><h3>Збудуйте пташник</h3><p>Місткість ${view.capacityHeads.toLocaleString('uk-UA')} голів · ${formatMoney(house.priceUah)}</p><button type="button" class="ui-button ui-button--secondary sell-button" data-build-poultry${view.build.enabled ? '' : ' disabled'}>Збудувати</button></section>`;
  }
  return `<section class="sadyba-animals">
    <div class="sadyba-stats">
      <div class="stat-tile"><span>Поголів’я</span><strong>${view.heads} гол.</strong></div>
      <div class="stat-tile"><span>Корм</span><strong>${view.feedKg.toFixed(1)} кг</strong></div>
      <div class="stat-tile"><span>Вода</span><strong>${view.waterCubicMeters.toFixed(2)} м³</strong></div>
      <div class="stat-tile"><span>Здоров’я</span><strong>${view.healthPct === null ? 'Без поголів’я' : `${view.healthPct}%`}</strong></div>
    </div>
    <div class="sadyba-actions">
      <button type="button" class="ui-button ui-button--secondary sell-button" data-buy-layers="${view.buyLayers.heads}"${view.buyLayers.enabled ? '' : ' disabled'}>Придбати несучок · до ${view.buyLayers.heads} гол. · ${formatMoney(view.layerPriceEachUah)}/гол.</button>
      <button type="button" class="ui-button ui-button--secondary sell-button" data-buy-feed="${view.buyFeed.quantityKg}"${view.buyFeed.enabled ? '' : ' disabled'}>Купити корм · до ${view.buyFeed.quantityKg.toFixed(0)} кг · ${formatMoney(view.feedPricePerTonUah)}/т</button>
      <button type="button" class="ui-button ui-button--secondary sell-button" data-buy-water="${view.buyWater.quantityCubicMeters}"${view.buyWater.enabled ? '' : ' disabled'}>Купити воду · до ${view.buyWater.quantityCubicMeters.toFixed(1)} м³ · ${formatMoney(view.waterPricePerCubicMeterUah)}/м³</button>
    </div>
    <a href="#/mapa/hospodarstvo/sklad">Яйця — на складі</a>
  </section>`;
}
