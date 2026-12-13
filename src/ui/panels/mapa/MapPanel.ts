import { z } from 'zod';
import { ukraineOblasts } from '../../../data/geo/schema';
import dnipro from '../../../data/geo/dnipro.json';
import { renderButton } from '../../components/Button';
import { renderBadge } from '../../components/Badge';
import { renderSheet } from '../../components/Sheet';
import { icon } from '../../icons';
import { formatFieldCount, formatHa, formatMoney } from '../../format';
import { escapeHtml } from '../../html';
import { layoutLabels, pickRegion, selectRegionDetails } from '../../selectors/mapRegions';
import { selectOblastFieldSummary, selectOblastFields, selectOblastLandRefs, selectParcelActions, type FieldSort } from '../../selectors/oblastFields';
import { selectFieldCatalog } from '../../../core/data/fieldCatalog/catalogSelection';
import { selectStartParcelId } from '../../../core/parcels';
import { selectYardPin } from '../../selectors/yardPin';
import { selectMapLayers, selectMapLod, selectMapState } from '../../selectors/mapState';
import { offsetYardPin, pickMapObject, type MapHitModel } from '../../selectors/mapHit';
import { renderMapObjectCard, selectMapObjectCard } from '../../components/MapObjectCard';
import { weatherForDate, weatherKind } from '../../../core/weather';
import { fieldTemplates } from '../../../data/fields/schema';
import { visualAssumptions } from '../../../core/config';
import type { FieldInstance } from '../../../data/fields/schema';
import { intersectsMapView, renderMapStateLayer, updateMapState, type RenderedMapStateLayer } from './mapStateLayer';
import { formatRain, formatTemperature, selectOblastWeather } from '../../selectors/weather';
import type { WorldState } from '../../../core/types';
import type { WorldStateV40 } from '../../../core/types';
import type { Command, CommandV40 } from '../../../core/types';
import type { LoopAction } from '../../selectors/loopStep';
import { clampView, ensureVisible, fitBounds, fullView, isTap, panByPixels, pinchView, screenToWorld, viewBoxOf, zoomAt, type MapInsets, type MapRect, type MapView, type Point, type PointPair } from '../../selectors/mapView';
import { projectMap } from './projection';
import './mapa.css';

const lines = z.array(z.array(z.tuple([z.number(), z.number()])).min(2)).min(1).parse(dnipro.lines);
const map = projectMap(ukraineOblasts.features, lines);
let selectedId: string | null = null;
let view: MapView = fullView();
let startId: string | null = null;
let resizeObserver: ResizeObserver | null = null;
const pointers = new Map<number, Point>();
let down: Point | null = null;
let downRect: DOMRect | null = null;
let gestureView = view;
let pinch: { view: MapView; points: PointPair } | null = null;
let dragged = false;
let downOnYard = false;
let getWorldState: (() => WorldState) | null = null;
let getWorldStateV40: (() => WorldStateV40) | null = null;
let openField: ((fieldId: string) => void) | null = null;
let issueCommand: ((command: Command | CommandV40) => boolean) | null = null;
let displayedOblastId: string | null = null;
let selectedFieldId: string | null = null;
let mapObjectFieldId: string | null = null;
const previousMapBadges = new Map<string, string | null>();
let fieldSort: FieldSort = 'tier';
let pendingParcelAction: { kind: 'rent' | 'buy'; id: string } | null = null;
let mapSheetState: 'half' | 'full' = 'half';
let legendOpen = false;
let hintTimer: ReturnType<typeof setTimeout> | null = null;
const MAP_HINT_KEY = 'sadyba.ui.mapHintSeen';
let hasInitialView = false;
type FieldsPanelState = { scrollTop: number; focus: { attribute: string; value: string } | null };
let pendingFieldsPanelState: FieldsPanelState | null = null;
let mounted: {
  panel: HTMLElement;
  svg: SVGSVGElement; updateView: () => void; select: (id: string | null, notify?: boolean) => void;
  openYard: () => void; zoomToOblast: (id: string) => void;
  hit: (world: Point, tolerancePx: number) => ReturnType<typeof pickMapObject>;
  openFieldCard: (fieldId: string) => void; openParcel: (parcelId: string) => void;
  closeFieldCard: () => void;
  sync: (farmOpen: boolean, focusParcelId: string | null) => void;
} | null = null;
let clickGuardTimer: ReturnType<typeof setTimeout> | null = null;
let guardedClickPoint: Point | null = null;
let downOblastChip: string | null = null;
let downRegion: string | null = null;

function suppressClickOutsideMap(event: MouseEvent): void {
  if (event.detail === 0) return;
  if (event.target instanceof Element && event.target.closest('.mapa-svg')) {
    clearClickGuard();
    return;
  }
  if (guardedClickPoint && isTap(guardedClickPoint, { x: event.clientX, y: event.clientY })) {
    event.preventDefault();
    event.stopPropagation();
  }
  clearClickGuard();
}

function clearClickGuard(): void {
  window.removeEventListener('click', suppressClickOutsideMap, true);
  if (clickGuardTimer !== null) clearTimeout(clickGuardTimer);
  clickGuardTimer = null;
  guardedClickPoint = null;
}

function guardNextClick(point: Point): void {
  clearClickGuard();
  guardedClickPoint = point;
  window.addEventListener('click', suppressClickOutsideMap, true);
  clickGuardTimer = setTimeout(clearClickGuard, 600);
}

function activeMap() {
  const svg = document.querySelector<SVGSVGElement>('#mapa-panel .mapa-svg');
  return mounted && svg === mounted.svg && svg.isConnected ? mounted : null;
}

export function closeOpenMapPanel(): void {
  const active = activeMap();
  if (!active) return;
  active.closeFieldCard();
  if (displayedOblastId) active.select(null, false);
}

export function focusTodoTarget(target: { fieldId?: string; yard?: true }): void {
  const active = activeMap();
  if (!active) throw new Error('MAP_NOT_MOUNTED');
  if (target.fieldId) {
    const state = getWorldStateV40?.();
    if (!state) throw new Error('MAP_STATE_UNAVAILABLE');
    if (state.fields.some((field) => field.fieldId === target.fieldId && field.tenure !== 'NONE')) active.openFieldCard(target.fieldId);
    else active.openParcel(target.fieldId);
  }
  else if (target.yard) active.openYard();
}

function pixelsPerMapUnit(svg: SVGSVGElement, mapView: MapView = view): number {
  const rect = svg.getBoundingClientRect();
  const box = viewBoxOf(mapView);
  return Math.min(rect.width / box.width, rect.height / box.height);
}

function pointPair(): PointPair | null {
  const points = [...pointers.values()];
  return points[0] && points[1] ? [points[0], points[1]] : null;
}

function movePointer(event: PointerEvent): void {
  if (!pointers.has(event.pointerId)) return;
  const point = { x: event.clientX, y: event.clientY };
  pointers.set(event.pointerId, point);
  const active = activeMap();
  if (!active) return;
  const rect = active.svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const points = pointPair();
  if (pinch && points) {
    const previous = view;
    view = keepHomeVisible(previous, pinchView(pinch, points, rect, pixelsPerMapUnit(active.svg, pinch.view)), active.svg, active.panel);
    active.updateView();
  } else if (down && pointers.size === 1) {
    if (!isTap(down, point)) dragged = true;
    if (dragged) {
      view = panByPixels(gestureView, point.x - down.x, point.y - down.y, pixelsPerMapUnit(active.svg, gestureView));
      active.updateView();
    }
  }
}

function finishPointer(event: PointerEvent): void {
  if (!pointers.has(event.pointerId)) return;
  const point = { x: event.clientX, y: event.clientY };
  const active = activeMap();
  if (active && event.type === 'pointerup' && pointers.size === 1 && down && downRect && !dragged && isTap(down, point)) {
    const rect = downRect;
    if (rect.width > 0) {
      const world = screenToWorld(view, rect, point.x, point.y);
      guardNextClick(point);
      const hit = active.hit(world, 22);
      if (downOnYard) {
        active.closeFieldCard();
        active.openYard();
      } else if (downOblastChip) {
        active.closeFieldCard();
        active.zoomToOblast(downOblastChip);
      } else if (downRegion && active.svg.dataset.mapLod === 'COUNTRY') {
        active.closeFieldCard();
        active.zoomToOblast(downRegion);
      } else if (hit?.kind === 'yard') {
        active.closeFieldCard();
        active.openYard();
      } else if (hit?.kind === 'field') active.openFieldCard(hit.fieldId);
      else if (hit?.kind === 'parcel') {
        active.closeFieldCard();
        active.openParcel(hit.parcelId);
      } else if (hit?.kind === 'oblast') {
        active.closeFieldCard();
        if (active.svg.dataset.mapLod === 'COUNTRY') active.zoomToOblast(hit.oblastId);
        else active.select(hit.oblastId);
      } else {
        active.closeFieldCard();
        active.select(null);
      }
      active.svg.focus({ preventScroll: true });
    }
  }
  pointers.delete(event.pointerId);
  pinch = null;
  down = pointers.values().next().value ?? null;
  gestureView = view;
  if (down) dragged = true;
  else {
    downOnYard = false;
    downOblastChip = null;
    downRegion = null;
    downRect = null;
    window.removeEventListener('pointermove', movePointer);
    window.removeEventListener('pointerup', finishPointer);
    window.removeEventListener('pointercancel', finishPointer);
  }
}

