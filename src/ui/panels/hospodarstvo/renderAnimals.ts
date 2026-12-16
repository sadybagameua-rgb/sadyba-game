import { formatMoney, formatNumber, formatPercent, formatPricePerTon } from '../../format';
import { getInfrastructure } from '../../../data/catalog';
import type { AnimalsView } from '../../selectors/sadyba';
import { renderButton } from '../../components/Button';

export function renderAnimals(view: AnimalsView): string {
  if (!view.owned) {
    const house = getInfrastructure('INF-11');
    return `<section class="sadyba-animals"><h3>Збудуйте пташник</h3><p>Місткість ${formatNumber(view.capacityHeads, 0)} голів · ${formatMoney(house.priceUah)}</p>${renderButton({ className: 'sell-button', attributes: ' data-build-poultry', availability: view.build, reasonId: 'poultry-build-reason', content: 'Збудувати' })}</section>`;
  }
  return `<section class="sadyba-animals">
    <div class="sadyba-stats">
      <div class="stat-tile"><span>Поголів’я</span><strong>${view.heads} гол.</strong></div>
      <div class="stat-tile"><span>Корм</span><strong>${formatNumber(view.feedKg, 1)} кг</strong></div>
      <div class="stat-tile"><span>Вода</span><strong>${formatNumber(view.waterCubicMeters)} м³</strong></div>
      <div class="stat-tile"><span>Здоров’я</span><strong>${view.healthPct === null ? 'Без поголів’я' : formatPercent(view.healthPct)}</strong></div>
    </div>
    <div class="sadyba-actions">
      ${renderButton({ className: 'sell-button', attributes: ` data-buy-layers="${view.buyLayers.heads}"`, availability: view.buyLayers, reasonId: 'layers-buy-reason', content: `Придбати несучок · до ${view.buyLayers.heads} гол. · ${formatMoney(view.layerPriceEachUah)}/гол.` })}
      ${renderButton({ className: 'sell-button', attributes: ` data-buy-feed="${view.buyFeed.quantityKg}"`, availability: view.buyFeed, reasonId: 'feed-buy-reason', content: `Купити корм · до ${formatNumber(view.buyFeed.quantityKg, 0)} кг · ${formatPricePerTon(view.feedPricePerTonUah)}` })}
      ${renderButton({ className: 'sell-button', attributes: ` data-buy-water="${view.buyWater.quantityCubicMeters}"`, availability: view.buyWater, reasonId: 'water-buy-reason', content: `Купити воду · до ${formatNumber(view.buyWater.quantityCubicMeters, 1)} м³ · ${formatMoney(view.waterPricePerCubicMeterUah)}/м³` })}
    </div>
    <a href="#/mapa/hospodarstvo/sklad">Яйця — на складі</a>
  </section>`;
}
