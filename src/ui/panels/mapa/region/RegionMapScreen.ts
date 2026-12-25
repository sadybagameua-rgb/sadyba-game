import { selectFieldCatalog } from '../../../../core/data/fieldCatalog/catalogSelection';
import { weatherForDate, weatherKind } from '../../../../core/weather';
import { ukraineOblasts } from '../../../../data/geo/schema';
import { renderSheet } from '../../../components/Sheet';
import { formatFieldCount, formatHa, formatMoney } from '../../../format';
import { escapeHtml } from '../../../html';
import { backMapLevel, navigateMapRoute } from '../../../mapHistory';
import { regionViewMemory } from '../../../mapViewMemory';
import { selectOblastLandRefs } from '../../../selectors/oblastFields';
import { orderRegionPlots, selectRegionPlots, type RegionPlot } from '../../../selectors/regionPlots';
import { layoutPlotLabels } from '../../../selectors/plotLabels';
import { searchRegionPlots, type PlotSearchResult } from '../../../selectors/plotSearch';
import { selectNearestPlotPin, selectPlotTarget } from '../../../selectors/plotHit';
import { selectMapTint } from '../../../selectors/mapState';
import { clampView, ensureVisible, fitBounds, fullView, isTap, minimapToWorld, panByPixels, pinchView, scaleBar, screenToWorld, viewBoxOf, viewportRect, zoomAt,
  type MapRect, type MapView, type MapWorld, type Point, type PointPair } from '../../../selectors/mapView';
import { formatRain, formatTemperature, selectOblastWeather } from '../../../selectors/weather';
import type { mountMapPanel } from '../CountryMapScreen';
import { projectRegion } from './regionProjection';
import { workedPolygon } from './workedPolygon';
import { renderWeatherOverlay } from '../weatherOverlay';
import { updateFarmAttention } from '../farmAttention';
import '../mapa.css';
import { selectRegionMarkers, type MapMarkerView } from '../../../selectors/logisticsView';
import './region.css';

export function renderRegionMarkers(markers: readonly MapMarkerView[], project: (lonLat: readonly [number, number]) => [number, number]): string {
  return markers.map((marker) => {
    const [x, y] = project(marker.lonLat);
    return `<g class="region-site" data-site-marker="${escapeHtml(marker.id)}" data-site-kind="${marker.kind}" data-x="${x}" data-y="${y}" transform="translate(${x} ${y})">
      <title>${escapeHtml(marker.title)}</title><circle class="region-site-dot" r="9"/>
      <text class="region-site-label" y="-15" text-anchor="middle">${escapeHtml(marker.label)}</text></g>`;
  }).join('');
}

type Options = Parameters<typeof mountMapPanel>[1] & { oblastId: string };
let active: { panel: HTMLElement; oblastId: string; options: Options; closeDetails: () => void; refresh: () => void; focusSearch: () => void } | null = null;

function regionMapLabel(name: string, mine: number, available: number): string {
  const place = name === 'м. Київ' ? 'міста Києва' : name === 'м. Севастополь' ? 'міста Севастополя'
    : name === 'АР Крим' ? 'Автономної Республіки Крим' : `${name.replace(/ька$/, 'ької')} області`;
  const last = mine % 10;
  const noun = mine % 100 >= 11 && mine % 100 <= 14 ? 'ваших ділянок'
    : last === 1 ? 'ваша ділянка' : last >= 2 && last <= 4 ? 'ваші ділянки' : 'ваших ділянок';
  return `Карта ${place}: ${mine} ${noun}, ${available} доступних`;
}

if (typeof document !== 'undefined') document.addEventListener('keydown', (event) => {
  if (event.key !== '/' || !active?.panel.isConnected || active.panel.dataset.mapScreen !== 'region') return;
  if (event.target instanceof HTMLElement && (event.target.isContentEditable
    || event.target.matches('input, textarea, select'))) return;
  event.preventDefault();
  active.focusSearch();
});

export function closeOpenMapPanel(): void {
  active?.closeDetails();
}

export function renderRegionEmpty(plotCount: number): string {
  return `<div class="region-empty" data-region-empty role="status"${plotCount ? ' hidden' : ''}>У цій області зараз немає ділянок для оренди чи купівлі <button type="button" class="mapa-control" data-region-empty-back>‹ Україна</button></div>`;
}