function renderDetails(id: string): string {
  const state = getWorldState?.();
  if (!state) return 'Каталог полів ще завантажується.';
  const catalog = selectFieldCatalog(state);
  const summary = selectOblastFieldSummary(state, catalog, id);
  const refs = selectOblastLandRefs(id);
  const weather = selectOblastWeather(state, id);
  const hasField = getWorldStateV40?.().fields.some((field) => field.oblastId === id) ?? false;
  return `<section class="mapa-region-summary">
    <p data-oblast-weather="${escapeHtml(id)}"><strong>Погода сьогодні · ${escapeHtml(weather.stationName)}</strong> · ${weather.label} · ${formatTemperature(weather.tMaxC)} / ${formatTemperature(weather.tMinC)} · ${formatRain(weather.rainMm)} · ${weather.normalLine}${weather.isHome ? ` · ${renderBadge('Ваша область', 'pause-badge')}` : ''}</p>
    <p>${formatFieldCount(summary.total)} · ${summary.free} вільні · ${summary.rented} в оренді · ${summary.owned} власні</p>
    <p>Довідкова ціна: ${formatMoney(refs.price.uahPerHa)}/га (${escapeHtml(refs.price.label)})</p>
    <p>Довідкова оренда: ${formatMoney(refs.rent.uahPerHaYear)}/га/рік (${escapeHtml(refs.rent.label)})</p>
    ${hasField ? renderButton({ className: 'mapa-control', attributes: ' data-map-zoom-farm', content: 'Відкрити господарство' }) : ''}
  </section>`;
}

function renderFieldsPanel(oblastId = selectedId): string {
  if (!oblastId) return '';
  const state = getWorldState?.();
  if (!state) return 'Каталог полів ще завантажується.';
  const catalog = selectFieldCatalog(state);
  const rows = selectOblastFields(state, catalog, oblastId, fieldSort);
  const selectedField = catalog.find((field) => field.id === selectedFieldId);
  const selectedRow = rows.find((row) => row.id === selectedFieldId);
  const parcelName = (id: string): string => {
    const index = rows.findIndex((row) => row.id === id);
    return index < 0 ? 'Ділянка' : `Ділянка ${index + 1}`;
  };
  const modeName: Record<string, string> = {
    free: 'Вільна', rented: 'В оренді', owned: 'Власна', busy: 'Ваше поле',
  };
  const sortButtons: [FieldSort, string][] = [
    ['tier', 'За тиром'], ['area', 'За площею'], ['price', 'За ціною'],
  ];
  const list = rows.length ? `
    <div class="mapa-field-sort" aria-label="Сортування полів">${sortButtons.map(([sort, label]) => renderButton({
      className: 'mapa-control mapa-field-sort-button',
      attributes: ` data-field-sort="${sort}" aria-pressed="${fieldSort === sort}"`,
      content: label,
    })).join('')}</div>
    <ul class="mapa-field-list" aria-label="Поля області">${rows.map((row) => `<li>${renderButton({
      className: `mapa-field-item${row.id === selectedFieldId ? ' is-selected' : ''}`,
      attributes: ` data-field-pick="${row.id}" aria-pressed="${row.id === selectedFieldId}"`,
      content: `<span>${parcelName(row.id)} · ${escapeHtml(row.tierName)} · ${formatHa(row.areaHa)}</span><span> · ${modeName[row.mode]}</span><span> · ≈ ціна ${row.priceTotalUah === null ? '—' : formatMoney(row.priceTotalUah)} · оренда/рік ${row.rentTotalUahYear === null ? '—' : formatMoney(row.rentTotalUahYear)}</span>`,
    })}</li>`).join('')}</ul>
  ` : '<p>Полів немає</p>';
  const parcelCard = selectedField && selectedRow ? (() => {
    const actions = selectParcelActions(state, catalog, selectedField.id);
    const selectedMode = modeName[selectedRow.mode];
    const activeField = getWorldStateV40?.().fields.find((field) =>
      field.fieldId === selectedField.id && field.tenure !== 'NONE');
    if (pendingParcelAction?.id === selectedField.id) {
      const action = pendingParcelAction.kind === 'rent' ? actions.rent : actions.buy;
      const balanceAfter = pendingParcelAction.kind === 'rent' ? actions.balanceAfterRent : actions.balanceAfterBuy;
      return `<section class="mapa-parcel-confirm" aria-live="polite">
        <p>${pendingParcelAction.kind === 'rent' ? 'Оренда' : 'Купівля'} ${parcelName(selectedField.id).toLowerCase()}: ${action.costUah === null ? '—' : formatMoney(action.costUah)} · залишок після: ${balanceAfter === null ? '—' : formatMoney(balanceAfter)}</p>
        ${renderButton({ className: 'mapa-control', attributes: ' data-parcel-confirm', content: 'Підтвердити' })}
        ${renderButton({ className: 'mapa-control', attributes: ' data-parcel-cancel', content: 'Скасувати' })}
      </section>`;
    }

    const actionButton = (kind: 'rent' | 'buy', label: string, action: typeof actions.rent): string =>
      `<div class="mapa-parcel-action">${renderButton({
        className: 'mapa-control',
        attributes: ` data-parcel-action="${kind}"`,
        availability: { enabled: action.enabled, reason: action.reason, nextStep: null },
        reasonId: `parcel-${kind}-reason`,
        content: label,
      })}</div>`;
    return `<section class="mapa-parcel-card" aria-label="Вибрана ділянка">
      <h3>${parcelName(selectedField.id)}</h3>
      <p>${escapeHtml(selectedRow.tierName)} · ${formatHa(selectedRow.areaHa)} · ${selectedMode}</p>
      <p>≈ ціна ${selectedRow.priceTotalUah === null ? '—' : formatMoney(selectedRow.priceTotalUah)} · оренда/рік ${selectedRow.rentTotalUahYear === null ? '—' : formatMoney(selectedRow.rentTotalUahYear)} (${escapeHtml(selectedRow.refLabel)})</p>
      <div class="mapa-parcel-actions">${actionButton('rent', 'Орендувати на рік', actions.rent)}
      ${actionButton('buy', 'Купити', actions.buy)}</div>
      ${activeField ? renderButton({
    className: 'mapa-control',
    attributes: ` data-open-field="${escapeHtml(activeField.fieldId)}"`,
    content: 'Відкрити поле',
  }) : ''}
    </section>`;
  })() : '';
  return `${parcelCard}${list}`;
}

function renderMapSheet(id: string): string {
  const details = selectRegionDetails(id, startId ?? '');
  return renderSheet({
    id: 'mapa',
    title: details.name,
    titleId: 'mapa-title',
    headerExtra: details.isStart ? renderBadge('Стартова область', 'pause-badge mapa-start-badge') : '',
    state: mapSheetState,
    size: 'narrow',
    content: `${renderDetails(id)}<section class="mapa-fields-panel" aria-label="Поля області">${renderFieldsPanel(id)}</section>`,
    closable: true,
  });
}

function captureFieldsPanel(panel: HTMLElement): FieldsPanelState {
  const active = document.activeElement;
  const attributes = ['data-field-pick', 'data-field-sort', 'data-parcel-action', 'data-parcel-confirm'];
  const attribute = active instanceof HTMLElement && panel.contains(active)
    ? attributes.find((name) => active.hasAttribute(name)) : undefined;
  return {
    scrollTop: panel.closest<HTMLElement>('.sheet-body')?.scrollTop ?? 0,
    focus: attribute && active instanceof HTMLElement ? { attribute, value: active.getAttribute(attribute) ?? '' } : null,
  };
}

function restoreFieldsPanel(panel: HTMLElement, state: FieldsPanelState): void {
  const body = panel.closest<HTMLElement>('.sheet-body');
  if (body) body.scrollTop = state.scrollTop;
  if (state.focus) {
    const { attribute, value } = state.focus;
    panel.querySelector<HTMLElement>(`[${attribute}="${CSS.escape(value)}"]`)?.focus({ preventScroll: true });
  }
}

interface MapFieldMarker { id: string; tier: string; mode: string; x: number; y: number }

function parcelIdForField(fieldId: string, catalog: readonly FieldInstance[], startOblastId: string): string {
  if (fieldId !== 'FIELD-01') return catalog.find((parcel) => parcel.fieldId === fieldId)?.id ?? fieldId;
  const startParcelId = selectStartParcelId(catalog, startOblastId);
  if (!startParcelId) throw new Error('MAP_START_PARCEL_MISSING');
  return startParcelId;
}

function mapMarkers(
  state: WorldState | undefined, startOblastId: string, selectedOblastId: string | null,
  viewport?: { box: ReturnType<typeof viewBoxOf>; padding: number },
): MapFieldMarker[] {
  if (!state) return [];
  const catalog = selectFieldCatalog(state);
  const selectedField = selectedFieldId ? catalog.find((field) => field.id === selectedFieldId) : undefined;
  const visibleIds = [...new Set([startOblastId, selectedOblastId, selectedField?.oblastId].filter((id): id is string => !!id))];
  const startParcelId = selectStartParcelId(catalog, startOblastId);
  const markers: MapFieldMarker[] = [];
  for (const field of catalog) {
    if (!viewport && !visibleIds.includes(field.oblastId)) continue;
    const fieldMode = field.id === startParcelId ? 'busy' : state.catalog.parcels[field.id]?.mode ?? field.mode;
    const [x, y] = map.project(field.anchor);
    if (viewport && !intersectsMapView(x, y, viewport.padding, viewport.box)) continue;
    markers.push({ id: field.id, tier: field.tier, mode: fieldMode, x, y });
  }
  return markers;
}

