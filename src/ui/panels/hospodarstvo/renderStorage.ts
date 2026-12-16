import { formatGameDate, formatLiters, formatNumber, formatPercent, formatPricePerTon, formatTons } from '../../format';
import type { InputStorageView } from '../../selectors/inputStorage';
import type { StorageView } from '../../selectors/sadyba';
import { renderInputStorage } from './renderInputStorage';
import { renderButton } from '../../components/Button';
import { dateForGameMinute } from '../../../core/calendar';

function formatExpiry(expiresAtMinute: number): string {
  return formatGameDate(dateForGameMinute(expiresAtMinute));
}

export function renderStorage(view: StorageView, inputStorage?: InputStorageView, sitesHtml?: string): string {
  const { fuel } = view;
  const fuelPct = Math.min(100, Math.max(0, fuel.liters / fuel.capacityLiters * 100));
  return `<div class="sadyba-storage">
    ${sitesHtml ?? ''}
    ${inputStorage ? renderInputStorage(inputStorage) : ''}
    ${sitesHtml ? '' : `<section><h3>Пальне</h3>
      <p>Спільний бак ${formatLiters(fuel.liters)} / ${formatLiters(fuel.capacityLiters)}</p>
      <div class="sadyba-stock-meter" role="progressbar" aria-label="Запас пального" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${fuelPct}"><span style="transform:scaleX(${fuelPct / 100})"></span></div>
      <p>Поточна ціна: ${fuel.buy.priceText}</p>
      <p>Попит гравця підіймає ціну (<a href="#/bazar">Базар</a>).</p>
      ${renderButton({ className: 'sell-button', attributes: ` data-buy-fuel="${fuel.buy.liters.toFixed(3)}"`, availability: fuel.buy, reasonId: 'fuel-buy-reason', content: fuel.buy.liters > 0 ? `Купити ${formatLiters(fuel.buy.liters)} · ${fuel.buy.costText}` : 'Бак заповнений' })}
    </section>`}
    <section><h3>Зерно</h3>
      ${view.grainBatches.map((batch, index) => `<article class="batch-row"><div><strong>${batch.cropName}</strong><small>${formatPercent(batch.qualityPct)} якості · ${formatTons(batch.availableTons)} вільно${batch.reservedTons > 0 ? ` · ${formatTons(batch.reservedTons)} у рейсі` : ''}</small>
        <small>Ціна сьогодні ${formatPricePerTon(batch.priceTodayUahPerTon)} · середня за 30 діб ${formatPricePerTon(batch.average30DayUahPerTon)}</small></div>
        <div>${renderButton({ className: 'sell-button', attributes: ` data-sell="${batch.batchId}"`, availability: batch.sell, reasonId: `grain-sell-reason-${index}`, content: 'Продати' })}<a class="sell-button" href="#/bazar">На Базар</a></div></article>`).join('') || '<p>Зерна на складі поки немає.</p>'}
    </section>
    <section><h3>Яйця</h3>
      ${view.eggBatches.map((batch, index) => `<article class="batch-row"><div><strong>${formatNumber(batch.quantityThousands, 3)} тис.</strong><small>Придатні до ${formatExpiry(batch.expiresAtMinute)}</small></div>${renderButton({ className: 'sell-button', attributes: ` data-sell-eggs="${batch.batchId}"`, availability: batch.sell, reasonId: `eggs-sell-reason-${index}`, content: 'Продати' })}</article>`).join('') || '<p>Яєць на складі поки немає.</p>'}
    </section>
    <section><h3>Готова продукція</h3>
      ${view.processed.map((batch, index) => `<article class="batch-row"><div><strong>${batch.name}</strong><small>${formatTons(batch.quantityTons)} · ${batch.priceText}</small></div>${renderButton({ className: 'sell-button', attributes: ` data-sell-processed="${batch.batchId}"`, availability: batch.sell, reasonId: `processed-sell-reason-${index}`, content: 'Продати' })}</article>`).join('') || '<p>Готової продукції поки немає.</p>'}
    </section>
  </div>`;
}
