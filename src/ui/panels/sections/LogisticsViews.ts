import { renderButton, renderModal, renderSegmented } from '../../components';
import { escapeHtml } from '../../html';
import type { HitchOptionView, MachinePlaceView, RouteDialogView, RouteUiState, SitesView } from '../../selectors/logisticsView';

export type SitesTab = 'mine' | 'buy' | 'build';

export function renderMachinePlace(place: MachinePlaceView, unitId: string, canHitchHere: boolean, canDrive: boolean): string {
  return '<div class="machine-place" data-machine-place="' + escapeHtml(unitId) + '">'
    + '<p data-machine-location>' + escapeHtml(place.placeText) + '</p>'
    + (place.tankText ? '<p data-machine-tank>' + escapeHtml(place.tankText) + '</p>' : '')
    + (place.hitchText ? '<p data-machine-hitch>' + escapeHtml(place.hitchText) + '</p>' : '')
    + '<div class="machine-place-actions">'
    + (canHitchHere ? renderButton({ className: 'staff-action secondary', attributes: ' data-hitch-open', content: 'Причепити…' }) : '')
    + (canDrive ? renderButton({ className: 'staff-action secondary', attributes: ' data-route-open', content: 'Поїхати…' }) : '')
    + '</div></div>';
}

export function renderHitchList(options: readonly HitchOptionView[]): string {
  if (!options.length) return '<div class="machine-hitch-list" data-hitch-list><p>Знарядь у парку немає.</p></div>';
  return '<div class="machine-hitch-list" data-hitch-list role="group" aria-label="Причепити знаряддя">'
    + options.map((option, index) => option.hitched
      ? renderButton({ className: 'staff-action secondary', attributes: ' data-unhitch="' + escapeHtml(option.unitId) + '"', content: 'Відчепити ' + escapeHtml(option.name) })
      : renderButton({ className: 'staff-action', attributes: ' data-hitch-pick="' + escapeHtml(option.unitId) + '"', availability: option.availability, reasonId: 'hitch-reason-' + index, content: 'Причепити ' + escapeHtml(option.name) })).join('')
    + renderButton({ className: 'staff-action secondary', attributes: ' data-hitch-close', content: 'Готово' })
    + '</div>';
}

export function renderRouteDialog(view: RouteDialogView, ui: RouteUiState): string {
  const option = (value: string, label: string, selected: boolean) => '<option value="' + escapeHtml(value) + '"' + (selected ? ' selected' : '') + '>' + escapeHtml(label) + '</option>';
  const content = '<div class="machine-work-form route-form">'
    + '<p>' + escapeHtml(view.placeText) + '</p>'
    + '<label>Через АЗС<select data-route-station>' + option('', 'Без заправки', ui.stationId === null) + view.stations.map((item) => option(item.value, item.label, item.value === ui.stationId)).join('') + '</select></label>'
    + (ui.stationId ? '<label class="route-refuel"><input type="checkbox" data-route-refuel' + (ui.refuel ? ' checked' : '') + '> Заправити до повного</label>' : '')
    + '<label>Куди<select data-route-destination>' + option('', 'Оберіть, куди їхати', ui.destination === null) + view.destinations.map((item) => option(item.value, item.label, item.value === ui.destination)).join('') + '</select></label>'
    + (view.legs.length ? '<ol class="route-legs" data-route-legs>' + view.legs.map((leg) => '<li>' + escapeHtml(leg.text) + '</li>').join('') + '</ol>' : '')
    + (view.warning ? '<p class="route-warning" role="status" data-route-warning>' + escapeHtml(view.warning) + '</p>'
      + (view.viaStationId ? renderButton({ className: 'staff-action secondary', attributes: ' data-route-via-station="' + escapeHtml(view.viaStationId) + '"', content: 'Маршрут через АЗС' }) : '') : '')
    + (view.totalText ? '<p data-route-total><strong>' + escapeHtml(view.totalText) + '</strong></p>' : '')
    + '<p>Їде тракторист своїм ходом; знаряддя їде причепленим.</p>'
    + renderButton({ className: 'staff-action', attributes: ' data-route-go', availability: view.action, reasonId: 'route-go-reason', content: 'Поїхати' })
    + renderButton({ className: 'staff-action secondary', attributes: ' data-route-close', content: 'Скасувати' })
    + '</div>';
  return renderModal({ overlayClass: 'machine-work-overlay', dialogClass: 'machine-work-dialog', labelledBy: 'route-title',
    header: '<h2 id="route-title">Поїхати · ' + escapeHtml(view.machineName) + '</h2>', content });
}