function markerPath(markers: readonly MapFieldMarker[], radiusFor: (tier: string) => number, mode?: string, tier?: string): string {
  return markers.filter((marker) => (!mode || marker.mode === mode) && (!tier || marker.tier === tier))
    .map(({ x, y, tier: fieldTier }) => {
      const radius = radiusFor(fieldTier);
      return `M${(x - radius).toFixed(2)} ${y.toFixed(2)}a${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 0 ${(2 * radius).toFixed(2)} 0a${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 0 ${(-2 * radius).toFixed(2)} 0`;
    }).join('');
}

function renderMarkerLayers(state: WorldState | undefined, startOblastId: string, selectedOblastId: string | null): string {
  const markers = selectMapLod(view.zoom, selectedOblastId) === 'FARM'
    ? mapMarkers(state, startOblastId, selectedOblastId) : [];
  const radius = (): number => 1;
  const tiers = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const paths = tiers.map((tier) =>
    `<path data-field-tier="${tier}" d="${markerPath(markers, radius, undefined, tier)}"/>`).join('');
  const modes = ['rented', 'owned', 'busy'];
  const overlays = modes.map((mode) => {
    const d = markerPath(markers, radius, mode);
    return `<path data-field-mode="${mode}" d="${d}"/>`;
  }).join('');
  return `<g class="mapa-fields" data-map-catalog aria-hidden="true">${paths}${overlays}<path data-field-selected="true"/></g>`;
}

type ShapePoint = readonly [number, number];

export function workedPolygon(points: readonly ShapePoint[], ratio: number): ShapePoint[] {
  if (points.length < 3 || ratio <= 0) return [];
  if (ratio >= 1) return [...points];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const axis = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 0 : 1;
  const values = axis === 0 ? xs : ys;
  const boundary = Math.min(...values) + (Math.max(...values) - Math.min(...values)) * ratio;
  const result: ShapePoint[] = [];
  let previous = points[points.length - 1]!;
  for (const current of points) {
    const previousInside = previous[axis] <= boundary;
    const currentInside = current[axis] <= boundary;
    if (previousInside !== currentInside) {
      const fraction = (boundary - previous[axis]) / (current[axis] - previous[axis]);
      result.push([
        previous[0] + (current[0] - previous[0]) * fraction,
        previous[1] + (current[1] - previous[1]) * fraction,
      ]);
    }
    if (currentInside) result.push(current);
    previous = current;
  }
  return result;
}

function prepareOwnedMapLayers(state: WorldStateV40) {
  const catalog = selectFieldCatalog({ catalog: state.catalog });
  return {
    model: selectMapState(state),
    parcels: new Map(catalog.map((parcel) => [parcel.id, parcel])),
    parcelsByField: new Map(catalog.filter((parcel) => parcel.fieldId).map((parcel) => [parcel.fieldId, parcel])),
    startParcelId: selectStartParcelId(catalog, state.catalog.startOblastId),
    tasks: new Map(state.activeTasks.filter((task) => task.kind !== 'DELIVERY')
      .map((task) => [task.targetFieldId, task])),
  };
}

