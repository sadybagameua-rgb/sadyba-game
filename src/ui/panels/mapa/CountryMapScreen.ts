import { selectFieldCatalog } from '../../../core/data/fieldCatalog/catalogSelection';
import type { WorldState, WorldStateV40 } from '../../../core/types';
import { ukraineOblasts } from '../../../data/geo/schema';
import dnipro from '../../../data/geo/dnipro.json';
import { formatHa } from '../../format';
import { escapeHtml } from '../../html';
import { navigateMapRoute } from '../../mapHistory';
import { clampView, fullView, isTap, panByPixels, pinchView, screenToWorld, viewBoxOf, zoomAt, type MapWorld, type Point, type PointPair } from '../../selectors/mapView';
import { layoutLabels, pickRegion } from '../../selectors/mapRegions';
import { parcelIdForField, selectCountryOblasts } from '../../selectors/regionPlots';
import { selectMapState, selectMapTint } from '../../selectors/mapState';
import { projectMap } from './projection';
import { selectCountryMarkers } from '../../selectors/logisticsView';
import { updateFarmAttention } from './farmAttention';
import { renderWeatherOverlay } from './weatherOverlay';
import type { MapScreenOptions } from './MapScreenOptions';
import './mapa.css';
import './country.css';

type Options = MapScreenOptions;
const world: MapWorld = { width: 1000, height: 640, minZoom: 1, maxZoom: 4 };
const map = projectMap(ukraineOblasts.features, dnipro.lines as [number, number][][]);
let view = fullView(undefined, world);
let current: { panel: HTMLElement; options: Options; refresh: () => void } | null = null;

export function closeOpenMapPanel(): void {}

export function focusTodoTarget(target: { fieldId?: string; yard?: true }): void {
  if (!current) throw new Error('MAP_NOT_MOUNTED');
  if (target.yard) { current.options.onOpenFarm?.(); return; }
  if (!target.fieldId) return;
  const state = current.options.getState();
  const catalog = selectFieldCatalog(state);
  const parcelId = parcelIdForField(target.fieldId, catalog, state.catalog.startOblastId);
  const parcel = catalog.find((item) => item.id === parcelId);
  if (!parcel) throw new Error(`MAP_FIELD_PARCEL_MISSING:${target.fieldId}`);
  navigateMapRoute({ level: 'PLOT', oblastId: parcel.oblastId, parcelId, tab: 'oglyad' });
}

function countrySignature(state: WorldState, stateV40: WorldStateV40): string {
  return JSON.stringify([state.catalog, state.balance.UAH, state.developmentStage, state.seasonYear,
    state.field.previousCropId, stateV40.calendarDate, stateV40.fields, stateV40.activeTasks, stateV40.riskEvents]);
}

export function renderCountryMap(): string {
  const regions = map.regions.map(({ id, name, path }) =>
    `<path class="mapa-region" data-region="${id}" d="${path}" fill-rule="evenodd" tabindex="0" role="button" aria-label="${escapeHtml(name)}"/>`).join('');
  const labels = map.regions.map(({ id, name }) => `<text data-label="${id}">${escapeHtml(name)}</text>`).join('');
  const list = map.regions.map(({ id, name }) =>
    `<li><button type="button" data-country-region="${id}">${escapeHtml(name)}</button></li>`).join('');
  return `<div class="country-screen"><h1 class="sr-only">Мапа України</h1>
    <svg class="mapa-svg" tabindex="0" role="group" aria-label="Області України" viewBox="0 0 1000 640">
      ${regions}<path class="mapa-river" d="${map.riverPath}"/><rect class="mapa-tint" data-map-tint x="0" y="0" width="${world.width}" height="${world.height}"/>
      <g data-country-weather aria-hidden="true"></g><g class="mapa-labels" aria-hidden="true">${labels}</g><g data-country-badges aria-hidden="true"></g><g data-country-sites aria-hidden="true"></g>
    </svg>
    <div class="sr-only country-list" aria-label="Області України"><ul>${list}</ul></div>
    <div class="mapa-controls" data-ui-chrome role="group" aria-label="Керування мапою">
      <div class="country-layers" data-layers-panel hidden>
        <strong>Шари</strong><p>Області · увімкнено</p>
        <label><input type="checkbox" data-map-weather> Погода на мапі</label>
        <strong>Вигляд мапи</strong>
        <button type="button" class="mapa-control" data-country-control="in">Наблизити</button>
        <button type="button" class="mapa-control" data-country-control="out">Віддалити</button>
        <button type="button" class="mapa-control" data-country-control="reset">Уся Україна</button>
      </div>
      <button type="button" class="mapa-control" data-map-control="yard">Господарство</button>
    </div></div>`;
}