export function renderSites(view: SitesView, tab: SitesTab): string {
  const tabs = renderSegmented({
    label: 'Склади й ангари', dataAttr: 'data-sites-tab', items: [
      { id: 'mine', label: 'Мої об\'єкти', active: tab === 'mine' },
      { id: 'buy', label: 'Купити готовий', active: tab === 'buy' },
      { id: 'build', label: 'Збудувати', active: tab === 'build' },
    ],
  });
  const body = tab === 'mine'
    ? (view.owned.map((site) => '<article class="batch-row" data-site-owned="' + escapeHtml(site.siteId) + '"><div><strong>' + escapeHtml(site.name) + '</strong><small>' + escapeHtml(site.kindText) + '</small><small>' + escapeHtml(site.statusText) + '</small><small>' + escapeHtml(site.machinesText) + '</small></div></article>').join('')
      || '<p>Ще немає ангара — техніка стоятиме просто неба й зношуватиметься швидше.</p>')
    : tab === 'buy'
      ? (view.forSale.map((site, index) => '<article class="batch-row" data-site-sale="' + escapeHtml(site.siteId) + '"><div><strong>' + escapeHtml(site.name) + '</strong><small>' + escapeHtml(site.detailText) + '</small></div><div>'
        + renderButton({ className: 'sell-button', attributes: ' data-site-buy="' + escapeHtml(site.siteId) + '"', availability: site.availability, reasonId: 'site-buy-reason-' + index, content: 'Купити · ' + escapeHtml(site.priceText) }) + '</div></article>').join('')
        || '<p>' + (view.hasPoints ? 'Зараз у продажу нічого немає.' : 'У цій області ще немає готових ангарів і складів.') + '</p>')
      : (view.build.map((field) => '<article class="batch-row" data-site-build-field="' + escapeHtml(field.fieldId) + '"><div><strong>На своїй ділянці · ' + escapeHtml(field.fieldName) + '</strong></div><div>'
        + field.types.map((type, index) => renderButton({ className: 'sell-button', attributes: ' data-site-build="' + escapeHtml(type.id) + '" data-site-field="' + escapeHtml(field.fieldId) + '"', availability: type.availability, reasonId: 'site-build-reason-' + field.fieldId + '-' + index, content: escapeHtml(type.label) })).join('')
        + '</div></article>').join('') || '<p>Будувати можна лише на власній ділянці. Оренда не дає права будувати.</p>');
  const tanks = '<section class="sites-tanks"><h4>Паливні ємності · ' + escapeHtml(view.dealerText) + '</h4>' + view.tanks.map((tank, index) => '<p>' + escapeHtml(tank.name) + ' · ' + escapeHtml(tank.priceText) + '</p>'
    + renderButton({ className: 'sell-button', attributes: ' data-tank-buy="' + escapeHtml(tank.id) + '"', availability: { enabled: false, reason: tank.reason, nextStep: null }, reasonId: 'tank-reason-' + index, content: 'Купити ємність' })).join('') + '</section>';
  return '<section class="sites-panel" data-sites><h3>Склади й ангари</h3>' + tabs + '<div class="sites-body" data-sites-body="' + tab + '">' + body + '</div>' + tanks
    + '<p>Пальне купують лише на АЗС: техніка заїжджає туди сама. Спільного бака більше немає — у кожної машини свій.</p></section>';
}
