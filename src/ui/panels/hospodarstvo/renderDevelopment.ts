import { formatLiters, formatMoney, formatPricePerTon, formatTons } from '../../format';
import type { DevelopmentView } from '../../selectors/sadyba';
import { renderButton } from '../../components/Button';

export function renderDevelopment(view: DevelopmentView): string {
  return `<section class="sadyba-development">
    <h3>Рівень ${view.stage} · ${view.stageName}</h3>
    <p>${formatTons(view.deliveredTons)} доставлено</p>
    <p>Відкриті регіони: ${view.unlockedRegions.join(' · ')}</p>
    ${view.nextStage
      ? `<article><strong>Наступний рівень · ${view.nextStage.name}</strong><p>Потрібно доставити ${formatTons(view.nextStage.requirementTons)} · ${formatMoney(view.nextStage.costUah)}</p>${renderButton({ className: 'sell-button', attributes: ` data-upgrade-stage="${view.nextStage.stage}"`, availability: view.nextStage.upgrade, reasonId: 'development-upgrade-reason', content: 'Розвинути' })}</article>`
      : '<p>Досягнуто найвищого рівня розвитку.</p>'}
    <article data-delivery-card tabindex="-1"><h3>Маршрут до ${view.route.destination}</h3>
      <p>${view.route.distanceKmOneWay} км в один бік · ${formatLiters(view.route.fuelLiters)} дизеля · ${formatMoney(view.route.fuelCostUah)} за каталогом · запас ${formatLiters(view.route.fuelStockLiters)}</p>
      <p>${view.route.status}</p>
      ${view.route.available
        ? view.route.batches.map((batch, index) => `<div class="batch-row"><div><strong>${batch.cropName}</strong><small>${formatTons(batch.availableTons)} вільно · до ${formatTons(batch.quantityTons)} за рейс · ${formatPricePerTon(batch.routePriceUahPerTon)} у пункті призначення</small></div>${renderButton({ className: 'sell-button', attributes: ` data-deliver="${batch.batchId}" data-deliver-quantity="${batch.quantityTons}"`, availability: batch.deliver, reasonId: `delivery-reason-${index}`, content: `Відправити ${formatTons(batch.quantityTons)}` })}</div>`).join('') || '<p>Немає вільного зерна для доставки.</p>'
        : `<p>Маршрут відкриється на рівні ${view.route.requiredDevelopmentStage}.</p>`}
    </article>
  </section>`;
}
