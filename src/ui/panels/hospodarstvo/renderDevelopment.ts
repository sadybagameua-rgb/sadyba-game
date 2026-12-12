import { formatMoney } from '../../format';
import type { DevelopmentView } from '../../selectors/sadyba';

export function renderDevelopment(view: DevelopmentView): string {
  return `<section class="sadyba-development">
    <h3>Рівень ${view.stage} · ${view.stageName}</h3>
    <p>${view.deliveredTons.toFixed(1)} т доставлено</p>
    <p>Відкриті регіони: ${view.unlockedRegions.join(' · ')}</p>
    ${view.nextStage
      ? `<article><strong>Наступний рівень · ${view.nextStage.name}</strong><p>Потрібно доставити ${view.nextStage.requirementTons} т · ${formatMoney(view.nextStage.costUah)}</p><button type="button" class="ui-button ui-button--secondary sell-button" data-upgrade-stage="${view.nextStage.stage}"${view.nextStage.upgrade.enabled ? '' : ' disabled'}>Розвинути</button></article>`
      : '<p>Досягнуто найвищого рівня розвитку.</p>'}
    <article><h3>Маршрут до ${view.route.destination}</h3>
      <p>${view.route.distanceKmOneWay} км в один бік · ${view.route.fuelLiters.toFixed(1)} л дизеля · ${formatMoney(view.route.fuelCostUah)} за каталогом · запас ${view.route.fuelStockLiters.toFixed(1)} л</p>
      <p>${view.route.status}</p>
      ${view.route.available
        ? view.route.batches.map((batch) => `<div class="batch-row"><div><strong>${batch.cropName}</strong><small>${batch.availableTons.toFixed(3)} т вільно · до ${batch.quantityTons.toFixed(3)} т за рейс · ${formatMoney(batch.routePriceUahPerTon)}/т у пункті призначення</small></div><button type="button" class="ui-button ui-button--secondary sell-button" data-deliver="${batch.batchId}" data-deliver-quantity="${batch.quantityTons}"${batch.deliver.enabled ? '' : ' disabled'}>Відправити ${batch.quantityTons.toFixed(3)} т</button></div>`).join('') || '<p>Немає вільного зерна для доставки.</p>'
        : `<p>Маршрут відкриється на рівні ${view.route.requiredDevelopmentStage}.</p>`}
    </article>
  </section>`;
}