export function mountMapPanel(panel: HTMLElement, options: Options): void {
  if (current?.panel === panel && panel.dataset.mapScreen === 'country') {
    current.options = options;
    current.refresh();
    return;
  }
  panel.dataset.mapScreen = 'country';
  panel.innerHTML = renderCountryMap();
  const screen = panel.querySelector<HTMLElement>('.country-screen');
  const svg = panel.querySelector<SVGSVGElement>('svg');
  const badgeLayer = panel.querySelector<SVGGElement>('[data-country-badges]');
  if (!screen || !svg || !badgeLayer) throw new Error('COUNTRY_MAP_MISSING');
  /** Область малювання SVG без нижнього відступу під док. */
  const contentRect = (): { left: number; top: number; width: number; height: number } => {
    const rect = svg.getBoundingClientRect();
    const style = getComputedStyle(svg);
    const pad = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
    return { left: rect.left + pad('padding-left'), top: rect.top + pad('padding-top'),
      width: Math.max(0, rect.width - pad('padding-left') - pad('padding-right')),
      height: Math.max(0, rect.height - pad('padding-top') - pad('padding-bottom')) };
  };
  let signature = '';
  let values: ReturnType<typeof selectCountryOblasts> = [];
  const scale = (): number => {
    const rect = contentRect();
    const box = viewBoxOf(view, world);
    return Math.min(rect.width / box.width, rect.height / box.height);
  };
  const updateView = (): void => {
    view = clampView(view, world);
    const box = viewBoxOf(view, world);
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    const pxPerUnit = scale();
    if (pxPerUnit <= 0) return;
    const fontPx = Number.parseFloat(getComputedStyle(svg).getPropertyValue('--type-map-label'));
    const positions = layoutLabels(map.regions, view, pxPerUnit, { fontPx, gapPx: 2, startOblastId: options.startOblastId });
    svg.style.setProperty('--mapa-label-unit', String(1 / pxPerUnit));
    svg.querySelectorAll<SVGTextElement>('[data-label]').forEach((label) => {
      const position = positions.get(label.dataset.label ?? '');
      label.style.display = position ? '' : 'none';
      if (position) { label.setAttribute('x', String(position.x)); label.setAttribute('y', String(position.y)); }
    });
    badgeLayer.innerHTML = values.filter((item) => item.mineCount > 0).flatMap((item) => {
      const point = positions.get(item.oblastId);
      if (!point) return [];
      const text = window.innerWidth <= 667 ? String(item.mineCount) : `${item.mineCount} · ${formatHa(item.mineHa)}`;
      return [`<g class="country-badge" transform="translate(${point.x} ${point.y + 16 / pxPerUnit}) scale(${1 / pxPerUnit})">
        <text text-anchor="middle" dominant-baseline="middle">${escapeHtml(text)}</text></g>`];
    }).join('');
    const sitesLayer = svg.querySelector<SVGGElement>('[data-country-sites]');
    if (sitesLayer) sitesLayer.innerHTML = selectCountryMarkers(options.getStateV41?.()).map((marker) => {
      const [x, y] = map.project(marker.lonLat);
      return `<g class="country-site" data-site-marker="${escapeHtml(marker.id)}" data-site-kind="${marker.kind}" transform="translate(${x} ${y}) scale(${1 / pxPerUnit})"><title>${escapeHtml(marker.title)}</title><circle r="5"/></g>`;
    }).join('');
    const occupied = [...badgeLayer.querySelectorAll<SVGTextElement>('text')].map((badge) => badge.getBoundingClientRect());
    const labels = [...svg.querySelectorAll<SVGTextElement>('[data-label]')]
      .filter((label) => label.style.display !== 'none')
      .sort((a, b) => Number(b.dataset.label === options.startOblastId) - Number(a.dataset.label === options.startOblastId));
    for (const label of labels) {
      const rect = label.getBoundingClientRect();
      if (occupied.some((other) => rect.left < other.right + 2 && rect.right + 2 > other.left
        && rect.top < other.bottom + 2 && rect.bottom + 2 > other.top)) label.style.display = 'none';
      else occupied.push(rect);
    }
  };
  const refresh = (): void => {
    const state = current!.options.getState();
    const stateV40 = current!.options.getStateV40?.();
    if (!stateV40) return;
    updateFarmAttention(panel, stateV40);
    panel.querySelector<SVGRectElement>('[data-map-tint]')?.setAttribute('opacity',
      String(selectMapTint(stateV40.calendarDate, stateV40.gameMinute % 1440).opacity));
    const next = countrySignature(state, stateV40);
    if (next !== signature) {
      signature = next;
      values = selectCountryOblasts(state, stateV40, selectFieldCatalog(state));
      const stateByRegion = selectMapState(stateV40).oblasts;
      panel.querySelectorAll<SVGElement>('[data-region]').forEach((element) => {
        const status = values.find((item) => item.oblastId === element.dataset.region);
        if (status) {
          element.dataset.countryStatus = status.status;
          const conditions = stateByRegion.find((item) => item.oblastId === status.oblastId);
          element.setAttribute('aria-label', conditions
            ? `${status.name}: ${status.mineCount} ваших ділянок, ${status.availableCount} доступних; температура ${Math.round(conditions.weather.tMaxC)} градусів`
            : `${status.name}: ${status.availableCount} доступних ділянок`);
        }
      });
      const weatherHost = panel.querySelector<SVGGElement>('[data-country-weather]');
      if (weatherHost) weatherHost.innerHTML = sessionStorage.getItem('sadyba.ui.mapWeather') === 'on'
        ? map.regions.map((region) => {
          const weather = stateByRegion.find((item) => item.oblastId === region.id)?.weather;
          if (!weather) return '';
          return renderWeatherOverlay({ kind: weather.kind, path: region.path, bounds: region.bounds },
            window.matchMedia('(prefers-reduced-motion: reduce)').matches, true)
            .replaceAll('map-weather-clip', `map-weather-clip-${region.id}`);
        }).join('') : '';
    }
    const weatherToggle = panel.querySelector<HTMLInputElement>('[data-map-weather]');
    if (weatherToggle) weatherToggle.checked = sessionStorage.getItem('sadyba.ui.mapWeather') === 'on';
    updateView();
  };
  current = { panel, options, refresh };
  const open = (oblastId: string): void => {
    navigateMapRoute({ level: 'REGION', oblastId });
  };
  const points = new Map<number, Point>();
  let down: Point | null = null;
  let downRegion: string | null = null;
  let startView = view;
  let pinch: { view: typeof view; points: PointPair } | null = null;
  let dragged = false;
  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const point = { x: event.clientX, y: event.clientY };
    points.set(event.pointerId, point);
    svg.setPointerCapture(event.pointerId);
    if (points.size === 1) {
      down = point;
      downRegion = event.target instanceof Element ? event.target.closest<SVGElement>('[data-region]')?.dataset.region ?? null : null;
      startView = view;
      dragged = false;
    }
    else if (points.size === 2) {
      const [a, b] = [...points.values()];
      if (a && b) pinch = { view, points: [a, b] };
      dragged = true;
    }
  });
  svg.addEventListener('pointermove', (event) => {
    if (!points.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    points.set(event.pointerId, point);
    const [a, b] = [...points.values()];
    if (pinch && a && b) view = pinchView(pinch, [a, b], contentRect(), scale(), world);
    else if (down && points.size === 1) {
      if (!isTap(down, point)) dragged = true;
      if (dragged) view = panByPixels(startView, point.x - down.x, point.y - down.y, scale() / view.zoom * startView.zoom, world);
    }
    updateView();
  });
  const endPointer = (event: PointerEvent): void => {
    if (!points.has(event.pointerId)) return;
    const point = { x: event.clientX, y: event.clientY };
    if (event.type === 'pointerup' && points.size === 1 && down && !dragged && isTap(down, point)) {
      const location = screenToWorld(view, contentRect(), down.x, down.y, world);
      const picked = pickRegion(map.regions, location.x, location.y, 2, scale());
      const id = downRegion ?? picked;
      if (id) open(id);
    }
    points.delete(event.pointerId);
    pinch = null;
    downRegion = null;
    down = points.values().next().value ?? null;
    startView = view;
    if (down) dragged = true;
  };
  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);
  svg.addEventListener('wheel', (event) => {
    event.preventDefault();
    view = zoomAt(view, Math.exp(-event.deltaY * 0.002),
      screenToWorld(view, contentRect(), event.clientX, event.clientY, world), world);
    updateView();
  }, { passive: false });
  screen.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const region = event.target.closest<HTMLElement>('[data-country-region]');
    if (region?.dataset.countryRegion) open(region.dataset.countryRegion);
    const control = event.target.closest<HTMLElement>('[data-country-control]')?.dataset.countryControl;
    if (control === 'reset') view = fullView(undefined, world);
    else if (control === 'in' || control === 'out') view = zoomAt(view, control === 'in' ? 1.5 : 1 / 1.5, { x: view.cx, y: view.cy }, world);
    else if (event.target.closest('[data-map-control="yard"]')) current?.options.onOpenFarm?.();
    updateView();
  });
  screen.addEventListener('change', (event) => {
    if (!(event.target instanceof HTMLInputElement) || !event.target.matches('[data-map-weather]')) return;
    sessionStorage.setItem('sadyba.ui.mapWeather', event.target.checked ? 'on' : 'off');
    signature = '';
    refresh();
  });
  svg.addEventListener('keydown', (event) => {
    const target = event.target instanceof Element ? event.target.closest<SVGElement>('[data-region]') : null;
    if (target?.dataset.region && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); open(target.dataset.region); return;
    }
    const delta: Record<string, [number, number]> = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] };
    const movement = delta[event.key];
    if (movement) view = panByPixels(view, movement[0], movement[1], scale(), world);
    else if (event.key === '+' || event.key === '=') view = zoomAt(view, 1.5, { x: view.cx, y: view.cy }, world);
    else if (event.key === '-') view = zoomAt(view, 1 / 1.5, { x: view.cx, y: view.cy }, world);
    else if (event.key === '0') view = fullView(undefined, world);
    else return;
    event.preventDefault(); updateView();
  });
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      if (!svg.isConnected) observer.disconnect();
      else updateView();
    });
    observer.observe(panel);
  }
  refresh();
}
