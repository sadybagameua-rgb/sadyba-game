import { formatGameDate, formatMoney, formatTons } from '../../format';
import type { InputStorageView } from '../../selectors/inputStorage';
import type { StorageView } from '../../selectors/sadyba';
import { renderInputStorage } from './renderInputStorage';

function formatExpiry(expiresAtMinute: number): string {
  const date = new Date(Date.UTC(2026, 2, 1) + expiresAtMinute * 60_000).toISOString().slice(0, 10);
  return formatGameDate(date);
}

export function renderStorage(view: StorageView, inputStorage?: InputStorageView): string {
  const { fuel } = view;
  const fuelPct = Math.min(100, Math.max(0, fuel.liters / fuel.capacityLiters * 100));
  return `<div class="sadyba-storage">
    ${inputStorage ? renderInputStorage(inputStorage) : ''}
    <section><h3>Пальне</h3>
      <p>Спільний бак ${fuel.liters.toLocaleString('uk-UA', { maximumFractionDigits: 1 })} / ${fuel.capacityLiters} л</p>
      <div class="sadyba-stock-meter" role="progressbar" aria-label="Запас пального" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${fuelPct}"><span style="transform:scaleX(${fuelPct / 100})"></span></div>
      <p>Поточна ціна: ${fuel.buy.priceText}</p>
      <p>Попит гравця підіймає ціну (<a href="#/bazar">Базар</a>).</p>
      <button type="button" class="ui-button ui-button--secondary sell-button" data-buy-fuel="${fuel.buy.liters.toFixed(3)}"${fuel.buy.enabled ? '' : ' disabled'}>${fuel.buy.liters > 0 ? `Купити ${fuel.buy.liters.toFixed(3)} л · ${fuel.buy.costText}` : 'Бак заповнений'}</button>
    </section>
    <section><h3>Зерно</h3>
      ${view.grainBatches.map((batch) => `<article class="batch-row"><div><strong>${batch.cropName}</strong><small>${batch.qualityPct}% якості · ${batch.availableTons.toFixed(3)} т вільно${batch.reservedTons > 0 ? ` · ${batch.reservedTons.toFixed(3)} т у рейсі` : ''}</small>
        <small>Ціна сьогодні ${formatMoney(batch.priceTodayUahPerTon)}/т · середня за 30 діб ${formatMoney(batch.average30DayUahPerTon)}/т</small></div>
        <div><button type="button" class="ui-button ui-button--secondary sell-button" data-sell="${batch.batchId}"${batch.sell.enabled ? '' : ' disabled'}>Продати</button><a class="sell-button" href="#/bazar">На Базар</a></div></article>`).join('') || '<p>Зерна на складі поки немає.</p>'}
    </section>
    <section><h3>Яйця</h3>
      ${view.eggBatches.map((batch) => `<article class="batch-row"><div><strong>${batch.quantityThousands.toFixed(3)} тис.</strong><small>Придатні до ${formatExpiry(batch.expiresAtMinute)}</small></div><button type="button" class="ui-button ui-button--secondary sell-button" data-sell-eggs="${batch.batchId}"${batch.sell.enabled ? '' : ' disabled'}>Продати</button></article>`).join('') || '<p>Яєць на складі поки немає.</p>'}
    </section>
    <section><h3>Готова продукція</h3>
      ${view.processed.map((batch) => `<article class="batch-row"><div><strong>${batch.name}</strong><small>${formatTons(batch.quantityTons)} · ${batch.priceText}</small></div><button type="button" class="ui-button ui-button--secondary sell-button" data-sell-processed="${batch.batchId}"${batch.sell.enabled ? '' : ' disabled'}>Продати</button></article>`).join('') || '<p>Готової продукції поки немає.</p>'}
    </section>
  </div>`;
}
