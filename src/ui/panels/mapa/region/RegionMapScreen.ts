import { selectFieldCatalog } from '../../../../core/data/fieldCatalog/catalogSelection';
import { ukraineOblasts } from '../../../../data/geo/schema';
import { renderSheet } from '../../../components/Sheet';
import { formatFieldCount, formatMoney } from '../../../format';
import { escapeHtml } from '../../../html';
import { mapRouteHash } from '../../../mapRoute';
import { selectOblastLandRefs } from '../../../selectors/oblastFields';
import { selectRegionPlots } from '../../../selectors/regionPlots';
import { fitBounds, fullView, viewBoxOf, zoomAt, type MapWorld } from '../../../selectors/mapView';
import { formatRain, formatTemperature, selectOblastWeather } from '../../../selectors/weather';
import type { mountMapPanel } from '../CountryMapScreen';
import { projectRegion } from './regionProjection';
import './region.css';

type Options = Parameters<typeof mountMapPanel>[1] & { oblastId: string };
let active: { panel: HTMLElement; oblastId: string; options: Options; closeDetails: () => void } | null = null;

export function closeOpenMapPanel(): void {
  active?.closeDetails();
}

export function mountRegionMapScreen(panel: HTMLElement, options: Options): void {
  if (active?.panel === panel && active.oblastId === options.oblastId && panel.dataset.mapScreen === 'region') {
    active.options = options;
    return;
  }
  const region = ukraineOblasts.features.find((item) => item.id === options.oblastId);
  if (!region) throw new Error(`MAP_OBLAST_UNKNOWN:${options.oblastId}`);
  const state = options.getState();
  const stateV40 = options.getStateV40?.();
  if (!stateV40) throw new Error('MAP_STATE_V40_MISSING');
  const catalog = selectFieldCatalog(state);
  const regionPlots = selectRegionPlots(state, stateV40, catalog, region.id);
  const projection = projectRegion(region, catalog.filter((item) => item.oblastId === region.id));
  const world: MapWorld = {
    width: projection.bounds.maxX, height: projection.bounds.maxY, minZoom: 1, maxZoom: 8,
  };
  let view = fullView(undefined, world);
  const mine = regionPlots.plots.filter((plot) => plot.fieldId !== null).length;
  const available = regionPlots.plots.length - mine;
  panel.dataset.mapScreen = 'region';
  panel.innerHTML = `<section class="region-screen" data-region-screen="${escapeHtml(region.id)}">
    <header class="region-toolbar" data-ui-chrome>
      <button type="button" class="mapa-control" data-region-back>‹ Україна</button>
      <h1>${escapeHtml(region.name)} · карта області</h1>
      <input type="search" class="region-search" placeholder="Пошук ділянки" aria-label="Пошук ділянки області">
      <button type="button" class="mapa-control" data-region-about>Про область</button>
    </header>
    <svg class="region-map" role="img" aria-label="Карта ${escapeHtml(region.name)} області: ${mine} ваших ділянок, ${available} доступних" tabindex="0">
      ${projection.neighbors.map((item) => `<path class="region-neighbor" d="${item.path}" fill-rule="evenodd"/>`).join('')}
      <path class="region-boundary" d="${projection.path}" fill-rule="evenodd"/>
    </svg>
    ${regionPlots.plots.length ? '' : '<div class="region-empty" role="status">У цій області зараз немає ділянок для оренди чи купівлі <button type="button" class="mapa-control" data-region-back>‹ Україна</button></div>'}
    <div class="region-controls" data-ui-chrome>
      <button type="button" class="mapa-control mapa-map-control" data-region-zoom="in" aria-label="Збільшити">+</button>
      <button type="button" class="mapa-control mapa-map-control" data-region-zoom="out" aria-label="Зменшити">−</button>
      <button type="button" class="mapa-control" data-region-my-fields>Мої поля</button>
      <button type="button" class="mapa-control" data-map-control="yard">Господарство</button>
    </div>
    <div class="region-details-host" data-region-details></div>
  </section>`;
  const svg = panel.querySelector<SVGSVGElement>('.region-map');
  const screen = panel.querySelector<HTMLElement>('.region-screen');
  const details = panel.querySelector<HTMLElement>('[data-region-details]');
  if (!screen || !svg || !details) throw new Error('REGION_MAP_MISSING');
  const updateView = (): void => {
    const box = viewBoxOf(view, world);
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
  };
  const closeDetails = (): void => {
    details.innerHTML = '';
  };
  active = { panel, oblastId: region.id, options, closeDetails };
  const openDetails = (): void => {
    const currentState = active!.options.getState();
    const refs = selectOblastLandRefs(region.id);
    const weather = selectOblastWeather(currentState, region.id);
    const content = `<p>Погода сьогодні · ${escapeHtml(weather.stationName)} · ${escapeHtml(weather.label)} · ${formatTemperature(weather.tMaxC)} / ${formatTemperature(weather.tMinC)} · ${formatRain(weather.rainMm)} · ${escapeHtml(weather.normalLine)}</p>
      <p>${formatFieldCount(catalog.filter((item) => item.oblastId === region.id).length)}</p>
      <p>Довідкова ціна: ${formatMoney(refs.price.uahPerHa)}/га (${escapeHtml(refs.price.label)})</p>
      <p>Довідкова оренда: ${formatMoney(refs.rent.uahPerHaYear)}/га/рік (${escapeHtml(refs.rent.label)})</p>
      ${regionPlots.hiddenLockedCount ? `<p>Ще ${regionPlots.hiddenLockedCount} ділянок відкриються з розвитком господарства</p>` : ''}`;
    details.innerHTML = renderSheet({ id: 'region-details', title: 'Про область', titleId: 'region-details-title',
      state: 'half', size: 'narrow', content, closable: true });
    details.querySelector<HTMLButtonElement>('[data-sheet-close]')?.focus({ preventScroll: true });
  };
  screen.addEventListener('click', (event) => {
    if (!(event.target instanceof Element) || panel.dataset.mapScreen !== 'region') return;
    if (event.target.closest('[data-region-back]')) window.location.hash = mapRouteHash({ level: 'COUNTRY' });
    else if (event.target.closest('[data-region-about]')) openDetails();
    else if (event.target.closest('[data-sheet-close="region-details"]')) {
      closeDetails();
      panel.querySelector<HTMLButtonElement>('[data-region-about]')?.focus({ preventScroll: true });
    } else if (event.target.closest('[data-map-control="yard"]')) active?.options.onOpenFarm?.();
    else if (event.target.closest('[data-region-my-fields]')) {
      const bounds = regionPlots.plots.filter((plot) => plot.fieldId !== null).map((plot) => {
        const [x, y] = projection.project(plot.anchor);
        const xs = plot.shape.map(([px]) => x + px);
        const ys = plot.shape.map(([, py]) => y + py);
        const left = Math.min(...xs);
        const top = Math.min(...ys);
        return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
      });
      view = fitBounds(bounds, undefined, undefined, world);
      updateView();
    }
    else {
      const zoom = event.target.closest<HTMLElement>('[data-region-zoom]')?.dataset.regionZoom;
      if (zoom) {
        view = zoomAt(view, zoom === 'in' ? 1.5 : 1 / 1.5, { x: view.cx, y: view.cy }, world);
        updateView();
      }
    }
  });
  screen.addEventListener('keydown', (event) => {
    if (panel.dataset.mapScreen !== 'region' || event.key !== 'Escape' || !details.hasChildNodes()) return;
    event.preventDefault();
    event.stopPropagation();
    closeDetails();
    panel.querySelector<HTMLButtonElement>('[data-region-about]')?.focus({ preventScroll: true });
  });
  updateView();
}