function renderOwnedMapLayers(
  state: WorldStateV40 | undefined,
  focusedOblastId: string | null,
  currentView: MapView,
  markerRadius = 22 / currentView.zoom,
  cachedContext?: ReturnType<typeof prepareOwnedMapLayers>,
  includeAccessibility = true,
): RenderedMapStateLayer | null {
  if (!state) return null;
  const { model, parcels, parcelsByField, startParcelId, tasks } = cachedContext ?? prepareOwnedMapLayers(state);
  const lod = selectMapLod(currentView.zoom, focusedOblastId);
  const layers = selectMapLayers(model, lod);
  const box = viewBoxOf(currentView);
  let contours = 0;
  const fieldPlacements = layers.fields.flatMap((field) => {
    const parcel = field.fieldId === 'FIELD-01' ? parcels.get(startParcelId ?? '')
      : parcelsByField.get(field.fieldId) ?? parcels.get(field.fieldId);
    if (!parcel) throw new Error(`MAP_FIELD_PARCEL_MISSING:${field.fieldId}`);
    const [x, y] = map.project(parcel.anchor);
    const shape = fieldTemplates.find((template) => template.id === parcel.shapeTemplateId);
    const points: readonly ShapePoint[] = shape?.points ?? [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const size = Math.sqrt(parcel.areaHa);
    const radius = Math.max(markerRadius, ...points.map(([px, py]) => Math.hypot(px, py) * size));
    if (!intersectsMapView(x, y, radius, box)) return [];
    const radians = parcel.rotationDeg * Math.PI / 180;
    const toPath = (polygon: readonly ShapePoint[]): string => polygon.map(([pointX, pointY], index) => {
        const mirroredX = pointX * size * (parcel.mirror ? -1 : 1);
        const scaledY = pointY * size;
        const px = x + mirroredX * Math.cos(radians) - scaledY * Math.sin(radians);
        const py = y + mirroredX * Math.sin(radians) + scaledY * Math.cos(radians);
        return `${index === 0 ? 'M' : 'L'}${px.toFixed(2)} ${py.toFixed(2)}`;
      }).join('') + (polygon.length ? 'Z' : '');
    const hasContour = lod === 'FARM' && contours < layers.maxContours;
    if (hasContour) contours += 1;
    const task = tasks.get(field.fieldId);
    const machine = lod === 'FARM' && task && task.kind !== 'SOIL_ANALYSIS' ? task.executor : null;
    return [{
      field, x, y, outlinePath: hasContour ? toPath(points) : null,
      workedPath: hasContour ? toPath(workedPolygon(points, field.workedRatio)) : null,
      machine,
    }];
  });
  const oblastPlacements = layers.oblastChips.map((oblast) => {
    const region = map.regions.find((entry) => entry.id === oblast.oblastId);
    if (!region) throw new Error(`MAP_OBLAST_NOT_FOUND:${oblast.oblastId}`);
    return { oblast, x: region.label[0], y: region.label[1] + 22 };
  });
  const weatherChip = focusedOblastId ? (() => {
    const region = map.regions.find((entry) => entry.id === focusedOblastId);
    if (!region) throw new Error(`MAP_OBLAST_NOT_FOUND:${focusedOblastId}`);
    const day = weatherForDate(state.seed, focusedOblastId, state.calendarDate);
    return { kind: weatherKind(day), tMaxC: day.tMaxC, tMinC: day.tMinC, rainMm: day.rainMm, path: region.path, bounds: region.bounds };
  })() : null;
  const yardPoint = map.project(model.yard.anchor);
  return renderMapStateLayer({
    model, fields: fieldPlacements, oblasts: oblastPlacements,
    accessibleOblasts: map.regions.map(({ id, name }) => ({ oblastId: id, name })),
    includeAccessibility,
    viewBox: box,
    lod, focusedOblastId, selectedWeather: weatherChip, yard: { x: yardPoint[0], y: yardPoint[1] },
  });
}

function mapHitModel(state: WorldState, stateV40: WorldStateV40, pxPerUnit: number, interactiveOnly = false): MapHitModel {
  const model = selectMapState(stateV40);
  const catalog = selectFieldCatalog(state);
  const parcels = new Map(catalog.map((parcel) => [parcel.id, parcel]));
  const parcelsByField = new Map(catalog.filter((parcel) => parcel.fieldId).map((parcel) => [parcel.fieldId, parcel]));
  const startParcelId = selectStartParcelId(catalog, state.catalog.startOblastId);
  const layers = selectMapLayers(model, selectMapLod(view.zoom, displayedOblastId));
  const radiusUnits = 22 / Math.max(pxPerUnit, Number.EPSILON);
  const fieldTargets = model.fields.map((field) => {
    const parcel = field.fieldId === 'FIELD-01' ? parcels.get(startParcelId ?? '')
      : parcelsByField.get(field.fieldId) ?? parcels.get(field.fieldId);
    if (!parcel) throw new Error(`MAP_FIELD_PARCEL_MISSING:${field.fieldId}`);
    const [x, y] = map.project(parcel.anchor);
    return { fieldId: field.fieldId, x, y, radiusUnits };
  });
  const activeSvg = interactiveOnly ? activeMap()?.svg : null;
  const visibleFields = activeSvg ? new Set([...activeSvg.querySelectorAll<SVGGElement>('[data-map-owned-field]')].map((element) => element.dataset.mapOwnedField)) : null;
  const visibleParcels = activeSvg && layers.showCatalogParcels
    ? new Set(mapMarkers(state, state.catalog.startOblastId, displayedOblastId, {
      box: viewBoxOf(view), padding: Math.max(...markerSizes(activeSvg, pxPerUnit).values()) * 1.5,
    }).map((parcel) => parcel.id)) : null;
  const parcelTargets = (interactiveOnly ? catalog.filter((parcel) => visibleParcels?.has(parcel.id)) : catalog).map((parcel) => {
    const [x, y] = map.project(parcel.anchor);
    return { parcelId: parcel.id, x, y, radiusUnits: 1 / Math.max(pxPerUnit, Number.EPSILON) };
  });
  const [yardX, yardY] = map.project(model.yard.anchor);
  return {
    ...model,
    yard: { ...offsetYardPin({ x: yardX, y: yardY }, fieldTargets, view.zoom, Math.max(pxPerUnit, Number.EPSILON)), radiusUnits },
    fieldTargets: interactiveOnly ? fieldTargets.filter((field) => visibleFields?.has(field.fieldId)) : fieldTargets,
    parcelTargets,
    regions: map.regions,
  };
}

function markerSizes(svg: SVGSVGElement, pxPerUnit: number): Map<string, number> {
  const radiusPixels = (tier: string): number => {
    const token = tier === 'T1' || tier === 'T2' ? '--map-field-marker-small'
      : tier === 'T3' || tier === 'T4' ? '--map-field-marker-medium' : '--map-field-marker-large';
    return Number.parseFloat(getComputedStyle(svg).getPropertyValue(token));
  };
  return new Map(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'].map((tier) => [tier, radiusPixels(tier) / pxPerUnit]));
}

function updateFieldMarkers(svg: SVGSVGElement, pxPerUnit: number): void {
  const state = getWorldState?.();
  if (!state || !startId) return;
  const sizes = markerSizes(svg, pxPerUnit);
  const markers = selectMapLod(view.zoom, displayedOblastId) !== 'FARM' ? []
    : mapMarkers(state, startId, displayedOblastId, {
      box: viewBoxOf(view), padding: Math.max(...sizes.values()) * 1.5,
    });
  const radiusFor = (tier: string): number => sizes.get(tier) ?? 1;
  const tiers = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  for (const tier of tiers) {
    const marker = svg.querySelector<SVGPathElement>(`[data-field-tier="${tier}"]`);
    if (marker) marker.setAttribute('d', markerPath(markers, radiusFor, undefined, tier));
  }
  for (const mode of ['rented', 'owned', 'busy']) {
    const marker = svg.querySelector<SVGPathElement>(`[data-field-mode="${mode}"]`);
    if (marker) marker.setAttribute('d', markerPath(markers, radiusFor, mode));
  }
  const selectedMarker = svg.querySelector<SVGPathElement>('[data-field-selected]');
  const selectedParcelId = selectedFieldId
    ? parcelIdForField(selectedFieldId, selectFieldCatalog(state), state.catalog.startOblastId) : null;
  const selected = markers.find(({ id }) => id === selectedParcelId);
  if (selectedMarker) selectedMarker.setAttribute('d', selected
    ? markerPath([selected], (tier) => (sizes.get(tier) ?? 1) * 1.5) : '');
}

export function renderYardPin(pin: ReturnType<typeof selectYardPin>): string {
  const [x, y] = map.project(pin.anchor);
  const label = [pin.label, ...pin.hints].join('. ');
  return `<g class="mapa-yard" data-yard-pin data-yard-x="${x}" data-yard-y="${y}" role="button" tabindex="0" data-focus-key="yard-pin" aria-label="${escapeHtml(label)}">
    <circle class="mapa-yard-target" r="22"/><circle class="mapa-yard-ring" r="17"/>
    <g transform="translate(-12 -12)">${icon('house', 24)}</g>
    ${pin.attention ? `<circle class="mapa-yard-attention" cx="15" cy="-15" r="10"/><text x="15" y="-11" text-anchor="middle">${pin.attention}</text>` : ''}
  </g>`;
}

export function renderMapPanel(options: {
  state?: WorldState; stateV40?: WorldStateV40; startOblastId?: string; selectedOblastId?: string | null;
} = {}): string {
  const startOblastId = options.startOblastId ?? startId ?? 'UA-32';
  const selectedOblastId = options.selectedOblastId === undefined
    ? options.state ? null : displayedOblastId : options.selectedOblastId;
  const catalog = options.state ? selectFieldCatalog(options.state) : [];
  const fieldCount = (id: string): number => catalog.filter((field) => field.oblastId === id).length;
  const controls = [
    { action: 'zoom-in', label: 'Збільшити', content: '+' },
    { action: 'zoom-out', label: 'Зменшити', content: '−' },
    { action: 'reset', label: 'Уся країна', content: icon('map', 20) },
    { action: 'yard', label: 'Господарство', content: icon('house', 20) },
    { action: 'my-fields', label: 'Мої поля', content: 'Мої поля' },
  ].map(({ action, label, content }) => renderButton({
    className: 'mapa-control mapa-map-control',
    attributes: ` data-map-control="${action}" aria-label="${label}" title="${label}"`,
    content,
  })).join('');
  const ownedOblasts = new Set(options.stateV40?.fields.filter((field) => field.tenure !== 'NONE').map((field) => field.oblastId) ?? []);
  const regions = map.regions.map(({ id, name, path }) => `
    <path class="mapa-region" data-region="${id}"${id === startOblastId ? ' data-start="true"' : ''}${ownedOblasts.has(id) ? ' data-owned="true"' : ''} d="${path}" fill-rule="evenodd"
      tabindex="0" role="button" aria-label="${escapeHtml(name)}, ${formatFieldCount(fieldCount(id))}${id === startOblastId ? ', стартова область' : ''}" aria-pressed="${id === selectedOblastId}"/>`).join('');
  const labels = map.regions.map(({ id, name, label: [x, y] }) =>
    `<text data-label="${id}" x="${x.toFixed(2)}" y="${y.toFixed(2)}">${escapeHtml(name)}</text>`).join('');
  const sheet = selectedOblastId ? renderMapSheet(selectedOblastId) : '';
  const hintSeen = typeof window === 'undefined' || window.sessionStorage.getItem(MAP_HINT_KEY) === 'true';
  const mapStateLayer = renderOwnedMapLayers(options.stateV40, selectedOblastId, view);
  return `<h1 class="sr-only">Мапа України</h1>
    <p id="mapa-keyboard-help" class="sr-only">Стрілки — рух, + і − — масштаб, 0 — уся мапа, H — господарство.</p>
    <svg class="mapa-svg" viewBox="0 0 1000 640" preserveAspectRatio="xMidYMid meet" tabindex="0" role="group" aria-label="Області України" aria-describedby="mapa-keyboard-help">
      ${regions}${renderMarkerLayers(options.state, startOblastId, selectedOblastId)}<path class="mapa-river" d="${map.riverPath}"/>
      ${mapStateLayer?.html ?? ''}
      <g class="mapa-labels" aria-hidden="true">${labels}</g>${options.stateV40 ? renderYardPin(selectYardPin(options.stateV40)) : ''}
    </svg>
    <div data-map-objects-host>${mapStateLayer?.accessibilityHtml ?? ''}</div>
    <div class="mapa-object-card-host" data-map-object-card-host></div>
    <div class="mapa-controls" data-ui-chrome role="group" aria-label="Керування мапою">${controls}
      ${renderButton({ className: 'mapa-control mapa-map-control', attributes: ` data-map-legend-toggle aria-expanded="${legendOpen}" aria-controls="mapa-legend" aria-label="Легенда мапи"`, content: '?' })}
      <div id="mapa-legend" class="mapa-legend" role="status"${legendOpen ? '' : ' hidden'}>
        <p><i class="mapa-phase-swatch" data-phase="UNRENTED"></i>Не орендовано</p>
        <p><i class="mapa-phase-swatch" data-phase="FALLOW"></i>Вільне поле</p>
        <p><i class="mapa-phase-swatch" data-phase="TILLED"></i>Ґрунт оброблено</p>
        <p><i class="mapa-phase-swatch" data-phase="SOWN"></i>Посіяно</p>
        <p><i class="mapa-phase-swatch" data-phase="GROWING"></i>Посіви ростуть</p>
        <p><i class="mapa-phase-swatch" data-phase="READY"></i>Готове до збирання</p>
        <p><i class="mapa-phase-swatch" data-phase="HARVESTING"></i>Збирання врожаю</p>
        <p><i class="mapa-phase-swatch" data-phase="STUBBLE"></i>Після збирання</p>
        <p>! — посуха, бур’яни, заморозки або завершення оренди</p>
        <p>◆ — град: вирішіть долю пошкодженого посіву</p>
        <p>? — можливі шкідники: потрібен огляд</p>
        <p>⚠ — шкідники вище порогу: потрібне рішення</p>
        <p>⚙ — поломка: ремонт або підрядник</p>
        <p>Стартова область — потовщена обводка</p>
        <p><span class="mapa-legend-swatch is-free"></span>Вільна ділянка</p>
        <p><span class="mapa-legend-swatch is-rented"></span>В оренді</p>
        <p><span class="mapa-legend-swatch is-owned"></span>Власна</p>
        <p><span class="mapa-legend-swatch is-busy"></span>Активна</p>
      </div>
    </div>
    <p class="mapa-first-hint" data-map-hint${hintSeen ? ' hidden' : ''}>Торкніться області</p>
    <div class="mapa-sheet-host" data-map-sheet-host>${sheet}</div>
    <ul class="mapa-name-list sr-only" aria-label="Області України">${map.regions.map(({ id, name }) => `<li>${renderButton({
      className: 'mapa-name-item',
      attributes: ` data-region-pick="${id}" aria-label="${escapeHtml(name)}, ${formatFieldCount(fieldCount(id))}" aria-pressed="${id === selectedOblastId}"`,
      content: `${escapeHtml(name)} · ${fieldCount(id)}`,
    })}</li>`).join('')}</ul>`;
}

function visibleMapPixels(svg: SVGSVGElement, panel: HTMLElement): MapRect {
  const bounds = svg.getBoundingClientRect();
  const nav = panel.closest('.app-shell')?.querySelector<HTMLElement>('.app-nav')?.getBoundingClientRect();
  const hud = panel.closest('.app-shell')?.querySelector<HTMLElement>('.app-hud')?.getBoundingClientRect();
  const controls = panel.querySelector<HTMLElement>('.mapa-controls')?.getBoundingClientRect();
  const sheet = (panel.querySelector<HTMLElement>('#mapa-sheet')
    ?? panel.closest('.app-shell')?.querySelector<HTMLElement>('#hospodarstvo-sheet'))?.getBoundingClientRect();
  const left = Math.max(bounds.left, nav?.right ?? bounds.left);
  const top = Math.max(bounds.top, hud?.bottom ?? bounds.top);
  let right = controls && controls.left > bounds.left + bounds.width / 2
    ? Math.min(bounds.right, controls.left) : bounds.right;
  let bottom = bounds.bottom;
  if (sheet && sheet.width > 0 && sheet.height > 0) {
    if (sheet.width >= bounds.width * 0.65) bottom = Math.min(bottom, sheet.top);
    else right = Math.min(right, sheet.left);
  }
  return {
    left: Math.min(left, right),
    top: Math.min(top, bottom),
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function mapInsets(svg: SVGSVGElement, panel: HTMLElement): MapInsets {
  const bounds = svg.getBoundingClientRect();
  const visible = visibleMapPixels(svg, panel);
  if (bounds.width <= 0 || bounds.height <= 0) return { top: 0, right: 0, bottom: 0, left: 0 };
  const worldPerPixel = Math.max(1000 / bounds.width, 640 / bounds.height);
  return {
    top: Math.max(0, visible.top - bounds.top) * worldPerPixel,
    right: Math.max(0, bounds.right - visible.left - visible.width) * worldPerPixel,
    bottom: Math.max(0, bounds.bottom - visible.top - visible.height) * worldPerPixel,
    left: Math.max(0, visible.left - bounds.left) * worldPerPixel,
  };
}

function visibleWorldRect(svg: SVGSVGElement, panel: HTMLElement, mapView: MapView = view): MapRect {
  const rect = svg.getBoundingClientRect();
  const visible = visibleMapPixels(svg, panel);
  const topLeft = screenToWorld(mapView, rect, visible.left, visible.top);
  const bottomRight = screenToWorld(mapView, rect, visible.left + visible.width, visible.top + visible.height);
  return {
    left: topLeft.x,
    top: topLeft.y,
    width: Math.max(0, bottomRight.x - topLeft.x),
    height: Math.max(0, bottomRight.y - topLeft.y),
  };
}

function keepHomeVisible(previous: MapView, next: MapView, svg: SVGSVGElement, panel: HTMLElement): MapView {
  if (next.zoom <= previous.zoom) return next;
  const state = getWorldStateV40?.();
  if (!state) return next;
  const catalog = selectFieldCatalog({ catalog: state.catalog });
  const startId = selectStartParcelId(catalog, state.catalog.startOblastId);
  const parcel = catalog.find((item) => item.id === startId);
  if (!parcel) throw new Error('MAP_START_PARCEL_MISSING');
  const [x, y] = map.project(parcel.anchor);
  const bounds = svg.getBoundingClientRect();
  const topLeft = screenToWorld(previous, bounds, bounds.left, bounds.top);
  const bottomRight = screenToWorld(previous, bounds, bounds.right, bounds.bottom);
  if (x < topLeft.x || x > bottomRight.x || y < topLeft.y || y > bottomRight.y) return next;
  const shape = fieldTemplates.find((template) => template.id === parcel.shapeTemplateId);
  const radius = Math.max(22 / pixelsPerMapUnit(svg, next),
    ...(shape?.points ?? [[-0.5, -0.5], [0.5, 0.5]]).map(([px, py]) => Math.hypot(px, py) * Math.sqrt(parcel.areaHa)));
  const visible = visibleWorldRect(svg, panel, next);
  const box = viewBoxOf(next);
  const left = Math.max(visible.left, box.x);
  const top = Math.max(visible.top, box.y);
  const right = Math.min(visible.left + visible.width, box.x + box.width);
  const bottom = Math.min(visible.top + visible.height, box.y + box.height);
  return ensureVisible(next, { left: x - radius, top: y - radius, width: radius * 2, height: radius * 2 },
    { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) });
}

export function mountMapPanel(panel: HTMLElement, {
  startOblastId, getState, getStateV40, openField: openFieldCallback, focusParcelId, issue, farmOpen, onMapSelect, onOpenFarm, onMapPrimaryAction, onMapCue, onPanelChange,
}: {
  startOblastId: string;
  getState: () => WorldState;
  getStateV40?: () => WorldStateV40;
  openField?: (fieldId: string) => void;
  focusParcelId?: string | null;
  issue: (command: Command | CommandV40) => boolean;
  farmOpen?: boolean;
  onMapSelect?: () => void;
  onOpenFarm?: () => void;
  onPanelChange?: (panel: 'region' | 'field' | null) => void;
  onMapPrimaryAction?: (fieldId: string, action: LoopAction, cropId: 'C-03' | 'C-08') => void;
  onMapCue?: (cue: 'select' | 'alert' | 'zoom' | 'tap') => void;
}): void {
  startId = startOblastId;
  getWorldState = getState;
  getWorldStateV40 = getStateV40 ?? null;
  openField = openFieldCallback ?? null;
  issueCommand = issue;
  const parcelToFocus = farmOpen ? null : focusParcelId ?? sessionStorage.getItem('sadyba.ui.focusParcelId');
  if (mounted?.panel === panel) {
    mounted.sync(Boolean(farmOpen), parcelToFocus);
    return;
  }
  resizeObserver?.disconnect();
  resizeObserver = null;
  clearClickGuard();
  if (hintTimer !== null) clearTimeout(hintTimer);
  hintTimer = null;
  if (farmOpen) {
    displayedOblastId = null;
    selectedFieldId = null;
    mapObjectFieldId = null;
  }
  const focusField = parcelToFocus
    ? selectFieldCatalog(getState()).find((field) => field.id === parcelToFocus)
    : undefined;
  let currentFarmOpen = Boolean(farmOpen);
  let currentFocusParcelId = focusField?.id ?? null;
  let lastSyncedState = getWorldStateV40?.();
  if (focusField) {
    displayedOblastId = focusField.oblastId;
    selectedFieldId = focusField.id;
    sessionStorage.removeItem('sadyba.ui.focusParcelId');
  }
  selectedId = displayedOblastId;
  panel.innerHTML = renderMapPanel({ state: getState(), stateV40: getStateV40?.(), startOblastId, selectedOblastId: displayedOblastId });
  const svg = panel.querySelector<SVGSVGElement>('.mapa-svg');
  const sheetHost = panel.querySelector<HTMLElement>('[data-map-sheet-host]');
  const objectCardHost = panel.querySelector<HTMLElement>('[data-map-object-card-host]');
  const hint = panel.querySelector<HTMLElement>('[data-map-hint]');
  if (!svg || !sheetHost || !objectCardHost || !hint) throw new Error('MAP_PANEL_MISSING');
  if (!hasInitialView && svg.getBoundingClientRect().width > 0) {
    view = fullView(mapInsets(svg, panel));
    hasInitialView = true;
  }
  let fieldsPanel: HTMLElement | null = null;
  let sheetDragStart: Point | null = null;
  let sheetDragPointer: number | null = null;
  const updateObjectCardPosition = (): void => {
    const card = objectCardHost.querySelector<HTMLElement>('[data-map-object-card]');
    if (!card || !mapObjectFieldId) return;
    const state = getWorldState?.();
    if (!state) return;
    const catalog = selectFieldCatalog(state);
    const parcelId = parcelIdForField(mapObjectFieldId, catalog, state.catalog.startOblastId);
    const parcel = catalog.find((field) => field.id === parcelId);
    if (!parcel) throw new Error(`MAP_FIELD_PARCEL_MISSING:${mapObjectFieldId}`);
    const [x, y] = map.project(parcel.anchor);
    const point = svg.createSVGPoint();
    point.x = x;
    point.y = y;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const screen = point.matrixTransform(matrix);
    const bounds = panel.getBoundingClientRect();
    const visible = visibleMapPixels(svg, panel);
    const stepElement = document.querySelector<HTMLElement>('[data-map-next-step]');
    const step = stepElement?.getClientRects().length ? stepElement.getBoundingClientRect() : null;
    const toasts = [...document.querySelectorAll<HTMLElement>('.toast')].map((toast) => toast.getBoundingClientRect());
    const top = Math.max(visible.top, ...toasts.map((toast) => toast.bottom + 8));
    const bottom = Math.min(visible.top + visible.height, step ? step.top - 12 : Infinity);
    const availableHeight = Math.max(0, bottom - top - 24);
    const width = card.getBoundingClientRect().width || Math.min(320, window.innerWidth * 0.44);
    card.style.maxWidth = `${Math.max(0, visible.width - 24)}px`;
    card.style.maxHeight = `${availableHeight}px`;
    card.style.bottom = 'auto';
    const height = card.getBoundingClientRect().height;
    const minLeft = visible.left - bounds.left + 12;
    const minTop = top - bounds.top + 12;
    const maxLeft = visible.left - bounds.left + visible.width - width - 12;
    const maxTop = bottom - bounds.top - height - 12;
    const left = Math.max(minLeft, Math.min(maxLeft, screen.x - bounds.left + 18));
    const cardTop = Math.max(minTop, Math.min(maxTop, screen.y - bounds.top + 16));
    card.style.left = `${left}px`;
    card.style.top = `${cardTop}px`;
  };
  const renderObjectCard = (): void => {
    if (!mapObjectFieldId) {
      objectCardHost.innerHTML = '';
      return;
    }
    const state = getWorldStateV40?.();
    if (!state) throw new Error('MAP_STATE_V40_MISSING');
    const model = selectMapObjectCard(state, mapObjectFieldId);
    objectCardHost.innerHTML = renderMapObjectCard(model);
    updateObjectCardPosition();
  };
  const closeFieldCard = (): void => {
    const wasOpen = mapObjectFieldId !== null;
    if (mapObjectFieldId && selectedFieldId === mapObjectFieldId) selectedFieldId = null;
    mapObjectFieldId = null;
    objectCardHost.innerHTML = '';
    if (wasOpen) onPanelChange?.(null);
  };
  const openFieldCard = (fieldId: string): void => {
    const state = getWorldStateV40?.();
    if (!state?.fields.some((field) => field.fieldId === fieldId)) throw new Error(`MAP_FIELD_NOT_FOUND:${fieldId}`);
    if (displayedOblastId) select(null);
    mapObjectFieldId = fieldId;
    selectedFieldId = fieldId;
    onMapCue?.('select');
    dismissHint();
    const scale = pixelsPerMapUnit(svg);
    const target = mapHitModel(getState(), state, scale).fieldTargets.find((field) => field.fieldId === fieldId);
    if (!target) throw new Error(`MAP_FIELD_TARGET_MISSING:${fieldId}`);
    view = ensureVisible(view, {
      left: target.x - target.radiusUnits, top: target.y - target.radiusUnits,
      width: 2 * target.radiusUnits, height: 2 * target.radiusUnits,
    }, visibleWorldRect(svg, panel));
    refreshOwnedLayers();
    updateView();
    renderObjectCard();
    onPanelChange?.('field');
  };
  const openParcel = (parcelId: string): void => {
    const parcel = selectFieldCatalog(getState()).find((field) => field.id === parcelId);
    if (!parcel) throw new Error(`MAP_PARCEL_NOT_FOUND:${parcelId}`);
    select(parcel.oblastId);
    selectedFieldId = parcelId;
    refreshFieldsPanel();
    updateFieldMarkers(svg, pixelsPerMapUnit(svg));
  };
  const updateLabels = (): void => {
    const scale = pixelsPerMapUnit(svg);
    if (scale <= 0) return;
    const fontPx = Number.parseFloat(getComputedStyle(svg).getPropertyValue('--type-map-label'));
    const visible = layoutLabels(map.regions, view, scale, {
      fontPx, gapPx: 2, startOblastId: startId ?? undefined, selectedId,
    });
    svg.style.setProperty('--mapa-label-unit', String(1 / scale));
    svg.dataset.mapLod = selectMapLod(view.zoom, displayedOblastId);
    const box = viewBoxOf(view);
    const tint = svg.querySelector<SVGRectElement>('.mapa-tint');
    if (tint) {
      tint.setAttribute('x', String(box.x));
      tint.setAttribute('y', String(box.y));
      tint.setAttribute('width', String(box.width));
      tint.setAttribute('height', String(box.height));
    }
    svg.querySelectorAll<SVGElement>('[data-label]').forEach((label) => {
      const position = visible.get(label.dataset.label ?? '');
      label.style.display = position ? '' : 'none';
      if (position) {
        label.setAttribute('x', String(position.x));
        label.setAttribute('y', String(position.y));
      }
    });
    updateFieldMarkers(svg, scale);
    svg.querySelectorAll<SVGGElement>('[data-map-owned-field]').forEach((field) =>
      field.classList.toggle('is-selected', field.dataset.mapOwnedField === selectedFieldId));
    svg.querySelectorAll<SVGGElement>('[data-map-overlay-x]').forEach((overlay) => {
      overlay.setAttribute('transform', `translate(${overlay.dataset.mapOverlayX} ${overlay.dataset.mapOverlayY}) scale(${1 / scale})`);
    });
    const occupied = [...svg.querySelectorAll<SVGGraphicsElement>('[data-map-oblast-chip]')]
      .map((chip) => chip.getBoundingClientRect());
    const labels = [...svg.querySelectorAll<SVGGraphicsElement>('[data-label]')]
      .filter((label) => label.style.display !== 'none')
      .sort((a, b) => Number(b.dataset.label === startId) - Number(a.dataset.label === startId));
    for (const label of labels) {
      const rect = label.getBoundingClientRect();
      if (occupied.some((other) => rect.left < other.right + 2 && rect.right + 2 > other.left
        && rect.top < other.bottom + 2 && rect.bottom + 2 > other.top)) label.style.display = 'none';
      else occupied.push(rect);
    }
    const yard = svg.querySelector<SVGGElement>('[data-yard-pin]');
    if (yard) {
      const state = getWorldStateV40?.();
      if (!state) throw new Error('MAP_STATE_V40_MISSING');
      const point = mapHitModel(getState(), state, scale).yard;
      yard.setAttribute('transform', `translate(${point.x} ${point.y}) scale(${1 / scale})`);
    }
    updateObjectCardPosition();
  };
  const checkMapBadges = (state: WorldStateV40): void => {
    const model = selectMapState(state);
    const currentIds = new Set(model.fields.map((field) => field.fieldId));
    for (const field of model.fields) {
      if ((field.badge === 'PROBLEM' || field.badge === 'READY')
        && previousMapBadges.get(field.fieldId) !== field.badge) onMapCue?.('alert');
      previousMapBadges.set(field.fieldId, field.badge);
    }
    for (const fieldId of previousMapBadges.keys()) {
      if (!currentIds.has(fieldId)) previousMapBadges.delete(fieldId);
    }
  };
  let viewportState = getWorldStateV40?.();
  let viewportContext = viewportState ? prepareOwnedMapLayers(viewportState) : undefined;
  const refreshViewportLayers = (includeAccessibility = false): RenderedMapStateLayer | null => {
    const state = getWorldStateV40?.();
    if (state !== viewportState) {
      viewportState = state;
      viewportContext = state ? prepareOwnedMapLayers(state) : undefined;
    }
    const scale = pixelsPerMapUnit(svg);
    const layer = renderOwnedMapLayers(state, displayedOblastId, view,
      scale > 0 ? 22 / scale : 22 / view.zoom, viewportContext, includeAccessibility);
    if (layer) updateMapState(svg, layer);
    return layer;
  };
  const refreshOwnedLayers = (): void => {
    const state = getWorldStateV40?.();
    if (state) checkMapBadges(state);
    const layer = refreshViewportLayers(true);
    const owned = new Set(state?.fields.filter((field) => field.tenure !== 'NONE').map((field) => field.oblastId) ?? []);
    svg.querySelectorAll<SVGElement>('[data-region]').forEach((region) =>
      region.toggleAttribute('data-owned', owned.has(region.dataset.region ?? '')));
    const yard = svg.querySelector<SVGGElement>('[data-yard-pin]');
    if (state && yard) {
      const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      wrapper.innerHTML = renderYardPin(selectYardPin(state));
      const updatedYard = wrapper.querySelector<SVGGElement>('[data-yard-pin]');
      if (!updatedYard) throw new Error('MAP_YARD_PIN_MISSING');
      yard.innerHTML = updatedYard.innerHTML;
      yard.setAttribute('aria-label', updatedYard.getAttribute('aria-label') ?? '');
    }
    const host = panel.querySelector<HTMLElement>('[data-map-objects-host]');
    if (host) host.innerHTML = layer?.accessibilityHtml ?? '';
    updateLabels();
  };
  let lastLod = selectMapLod(view.zoom, displayedOblastId);
  const updateView = (): void => {
    view = clampView(view);
    const lod = selectMapLod(view.zoom, displayedOblastId);
    if (lod !== lastLod) onMapCue?.('zoom');
    lastLod = lod;
    const box = viewBoxOf(view);
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    svg.classList.toggle('is-zoomed', view.zoom > 1);
    refreshViewportLayers();
    updateLabels();
  };
  let cameraFrame: number | null = null;
  const stopCamera = (): void => {
    if (cameraFrame !== null) cancelAnimationFrame(cameraFrame);
    cameraFrame = null;
  };
  const animateCamera = (destination: MapView): void => {
    stopCamera();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      view = destination;
      updateView();
      return;
    }
    const from = view;
    const start = performance.now();
    const animate = (now: number): void => {
      if (!svg.isConnected) { cameraFrame = null; return; }
      const progress = Math.min(1, (now - start) / 300);
      const eased = 1 - (1 - progress) ** 3;
      view = {
        zoom: from.zoom + (destination.zoom - from.zoom) * eased,
        cx: from.cx + (destination.cx - from.cx) * eased,
        cy: from.cy + (destination.cy - from.cy) * eased,
      };
      updateView();
      cameraFrame = progress < 1 ? requestAnimationFrame(animate) : null;
    };
    cameraFrame = requestAnimationFrame(animate);
  };
  const bindFieldControls = (root: HTMLElement): void => {
    root.querySelectorAll<HTMLButtonElement>('[data-field-sort]').forEach((button) =>
      button.addEventListener('click', () => {
        const sort = button.dataset.fieldSort;
        if (sort !== 'tier' && sort !== 'area' && sort !== 'price') return;
        fieldSort = sort;
        refreshFieldsPanel();
      }));
    root.querySelectorAll<HTMLButtonElement>('[data-field-pick]').forEach((button) =>
      button.addEventListener('click', () => {
        selectedFieldId = button.dataset.fieldPick ?? null;
        refreshFieldsPanel();
        updateLabels();
      }));
    root.querySelector<HTMLButtonElement>('[data-open-field]')?.addEventListener('click', (event) => {
      const fieldId = (event.currentTarget as HTMLButtonElement).dataset.openField;
      if (fieldId) openField?.(fieldId);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-parcel-action]').forEach((button) =>
      button.addEventListener('click', () => {
        const kind = button.dataset.parcelAction;
        if ((kind !== 'rent' && kind !== 'buy') || !selectedFieldId) return;
        pendingParcelAction = { kind, id: selectedFieldId };
        refreshFieldsPanel();
        fieldsPanel?.querySelector<HTMLButtonElement>('[data-parcel-confirm]')?.focus({ preventScroll: true });
      }));
    root.querySelector<HTMLButtonElement>('[data-parcel-confirm]')?.addEventListener('click', () => {
      if (!pendingParcelAction || !getWorldState || !issueCommand) return;
      const pending = pendingParcelAction;
      const state = getWorldState();
      pendingParcelAction = null;
      pendingFieldsPanelState = captureFieldsPanel(root);
      issueCommand({
        commandKey: `parcel-${pending.kind}-${pending.id}-${state.gameMinute}`,
        commandType: pending.kind === 'rent' ? 'RENT_PARCEL' : 'BUY_PARCEL',
        payload: { parcelId: pending.id },
        issuedAtGameMinute: state.gameMinute,
      });
    });
    root.querySelector<HTMLButtonElement>('[data-parcel-cancel]')?.addEventListener('click', () => {
      pendingParcelAction = null;
      refreshFieldsPanel();
    });
  };
  const refreshFieldsPanel = (): void => {
    if (!fieldsPanel) return;
    const previous = captureFieldsPanel(fieldsPanel);
    fieldsPanel.innerHTML = renderFieldsPanel(displayedOblastId ?? undefined);
    bindFieldControls(fieldsPanel);
    restoreFieldsPanel(fieldsPanel, previous);
  };
  const renderSelectedSheet = (): void => {
    sheetHost.innerHTML = displayedOblastId ? renderMapSheet(displayedOblastId) : '';
    fieldsPanel = sheetHost.querySelector<HTMLElement>('.mapa-fields-panel');
    if (displayedOblastId && !fieldsPanel) throw new Error('MAP_SHEET_MISSING_FIELDS');
    if (fieldsPanel) bindFieldControls(fieldsPanel);
  };
  const refreshSelectedSheet = (): void => {
    const previous = fieldsPanel ? captureFieldsPanel(fieldsPanel) : null;
    renderSelectedSheet();
    if (previous && fieldsPanel) restoreFieldsPanel(fieldsPanel, previous);
  };
  const keepSelectedVisible = (): void => {
    if (!displayedOblastId) return;
    const region = svg.querySelector<SVGGraphicsElement>(`[data-region="${CSS.escape(displayedOblastId)}"]`);
    if (region) view = ensureVisible(view, region.getBBox(), visibleWorldRect(svg, panel));
  };
  const dismissHint = (): void => {
    if (hint.hidden) return;
    hint.hidden = true;
    window.sessionStorage.setItem(MAP_HINT_KEY, 'true');
    if (hintTimer !== null) clearTimeout(hintTimer);
    hintTimer = null;
  };
  const select = (id: string | null, notify = true): void => {
    closeFieldCard();
    if (displayedOblastId !== id) selectedFieldId = null;
    selectedId = id;
    displayedOblastId = id;
    dismissHint();
    panel.querySelectorAll<SVGElement>('[data-region]').forEach((element) =>
      element.setAttribute('aria-pressed', String(element.dataset.region === id)));
    panel.querySelectorAll<HTMLButtonElement>('[data-region-pick]').forEach((element) =>
      element.setAttribute('aria-pressed', String(element.dataset.regionPick === id)));
    renderSelectedSheet();
    refreshOwnedLayers();
    updateLabels();
    keepSelectedVisible();
    updateView();
    if (notify) {
      onPanelChange?.(id ? 'region' : null);
      onMapSelect?.();
    }
  };
  const closeSheet = (): void => {
    if (!displayedOblastId) return;
    const region = svg.querySelector<SVGGraphicsElement>(`[data-region="${CSS.escape(displayedOblastId)}"]`);
    select(null);
    (region ?? svg).focus({ preventScroll: true });
  };
  const zoomToOblast = (id: string): void => {
    const region = svg.querySelector<SVGGraphicsElement>(`[data-region="${CSS.escape(id)}"]`);
    if (!region) throw new Error(`MAP_REGION_UNKNOWN:${id}`);
    const bounds = region.getBBox();
    const anchor = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    stopCamera();
    view = zoomAt(view, Math.max(1, 2 / view.zoom), anchor);
    select(id);
  };
  const sync = (nextFarmOpen: boolean, nextFocusParcelId: string | null): void => {
    const state = getWorldStateV40?.();
    const stateChanged = state !== lastSyncedState;
    const routeChanged = nextFarmOpen !== currentFarmOpen;
    const focusChanged = nextFocusParcelId !== currentFocusParcelId;
    if (!stateChanged && !routeChanged && !focusChanged) return;
    lastSyncedState = state;
    currentFarmOpen = nextFarmOpen;
    currentFocusParcelId = nextFocusParcelId;
    if (routeChanged && nextFarmOpen) {
      displayedOblastId = null;
      selectedFieldId = null;
      mapObjectFieldId = null;
      pendingParcelAction = null;
    }
    if (focusChanged && nextFocusParcelId) {
      const worldState = getWorldState?.();
      if (!worldState) throw new Error('MAP_WORLD_STATE_MISSING');
      const field = selectFieldCatalog(worldState).find((item) => item.id === nextFocusParcelId);
      if (field) {
        closeFieldCard();
        displayedOblastId = field.oblastId;
        selectedFieldId = field.id;
        sessionStorage.removeItem('sadyba.ui.focusParcelId');
        onPanelChange?.('region');
      }
    }
    selectedId = displayedOblastId;
    panel.querySelectorAll<SVGElement>('[data-region]').forEach((element) =>
      element.setAttribute('aria-pressed', String(element.dataset.region === selectedId)));
    panel.querySelectorAll<HTMLButtonElement>('[data-region-pick]').forEach((element) =>
      element.setAttribute('aria-pressed', String(element.dataset.regionPick === selectedId)));
    refreshSelectedSheet();
    refreshOwnedLayers();
    keepSelectedVisible();
    updateView();
    renderObjectCard();
  };
  renderSelectedSheet();
  if (pendingFieldsPanelState && fieldsPanel) {
    restoreFieldsPanel(fieldsPanel, pendingFieldsPanelState);
    pendingFieldsPanelState = null;
  }
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      keepSelectedVisible();
      updateView();
    });
    resizeObserver.observe(panel);
  }
  if (!hint.hidden) hintTimer = setTimeout(dismissHint, 6000);
  sheetHost.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-map-zoom-farm]')) {
      const state = getWorldStateV40?.();
      const field = state?.fields.find((item) => item.oblastId === displayedOblastId);
      if (!state || !field) throw new Error('MAP_OBLAST_FIELD_MISSING');
      const catalog = selectFieldCatalog({ catalog: state.catalog });
      const parcelId = parcelIdForField(field.fieldId, catalog, state.catalog.startOblastId);
      const parcel = catalog.find((item) => item.id === parcelId);
      if (!parcel) throw new Error(`MAP_FIELD_PARCEL_MISSING:${field.fieldId}`);
      const [x, y] = map.project(parcel.anchor);
      const destination = clampView({ zoom: Math.max(view.zoom, visualAssumptions.mapLodFarmZoom), cx: x, cy: y });
      const radius = 22 / pixelsPerMapUnit(svg, destination);
      animateCamera(ensureVisible(destination, {
        left: x - radius, top: y - radius, width: radius * 2, height: radius * 2,
      }, visibleWorldRect(svg, panel, destination)));
    } else if (target.closest('[data-sheet-close="mapa"]')) closeSheet();
    else if (target.closest('[data-sheet-toggle]')) {
      mapSheetState = mapSheetState === 'half' ? 'full' : 'half';
      renderSelectedSheet();
      keepSelectedVisible();
      updateView();
    }
  });
  sheetHost.addEventListener('pointerdown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const handle = target.closest<HTMLElement>('[data-sheet-toggle]');
    if (!handle) return;
    sheetDragStart = { x: event.clientX, y: event.clientY };
    sheetDragPointer = event.pointerId;
    handle.setPointerCapture(event.pointerId);
  });
  sheetHost.addEventListener('pointerup', (event) => {
    if (!sheetDragStart || sheetDragPointer !== event.pointerId) return;
    const deltaY = event.clientY - sheetDragStart.y;
    sheetDragStart = null;
    sheetDragPointer = null;
    if (Math.abs(deltaY) < 48) return;
    if (deltaY > 0) {
      if (mapSheetState === 'full') {
        mapSheetState = 'half';
        renderSelectedSheet();
        keepSelectedVisible();
        updateView();
      } else closeSheet();
    } else {
      mapSheetState = 'full';
      renderSelectedSheet();
      keepSelectedVisible();
      updateView();
    }
  });
  sheetHost.addEventListener('pointercancel', () => {
    sheetDragStart = null;
    sheetDragPointer = null;
  });
  sheetHost.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !displayedOblastId) return;
    event.preventDefault();
    event.stopPropagation();
    if (pendingParcelAction) {
      pendingParcelAction = null;
      refreshFieldsPanel();
      return;
    }
    closeSheet();
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (mapObjectFieldId) {
      closeFieldCard();
      updateLabels();
    } else if (pendingParcelAction) {
      pendingParcelAction = null;
      refreshFieldsPanel();
    } else if (displayedOblastId) closeSheet();
  });
  const openYard = (): void => {
    if (onOpenFarm) onMapCue?.('tap');
    onOpenFarm?.();
  };
  const hit = (world: Point, tolerancePx: number): ReturnType<typeof pickMapObject> => {
    const state = getWorldStateV40?.();
    if (!state) return null;
    const scale = pixelsPerMapUnit(svg);
    if (selectMapLod(view.zoom, displayedOblastId) === 'COUNTRY') {
      const oblastId = pickRegion(map.regions, world.x, world.y, tolerancePx, scale);
      return oblastId ? { kind: 'oblast', oblastId } : null;
    }
    return pickMapObject(mapHitModel(getState(), state, scale, true), world, scale, tolerancePx);
  };
  mounted = {
    panel, svg, updateView, select, openYard, zoomToOblast, hit, openFieldCard, openParcel,
    closeFieldCard, sync,
  };
  if (displayedOblastId) onPanelChange?.('region');
  else if (mapObjectFieldId) onPanelChange?.('field');
  const initialStateV40 = getWorldStateV40?.();
  if (initialStateV40) checkMapBadges(initialStateV40);
  panel.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const cause = event.target.closest<HTMLAnchorElement>('[data-map-cause]');
    if (cause) {
      event.preventDefault();
      const fieldId = mapObjectFieldId;
      const href = cause.getAttribute('href')!;
      closeFieldCard();
      if (href === '#/polya' && fieldId) openField?.(fieldId);
      else window.location.hash = href;
      return;
    }
    const close = event.target.closest('[data-map-object-close]');
    if (close) {
      closeFieldCard();
      updateLabels();
      return;
    }
    const open = event.target.closest<HTMLElement>('[data-map-open-field]');
    if (open?.dataset.mapOpenField) {
      openField?.(open.dataset.mapOpenField);
      return;
    }
    const primary = event.target.closest('[data-map-object-primary]');
    if (primary && mapObjectFieldId) {
      const state = getWorldStateV40?.();
      if (!state) throw new Error('MAP_STATE_V40_MISSING');
      const model = selectMapObjectCard(state, mapObjectFieldId);
      if (model.loopStep.primary.enabled) onMapPrimaryAction?.(
        mapObjectFieldId, model.loopStep.primary, model.cropId,
      );
      return;
    }
    const object = event.target.closest<HTMLButtonElement>('[data-map-object]');
    const key = object?.dataset.mapObject;
    if (!key) return;
    if (key === 'yard') openYard();
    else if (key.startsWith('field:')) {
      openFieldCard(key.slice('field:'.length));
      if (event.detail === 0) {
        objectCardHost.querySelector<HTMLButtonElement>('[data-map-object-primary], [data-map-open-field]')?.focus({ preventScroll: true });
      }
    }
    else if (key.startsWith('oblast:')) select(key.slice('oblast:'.length));
  });
  if (mapObjectFieldId && getWorldStateV40?.().fields.some((field) => field.fieldId === mapObjectFieldId)) renderObjectCard();
  else mapObjectFieldId = null;
  const yard = svg.querySelector<SVGGElement>('[data-yard-pin]');
  yard?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      openYard();
    }
  });
  yard?.addEventListener('click', (event) => {
    if (event.detail === 0) openYard();
  });
  if (farmOpen && yard && pixelsPerMapUnit(svg) > 0) {
    const x = Number(yard.dataset.yardX);
    const y = Number(yard.dataset.yardY);
    const radius = 22 / pixelsPerMapUnit(svg);
    const from = view;
    const destination = ensureVisible(view, { left: x - radius, top: y - radius, width: 2 * radius, height: 2 * radius }, visibleWorldRect(svg, panel));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      view = destination;
      updateView();
    } else if (from.cx !== destination.cx || from.cy !== destination.cy) {
      const start = performance.now();
      const animate = (now: number): void => {
        if (!svg.isConnected) { cameraFrame = null; return; }
        const progress = Math.min(1, (now - start) / 300);
        const eased = 1 - (1 - progress) ** 3;
        view = { zoom: from.zoom, cx: from.cx + (destination.cx - from.cx) * eased, cy: from.cy + (destination.cy - from.cy) * eased };
        updateView();
        cameraFrame = progress < 1 ? requestAnimationFrame(animate) : null;
      };
      cameraFrame = requestAnimationFrame(animate);
    }
  }
  panel.querySelectorAll<SVGElement>('[data-region]').forEach((element) => {
    element.addEventListener('click', (event) => {
      if (event.detail === 0) select(element.dataset.region ?? null);
    });
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(element.dataset.region ?? null); }
    });
  });
  svg.addEventListener('keydown', (event) => {
    if ((event.key !== 'Enter' && event.key !== ' ') || !(event.target instanceof Element)) return;
    const chip = event.target.closest<SVGGElement>('[data-map-oblast-chip]');
    if (!chip?.dataset.mapOblastChip) return;
    event.preventDefault();
    zoomToOblast(chip.dataset.mapOblastChip);
  });
  svg.addEventListener('click', (event) => {
    if (event.detail !== 0 || !(event.target instanceof Element)) return;
    const chip = event.target.closest<SVGGElement>('[data-map-oblast-chip]');
    if (chip?.dataset.mapOblastChip) zoomToOblast(chip.dataset.mapOblastChip);
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-region-pick]').forEach((element) =>
    element.addEventListener('click', () => {
      if (element.dataset.regionPick) zoomToOblast(element.dataset.regionPick);
    }));
  const pxPerUnit = (): number => pixelsPerMapUnit(svg);
  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    stopCamera();
    event.preventDefault();
    if (pointers.size === 0) {
      window.addEventListener('pointermove', movePointer);
      window.addEventListener('pointerup', finishPointer);
      window.addEventListener('pointercancel', finishPointer);
    }
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    if (pointers.size === 1) {
      downOnYard = event.target instanceof Element && Boolean(event.target.closest('[data-yard-pin]'));
      downOblastChip = event.target instanceof Element
        ? event.target.closest<SVGGElement>('[data-map-oblast-chip]')?.dataset.mapOblastChip ?? null : null;
      downRegion = event.target instanceof Element
        ? event.target.closest<SVGElement>('[data-region]')?.dataset.region ?? null : null;
      down = point;
      downRect = svg.getBoundingClientRect();
      gestureView = view;
      dragged = false;
    } else {
      const points = pointPair();
      if (points) pinch = { view, points };
      dragged = true;
    }
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    stopCamera();
    event.preventDefault();
    const anchor = screenToWorld(view, svg.getBoundingClientRect(), event.clientX, event.clientY);
    view = keepHomeVisible(view, zoomAt(view, Math.exp(-event.deltaY * 0.002), anchor), svg, panel);
    updateView();
  }, { passive: false });
  const action = (name: string): void => {
    stopCamera();
    const previous = view;
    const scale = pxPerUnit();
    const rect = svg.getBoundingClientRect();
    switch (name) {
      case 'zoom-in': view = zoomAt(view, 1.5, { x: view.cx, y: view.cy }); break;
      case 'zoom-out': view = zoomAt(view, 1 / 1.5, { x: view.cx, y: view.cy }); break;
      case 'left': view = panByPixels(view, rect.width * 0.1, 0, scale); break;
      case 'right': view = panByPixels(view, -rect.width * 0.1, 0, scale); break;
      case 'up': view = panByPixels(view, 0, rect.height * 0.1, scale); break;
      case 'down': view = panByPixels(view, 0, -rect.height * 0.1, scale); break;
      case 'reset': view = fullView(mapInsets(svg, panel)); break;
      case 'clear': select(null); break;
      case 'yard': openYard(); break;
      case 'my-fields': {
        closeFieldCard();
        select(null);
        const state = getWorldStateV40?.();
        if (!state) throw new Error('MAP_STATE_V40_MISSING');
        const targets = mapHitModel(getState(), state, Math.max(scale, Number.EPSILON)).fieldTargets;
        const bounds = targets.filter((target) => state.fields.some((field) => field.fieldId === target.fieldId && field.tenure !== 'NONE'))
          .map((target) => ({ left: target.x - target.radiusUnits, top: target.y - target.radiusUnits,
          width: target.radiusUnits * 2, height: target.radiusUnits * 2 }));
        const region = map.regions.find((region) => region.id === state.catalog.startOblastId);
        if (!region) throw new Error('START_OBLAST_NOT_FOUND');
        view = fitBounds(bounds, { left: region.bounds.minX, top: region.bounds.minY,
          width: region.bounds.maxX - region.bounds.minX, height: region.bounds.maxY - region.bounds.minY }, mapInsets(svg, panel));
        break;
      }
    }
    if (displayedOblastId) {
      const region = svg.querySelector<SVGGraphicsElement>(`[data-region="${CSS.escape(displayedOblastId)}"]`);
      if (region) view = ensureVisible(view, region.getBBox(), visibleWorldRect(svg, panel));
    }
    if (name === 'zoom-in') view = keepHomeVisible(previous, view, svg, panel);
    if (name === 'reset') {
      select(null);
      view = fullView(mapInsets(svg, panel));
    }
    updateView();
  };
  svg.addEventListener('keydown', (event) => {
    const keys: Record<string, string> = {
      '+': 'zoom-in', '=': 'zoom-in', '-': 'zoom-out', ArrowLeft: 'left', ArrowRight: 'right',
      ArrowUp: 'up', ArrowDown: 'down', '0': 'reset', Home: 'reset', Escape: 'clear',
      h: 'yard', H: 'yard',
    };
    const name = keys[event.key];
    if (name) { event.preventDefault(); action(name); }
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-map-control]').forEach((button) => {
    button.addEventListener('click', () => action(button.dataset.mapControl ?? ''));
  });
  const legendButton = panel.querySelector<HTMLButtonElement>('[data-map-legend-toggle]');
  legendButton?.addEventListener('click', () => {
    legendOpen = !legendOpen;
    legendButton.setAttribute('aria-expanded', String(legendOpen));
    const legend = panel.querySelector<HTMLElement>('#mapa-legend');
    if (legend) legend.hidden = !legendOpen;
  });
  updateView();
}
