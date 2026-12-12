import { selectFieldCatalog } from '../../../../core/data/fieldCatalog/catalogSelection';
import { ukraineOblasts } from '../../../../data/geo/schema';
import { renderSheet } from '../../../components/Sheet';
import { formatFieldCount, formatMoney } from '../../../format';
import { escapeHtml } from '../../../html';
import { mapRouteHash } from '../../../mapRoute';
import { regionViewMemory } from '../../../mapViewMemory';
import { selectOblastLandRefs } from '../../../selectors/oblastFields';
import { selectRegionPlots } from '../../../selectors/regionPlots';
import { clampView, fitBounds, fullView, isTap, panByPixels, pinchView, screenToWorld, viewBoxOf, zoomAt,
  type MapRect, type MapView, type MapWorld, type Point, type PointPair } from '../../../selectors/mapView';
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
  const plotBounds = (plot: (typeof regionPlots.plots)[number]): MapRect => {
    const [x, y] = projection.project(plot.anchor);
    const xs = plot.shape.map(([px]) => x + px);
    const ys = plot.shape.map(([, py]) => y + py);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
  };
  const pixelsPerUnit = (mapView: MapView = view): number => {
    const rect = svg.getBoundingClientRect();
    const box = viewBoxOf(mapView, world);
    return Math.min(rect.width / box.width, rect.height / box.height);
  };
  const initialScale = pixelsPerUnit();
  const smallest = Math.min(...regionPlots.plots.map((plot) => {
    const bounds = plotBounds(plot);
    return Math.min(bounds.width, bounds.height);
  }));
  if (Number.isFinite(smallest) && smallest > 0 && initialScale > 0) {
    world.maxZoom = Math.max(world.maxZoom, 120 / (smallest * initialScale));
  }
  const stored = regionViewMemory.get(region.id);
  const initialPlots = regionPlots.plots.filter((plot) => plot.fieldId !== null);
  view = stored ? clampView(stored, world)
    : fitBounds((initialPlots.length ? initialPlots : regionPlots.plots).map(plotBounds), undefined, undefined, world);
  const updateView = (): void => {
    view = clampView(view, world);
    const box = viewBoxOf(view, world);
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    regionViewMemory.set(region.id, view);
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
      const bounds = regionPlots.plots.filter((plot) => plot.fieldId !== null).map(plotBounds);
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
  const pointers = new Map<number, Point>();
  let down: Point | null = null;
  let startView = view;
  let startScale = pixelsPerUnit();
  let pinch: { view: MapView; points: PointPair } | null = null;
  let dragged = false;
  let suppressClick = false;
  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    svg.setPointerCapture(event.pointerId);
    if (pointers.size === 1) {
      down = point;
      startView = view;
      startScale = pixelsPerUnit();
      dragged = false;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      if (a && b) pinch = { view, points: [a, b] };
      startScale = pixelsPerUnit();
      dragged = true;
    }
  });
  svg.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    const [a, b] = [...pointers.values()];
    if (pinch && a && b) view = pinchView(pinch, [a, b], svg.getBoundingClientRect(), startScale, world);
    else if (down && pointers.size === 1) {
      if (!isTap(down, point)) dragged = true;
      if (dragged && startScale > 0) view = panByPixels(startView, point.x - down.x, point.y - down.y, startScale, world);
    }
    updateView();
  });
  const finishPointer = (event: PointerEvent): void => {
    if (!pointers.has(event.pointerId)) return;
    suppressClick ||= dragged;
    pointers.delete(event.pointerId);
    pinch = null;
    down = pointers.values().next().value ?? null;
    startView = view;
    startScale = pixelsPerUnit();
    if (down) dragged = true;
    else window.setTimeout(() => { suppressClick = false; }, 0);
    updateView();
  };
  svg.addEventListener('pointerup', finishPointer);
  svg.addEventListener('pointercancel', finishPointer);
  svg.addEventListener('click', (event) => {
    if (!suppressClick) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick = false;
  }, true);
  svg.addEventListener('wheel', (event) => {
    event.preventDefault();
    const anchor = screenToWorld(view, svg.getBoundingClientRect(), event.clientX, event.clientY, world);
    view = zoomAt(view, Math.exp(-event.deltaY * 0.002), anchor, world);
    updateView();
  }, { passive: false });
  svg.addEventListener('keydown', (event) => {
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80],
    };
    const direction = directions[event.key];
    if (direction) view = panByPixels(view, direction[0], direction[1], pixelsPerUnit(), world);
    else if (event.key === '+' || event.key === '=') view = zoomAt(view, 1.5, { x: view.cx, y: view.cy }, world);
    else if (event.key === '-') view = zoomAt(view, 1 / 1.5, { x: view.cx, y: view.cy }, world);
    else if (event.key === '0') view = fullView(undefined, world);
    else return;
    event.preventDefault();
    updateView();
  });
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      if (!svg.isConnected) observer.disconnect();
      else updateView();
    });
    observer.observe(svg);
  }
  updateView();
}