export function renderRegionPlots(
  plots: readonly RegionPlot[], project: (anchor: [number, number]) => [number, number],
  sizes: { labelWidth: number; labelHeight: number; labelGap: number; pinRadius: number },
): string {
  const { labelWidth, labelHeight, labelGap, pinRadius } = sizes;
  return orderRegionPlots(plots).map((plot) => {
    const [x, y] = project(plot.anchor);
    const path = plot.shape.map(([px, py], index) =>
      `${index ? 'L' : 'M'}${(x + px).toFixed(2)} ${(y + py).toFixed(2)}`).join('') + 'Z';
    const worked = workedPolygon(plot.shape, plot.workedRatio ?? 0).map(([px, py], index) =>
      `${index ? 'L' : 'M'}${(x + px).toFixed(2)} ${(y + py).toFixed(2)}`).join('');
    const title = `${plot.name}${plot.cropName ? ` · ${plot.cropName}` : ''}`;
    const subtitle = plot.fieldId ? `${plot.stageText ?? 'Поле'} · ${formatHa(plot.areaHa)}`
      : plot.rentUahYear === null ? formatHa(plot.areaHa) : `Оренда ${formatMoney(plot.rentUahYear)}/рік`;
    return `<g data-region-plot="${escapeHtml(plot.parcelId)}" tabindex="-1" role="button" aria-label="${escapeHtml(`${title} · ${subtitle}${plot.workExecutor ? ` · ${plot.workExecutor}` : ''}`)}" data-plot-status="${plot.status}" data-plot-badge="${plot.visualBadge ?? ''}">
      <path class="region-plot-shape" data-plot-shape d="${path}"/>
      ${worked ? `<path class="region-plot-worked" d="${worked}Z"${plot.workExecutor ? ` role="img" aria-label="${escapeHtml(plot.workExecutor)}"` : ''}/>` : ''}
      <g data-plot-overlay>
        <circle class="region-plot-target" data-plot-pin-target r="${pinRadius}"/>
        <circle class="region-plot-pin" data-plot-pin r="${labelGap + 1}"/>
        <circle class="region-plot-highlight" data-plot-highlight r="${pinRadius + labelGap}" style="display:none"/>
        <g class="region-plot-label" data-plot-label>
          <rect x="${-labelWidth / 2}" y="${labelGap * 2}" width="${labelWidth}" height="${labelHeight}" rx="${labelGap * 2}"/>
          <circle class="region-plot-status" cx="${-labelWidth / 2 + labelGap * 3}" cy="${labelGap * 5}" r="${labelGap}"/>
          <text x="${-labelWidth / 2 + labelGap * 6}" y="${labelGap * 5}">${escapeHtml(title)}</text>
          <text x="${-labelWidth / 2 + labelGap * 6}" y="${labelGap * 9}">${escapeHtml(subtitle)}</text>
        </g>
      </g>
    </g>`;
  }).join('');
}

export function mountRegionMapScreen(panel: HTMLElement, options: Options): void {
  if (active?.panel === panel && active.oblastId === options.oblastId && panel.dataset.mapScreen === 'region') {
    active.options = options;
    active.refresh();
    return;
  }
  const region = ukraineOblasts.features.find((item) => item.id === options.oblastId);
  if (!region) throw new Error(`MAP_OBLAST_UNKNOWN:${options.oblastId}`);
  const state = options.getState();
  const stateV40 = options.getStateV40?.();
  if (!stateV40) throw new Error('MAP_STATE_V40_MISSING');
  let catalog = selectFieldCatalog(state);
  let regionPlots = selectRegionPlots(state, stateV40, catalog, region.id);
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
      <div class="region-search-wrap">
        <input type="search" class="region-search" role="combobox" aria-expanded="false" aria-controls="region-search-results" aria-autocomplete="list" placeholder="Пошук ділянки" aria-label="Пошук ділянки області">
        <div class="region-search-dropdown" data-region-search-dropdown hidden><p data-search-count></p><div id="region-search-results" role="listbox" aria-label="Знайдені ділянки"></div></div>
      </div>
      <button type="button" class="mapa-control" data-region-about>Про область</button>
    </header>
    <svg class="region-map" role="img" aria-label="${escapeHtml(regionMapLabel(region.name, mine, available))}" tabindex="0">
      ${projection.neighbors.map((item) => `<path class="region-neighbor" d="${item.path}" fill-rule="evenodd"/>`).join('')}
      <path class="region-boundary" d="${projection.path}" fill-rule="evenodd"/>
      <rect class="mapa-tint" data-map-tint x="0" y="0" width="${world.width}" height="${world.height}"/>
      <g data-region-weather></g>
      <g data-region-plots></g>
      <g data-region-sites aria-hidden="true"></g>
    </svg>
    <div class="sr-only region-plot-list" aria-label="Ділянки області"><ul data-region-plot-list></ul></div>
    ${renderRegionEmpty(regionPlots.plots.length)}
    <div class="region-controls" data-ui-chrome>
      <button type="button" class="mapa-control mapa-map-control" data-region-zoom="in" aria-label="Збільшити">+</button>
      <button type="button" class="mapa-control mapa-map-control" data-region-zoom="out" aria-label="Зменшити">−</button>
      <button type="button" class="mapa-control" data-region-my-fields>Мої поля</button>
      <button type="button" class="mapa-control" data-map-control="yard">Господарство</button>
      <button type="button" class="mapa-control mapa-map-control" data-region-legend aria-expanded="false" aria-label="Легенда ділянок">?</button>
      <div class="region-legend" data-region-legend-content hidden>
        <p>Власна — ваша ділянка.</p><p>Орендована — ваша ділянка в оренді.</p>
        <p>Доступна — можна орендувати або купити.</p><p>Бракує коштів — ділянка доступна після накопичення.</p>
      </div>
    </div>
    <div class="region-minimap-bar" data-ui-chrome>
      <div class="region-minimap">
        <button type="button" class="mapa-control" data-minimap-toggle aria-expanded="true">Уся область</button>
        <svg data-region-minimap role="img" aria-label="Мінікарта області. Стрілки пересувають карту" tabindex="0" viewBox="0 0 ${world.width} ${world.height}" preserveAspectRatio="none">
          <path class="region-minimap-outline" d="${projection.path}" fill-rule="evenodd"/>
          <g data-minimap-plots></g>
          <rect class="region-minimap-viewport" data-minimap-viewport/>
        </svg>
      </div>
      <div class="region-scale" aria-label="Масштаб карти"><span data-scale-label></span><i data-scale-bar></i></div>
    </div>
    <div class="region-search-callout" data-region-search-callout hidden></div>
    <div class="region-details-host" data-region-details></div>
  </section>`;
  const svg = panel.querySelector<SVGSVGElement>('.region-map');
  const screen = panel.querySelector<HTMLElement>('.region-screen');
  const details = panel.querySelector<HTMLElement>('[data-region-details]');
  const plotsHost = panel.querySelector<SVGGElement>('[data-region-plots]');
  const sitesHost = panel.querySelector<SVGGElement>('[data-region-sites]');
  let sitesSignature = '';
  const placeSites = (scale: number): void => {
    if (!sitesHost || scale <= 0) return;
    for (const marker of sitesHost.querySelectorAll<SVGGElement>('[data-site-marker]')) {
      marker.setAttribute('transform', `translate(${marker.dataset.x} ${marker.dataset.y}) scale(${1 / scale})`);
    }
  };
  const plotsList = panel.querySelector<HTMLElement>('[data-region-plot-list]');
  const minimap = panel.querySelector<SVGSVGElement>('[data-region-minimap]');
  const minimapPlots = panel.querySelector<SVGGElement>('[data-minimap-plots]');
  const minimapViewport = panel.querySelector<SVGRectElement>('[data-minimap-viewport]');
  const scaleLabel = panel.querySelector<HTMLElement>('[data-scale-label]');
  const scaleLine = panel.querySelector<HTMLElement>('[data-scale-bar]');
  const search = panel.querySelector<HTMLInputElement>('.region-search');
  const dropdown = panel.querySelector<HTMLElement>('[data-region-search-dropdown]');
  const searchResults = panel.querySelector<HTMLElement>('#region-search-results');
  const searchCount = panel.querySelector<HTMLElement>('[data-search-count]');
  const callout = panel.querySelector<HTMLElement>('[data-region-search-callout]');
  if (!screen || !svg || !details || !plotsHost || !plotsList || !minimap || !minimapPlots || !minimapViewport || !scaleLabel || !scaleLine || !search || !dropdown || !searchResults || !searchCount || !callout) {
    throw new Error('REGION_MAP_MISSING');
  }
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
    world.maxZoom = Math.max(world.maxZoom, 180 / (smallest * initialScale));
  }
  const stored = regionViewMemory.get(region.id);
  const initialPlots = regionPlots.plots.filter((plot) => plot.fieldId !== null);
  view = stored ? clampView(stored, world)
    : fitBounds((initialPlots.length ? initialPlots : regionPlots.plots).map(plotBounds), undefined, undefined, world);
  if (!stored) view = clampView({ ...view, zoom: Math.min(view.zoom, world.maxZoom / 1.5) }, world);
  let updatePlotOverlays = (): void => {};
  let updateMinimap = (): void => {};
  let updateCallout = (): void => {};
  const updateView = (): void => {
    view = clampView(view, world);
    const box = viewBoxOf(view, world);
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    updatePlotOverlays();
    updateMinimap();
    updateCallout();
    regionViewMemory.set(region.id, view);
  };
  const closeDetails = (): void => {
    details.innerHTML = '';
  };
  const orderedPlots = (): RegionPlot[] => orderRegionPlots(regionPlots.plots);
  const style = getComputedStyle(panel);
  const token = (name: string): number => {
    const value = Number.parseFloat(style.getPropertyValue(name));
    if (!Number.isFinite(value) || value <= 0) throw new Error(`MAP_TOKEN_INVALID:${name}`);
    return value;
  };
  const labelWidth = token('--region-label-width');
  const labelHeight = token('--region-label-height');
  const labelGap = token('--region-label-gap');
  const pinRadius = token('--region-pin-radius');
  let selectedPlotId: string | null = null;
  let results: PlotSearchResult[] = [];
  let resultIndex = -1;
  updateMinimap = (): void => {
    const rect = viewportRect(view, world);
    minimapViewport.setAttribute('x', String(rect.left));
    minimapViewport.setAttribute('y', String(rect.top));
    minimapViewport.setAttribute('width', String(rect.width));
    minimapViewport.setAttribute('height', String(rect.height));
    const scale = pixelsPerUnit();
    if (scale > 0) {
      const bar = scaleBar(projection.metersPerUnit, scale, token('--region-scale-max-width'));
      scaleLabel.textContent = `${bar.label} · ×${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(view.zoom)}`;
      scaleLine.style.width = `${bar.px}px`;
    }
  };
  const renderPlots = (): void => {
    plotsHost.innerHTML = renderRegionPlots(regionPlots.plots, projection.project, { labelWidth, labelHeight, labelGap, pinRadius });
    plotsList.innerHTML = orderedPlots().map((plot) =>
      `<li><button type="button" data-open-region-plot="${escapeHtml(plot.parcelId)}">${escapeHtml(plot.name)} · ${formatHa(plot.areaHa)}${plot.workExecutor ? ` · ${escapeHtml(plot.workExecutor)}` : ''}</button></li>`).join('');
    const minimapWidth = token('--region-minimap-width');
    const radius = token('--region-minimap-point-size') / 2 * world.width / minimapWidth;
    minimapPlots.innerHTML = regionPlots.plots.map((plot) => {
      const [x, y] = projection.project(plot.anchor);
      return `<circle data-plot-status="${plot.status}" cx="${x}" cy="${y}" r="${radius}"/>`;
    }).join('');
  };
  updatePlotOverlays = (): void => {
    const scale = pixelsPerUnit();
    if (scale <= 0) return;
    placeSites(scale);
    const box = viewBoxOf(view, world);
    const rect = svg.getBoundingClientRect();
    const padX = (rect.width - box.width * scale) / 2;
    const padY = (rect.height - box.height * scale) / 2;
    const candidates = orderedPlots().flatMap((plot) => {
      const bounds = plotBounds(plot);
      if (Math.max(bounds.width, bounds.height) * scale < 48) return [];
      const [x, y] = projection.project(plot.anchor);
      return [{ id: plot.parcelId, left: padX + (x - box.x) * scale - labelWidth / 2,
        top: padY + (y - box.y) * scale + labelGap * 2, width: labelWidth, height: labelHeight }];
    });
    const shown = layoutPlotLabels(candidates, rect, labelGap);
    for (const plot of regionPlots.plots) {
      const element = plotsHost.querySelector<SVGGElement>(`[data-region-plot="${CSS.escape(plot.parcelId)}"]`);
      const overlay = element?.querySelector<SVGGElement>('[data-plot-overlay]');
      if (!element || !overlay) continue;
      const [x, y] = projection.project(plot.anchor);
      const bounds = plotBounds(plot);
      const small = Math.max(bounds.width, bounds.height) * scale < 24;
      overlay.setAttribute('transform', `translate(${x} ${y}) scale(${1 / scale})`);
      for (const item of element.querySelectorAll<SVGElement>('[data-plot-pin], [data-plot-pin-target]')) {
        item.style.display = small ? '' : 'none';
      }
      const label = element.querySelector<SVGElement>('[data-plot-label]');
      if (label) label.style.display = shown.has(plot.parcelId) ? '' : 'none';
      const highlight = element.querySelector<SVGElement>('[data-plot-highlight]');
      if (highlight) highlight.style.display = selectedPlotId === plot.parcelId ? '' : 'none';
      const shape = element.querySelector<SVGElement>('[data-plot-shape]');
      if (shape) shape.style.display = small ? 'none' : '';
    }
  };
  let signature = '';
  let weatherSignature = '';
  const closeSearch = (): void => {
    dropdown.hidden = true;
    search.setAttribute('aria-expanded', 'false');
    search.removeAttribute('aria-activedescendant');
    resultIndex = -1;
  };
  const renderResults = (): void => {
    const scrollTop = dropdown.scrollTop;
    results = searchRegionPlots(regionPlots.plots, search.value);
    resultIndex = Math.min(resultIndex, results.length - 1);
    const show = search.value.trim().length > 0;
    dropdown.hidden = !show;
    search.setAttribute('aria-expanded', String(show));
    searchCount.textContent = results.length ? `Знайдено ${results.length}` : 'Нічого не знайдено в цій області';
    searchResults.innerHTML = results.map(({ plot }, index) => {
      const summary = plot.fieldId ? [plot.name, plot.cropName, formatHa(plot.areaHa)].filter(Boolean).join(' · ')
        : `${plot.name} · вільна · ${formatHa(plot.areaHa)}`;
      return `<button type="button" class="region-search-result" role="option" id="region-search-option-${index}" data-search-index="${index}" aria-selected="${index === resultIndex}">${escapeHtml(summary)}</button>`;
    }).join('');
    dropdown.scrollTop = scrollTop;
    if (resultIndex >= 0) search.setAttribute('aria-activedescendant', `region-search-option-${resultIndex}`);
    else search.removeAttribute('aria-activedescendant');
  };
  updateCallout = (): void => {
    const selected = regionPlots.plots.find((plot) => plot.parcelId === selectedPlotId);
    if (!selected) { callout.hidden = true; return; }
    const scale = pixelsPerUnit();
    if (scale <= 0) return;
    const [x, y] = projection.project(selected.anchor);
    const box = viewBoxOf(view, world);
    const rect = svg.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const toolbar = screen.querySelector<HTMLElement>('.region-toolbar')?.getBoundingClientRect();
    const screenX = rect.left - panelRect.left + (rect.width - box.width * scale) / 2 + (x - box.x) * scale;
    const screenY = rect.top - panelRect.top + (rect.height - box.height * scale) / 2 + (y - box.y) * scale;
    const width = token('--region-search-callout-width');
    const height = token('--region-search-callout-height');
    const left = Math.max(0, Math.min(panelRect.width - width, screenX + pinRadius));
    const top = Math.max((toolbar?.bottom ?? rect.top) - panelRect.top,
      Math.min(panelRect.height - height, screenY + pinRadius));
    callout.style.left = `${left}px`;
    callout.style.top = `${top}px`;
    callout.hidden = false;
  };
  const selectResult = (index: number): void => {
    const plot = results[index]?.plot;
    if (!plot) return;
    selectedPlotId = plot.parcelId;
    const bounds = plotBounds(plot);
    view = fitBounds([bounds], undefined, undefined, world);
    const box = viewBoxOf(view, world);
    view = ensureVisible(view, bounds, { left: box.x, top: box.y, width: box.width, height: box.height }, world);
    callout.innerHTML = `<p>${escapeHtml(plot.name)} · ${formatHa(plot.areaHa)}</p>
      <button type="button" class="mapa-control" data-search-open-plot="${escapeHtml(plot.parcelId)}">Відкрити вкладку поля ›</button>`;
    closeSearch();
    updateView();
  };
  const refresh = (): void => {
    const currentState = active!.options.getState();
    const currentV40 = active!.options.getStateV40?.();
    if (!currentV40) return;
    const markers = selectRegionMarkers(active!.options.getStateV41?.(), region.id);
    const nextSites = JSON.stringify(markers);
    if (sitesHost && nextSites !== sitesSignature) {
      sitesSignature = nextSites;
      sitesHost.innerHTML = renderRegionMarkers(markers, projection.project);
      placeSites(pixelsPerUnit());
    }
    updateFarmAttention(panel, currentV40);
    screen.querySelector<SVGRectElement>('[data-map-tint]')?.setAttribute('opacity',
      String(selectMapTint(currentV40.calendarDate, currentV40.gameMinute % 1440).opacity));
    const nextWeather = `${currentV40.seed}:${currentV40.calendarDate}:${window.innerWidth}:${window.matchMedia('(prefers-reduced-motion: reduce)').matches}`;
    if (weatherSignature !== nextWeather) {
      weatherSignature = nextWeather;
      const weather = weatherForDate(currentV40.seed, region.id, currentV40.calendarDate);
      const host = screen.querySelector<SVGGElement>('[data-region-weather]');
      if (host) host.innerHTML = renderWeatherOverlay({ kind: weatherKind(weather), path: projection.path, bounds: projection.bounds },
        window.matchMedia('(prefers-reduced-motion: reduce)').matches, window.innerWidth >= 1024);
    }
    const next = JSON.stringify([currentState.catalog, currentState.balance.UAH, currentState.developmentStage,
      currentState.seasonYear, currentState.field.previousCropId, currentV40.fields, currentV40.activeTasks, currentV40.riskEvents]);
    if (signature === next) return;
    signature = next;
    catalog = selectFieldCatalog(currentState);
    regionPlots = selectRegionPlots(currentState, currentV40, catalog, region.id);
    if (selectedPlotId && !regionPlots.plots.some((plot) => plot.parcelId === selectedPlotId)) selectedPlotId = null;
    const ownCount = regionPlots.plots.filter((plot) => plot.fieldId !== null).length;
    svg.setAttribute('aria-label', regionMapLabel(region.name, ownCount, regionPlots.plots.length - ownCount));
    const empty = screen.querySelector<HTMLElement>('[data-region-empty]');
    if (empty) empty.hidden = regionPlots.plots.length > 0;
    const focusedPlotId = document.activeElement instanceof SVGElement && plotsHost.contains(document.activeElement)
      ? document.activeElement.closest<SVGGElement>('[data-region-plot]')?.dataset.regionPlot : undefined;
    renderPlots();
    if (!dropdown.hidden) renderResults();
    updateView();
    if (focusedPlotId) {
      plotsHost.querySelector<SVGGElement>(`[data-region-plot="${CSS.escape(focusedPlotId)}"]`)?.focus({ preventScroll: true });
    }
  };
  active = { panel, oblastId: region.id, options, closeDetails, refresh, focusSearch: () => search.focus() };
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
    if (event.target.closest('[data-region-back], [data-region-empty-back]')) {
      if (window.location.hash.startsWith('#/mapa/hospodarstvo')) navigateMapRoute({ level: 'COUNTRY' });
      else backMapLevel();
    }
    else if (event.target.closest('[data-region-about]')) openDetails();
    else if (event.target.closest('[data-search-index]')) {
      const index = Number(event.target.closest<HTMLElement>('[data-search-index]')?.dataset.searchIndex);
      selectResult(index);
    } else if (event.target.closest('[data-search-open-plot]')) {
      const parcelId = event.target.closest<HTMLElement>('[data-search-open-plot]')?.dataset.searchOpenPlot;
      if (parcelId) navigateMapRoute({ level: 'PLOT', oblastId: region.id, parcelId, tab: 'oglyad' });
    }
    else if (event.target.closest('[data-minimap-toggle]')) {
      const button = screen.querySelector<HTMLButtonElement>('[data-minimap-toggle]');
      if (button) {
        const collapsed = minimap.toggleAttribute('hidden');
        button.setAttribute('aria-expanded', String(!collapsed));
      }
    }
    else if (event.target.closest('[data-open-region-plot]')) {
      const parcelId = event.target.closest<HTMLElement>('[data-open-region-plot]')?.dataset.openRegionPlot;
      if (parcelId) navigateMapRoute({ level: 'PLOT', oblastId: region.id, parcelId, tab: 'oglyad' });
    } else if (event.target.closest('[data-region-legend]')) {
      const button = panel.querySelector<HTMLButtonElement>('[data-region-legend]');
      const legend = panel.querySelector<HTMLElement>('[data-region-legend-content]');
      if (button && legend) {
        legend.hidden = !legend.hidden;
        button.setAttribute('aria-expanded', String(!legend.hidden));
      }
    }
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
    if (event.key === 'Escape' && !dropdown.hidden) {
      event.preventDefault();
      event.stopPropagation();
      closeSearch();
      search.focus();
      return;
    }
    if (panel.dataset.mapScreen !== 'region' || event.key !== 'Escape' || !details.hasChildNodes()) return;
    event.preventDefault();
    event.stopPropagation();
    closeDetails();
    panel.querySelector<HTMLButtonElement>('[data-region-about]')?.focus({ preventScroll: true });
  });
  search.addEventListener('input', () => { resultIndex = -1; renderResults(); });
  search.addEventListener('focus', () => { if (search.value.trim()) renderResults(); });
  search.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!results.length) return;
      event.preventDefault();
      resultIndex = event.key === 'ArrowDown' ? (resultIndex + 1) % results.length
        : (resultIndex <= 0 ? results.length - 1 : resultIndex - 1);
      renderResults();
    } else if (event.key === 'Enter' && !dropdown.hidden && results.length) {
      event.preventDefault();
      selectResult(resultIndex < 0 ? 0 : resultIndex);
    }
  });
  const pointers = new Map<number, Point>();
  let down: Point | null = null;
  let startView = view;
  let startScale = pixelsPerUnit();
  let pinch: { view: MapView; points: PointPair } | null = null;
  let dragged = false;
  let suppressClick = false;
  let downPlotId: string | null = null;
  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    svg.setPointerCapture(event.pointerId);
    if (pointers.size === 1) {
      const targetId = event.target instanceof Element
        ? event.target.closest<SVGElement>('[data-region-plot]')?.dataset.regionPlot ?? null : null;
      const currentScale = pixelsPerUnit();
      const pointInWorld = screenToWorld(view, svg.getBoundingClientRect(), point.x, point.y, world);
      const pins = currentScale > 0 ? regionPlots.plots.flatMap((plot) => {
        const bounds = plotBounds(plot);
        if (Math.max(bounds.width, bounds.height) * currentScale >= 24) return [];
        const [x, y] = projection.project(plot.anchor);
        return [{ parcelId: plot.parcelId, x, y, mine: plot.fieldId !== null }];
      }) : [];
      downPlotId = selectNearestPlotPin(pointInWorld, pins, currentScale > 0 ? pinRadius / currentScale : 0)
        ?? selectPlotTarget(targetId, regionPlots.plots);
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
    if (event.type === 'pointerup' && pointers.size === 1 && down && !dragged
      && isTap(down, { x: event.clientX, y: event.clientY }) && downPlotId) {
      navigateMapRoute({ level: 'PLOT', oblastId: region.id, parcelId: downPlotId, tab: 'oglyad' });
    }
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
    const focusedPlot = event.target instanceof Element
      ? event.target.closest<SVGGElement>('[data-region-plot]')?.dataset.regionPlot : undefined;
    if (focusedPlot && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      navigateMapRoute({ level: 'PLOT', oblastId: region.id, parcelId: focusedPlot, tab: 'oglyad' });
      return;
    }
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
  let minimapPointer: number | null = null;
  const moveMinimap = (event: PointerEvent): void => {
    const target = minimapToWorld({ x: event.clientX, y: event.clientY }, minimap.getBoundingClientRect(), world);
    view = clampView({ ...view, cx: target.x, cy: target.y }, world);
    updateView();
  };
  minimap.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    minimapPointer = event.pointerId;
    minimap.setPointerCapture(event.pointerId);
    moveMinimap(event);
  });
  minimap.addEventListener('keydown', (event) => {
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const box = viewBoxOf(view, world);
    view = clampView({ ...view, cx: view.cx + direction[0] * box.width / 10,
      cy: view.cy + direction[1] * box.height / 10 }, world);
    updateView();
  });
  minimap.addEventListener('pointermove', (event) => {
    if (minimapPointer === event.pointerId) moveMinimap(event);
  });
  const stopMinimap = (event: PointerEvent): void => {
    if (minimapPointer === event.pointerId) minimapPointer = null;
  };
  minimap.addEventListener('pointerup', stopMinimap);
  minimap.addEventListener('pointercancel', stopMinimap);
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      if (!svg.isConnected) observer.disconnect();
      else updateView();
    });
    observer.observe(svg);
  }
  refresh();
}
