import { z } from 'zod';
import { ukraineOblasts } from '../../../data/geo/schema';
import dnipro from '../../../data/geo/dnipro.json';
import { renderButton } from '../../components/Button';
import { renderBadge } from '../../components/Badge';
import { renderCard } from '../../components/Card';
import { formatFieldCount } from '../../format';
import { escapeHtml } from '../../html';
import { layoutLabels, pickRegion, selectRegionDetails } from '../../selectors/mapRegions';
import { clampView, fullView, isTap, panByPixels, pinchView, screenToWorld, viewBoxOf, zoomAt, type MapView, type Point, type PointPair } from '../../selectors/mapView';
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
let gestureView = view;
let pinch: { view: MapView; points: PointPair } | null = null;
let dragged = false;
let mounted: { svg: SVGSVGElement; updateView: () => void; select: (id: string | null) => void } | null = null;

function activeMap() {
  const svg = document.querySelector<SVGSVGElement>('#mapa-panel .mapa-svg');
  return mounted && svg === mounted.svg && svg.isConnected ? mounted : null;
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
  if (rect.width <= 0) return;
  const points = pointPair();
  if (pinch && points) {
    view = pinchView(pinch, points, rect, rect.width / viewBoxOf(pinch.view).width);
    active.updateView();
  } else if (down && pointers.size === 1) {
    if (!isTap(down, point)) dragged = true;
    if (dragged) {
      view = panByPixels(gestureView, point.x - down.x, point.y - down.y, rect.width / viewBoxOf(gestureView).width);
      active.updateView();
    }
  }
}

function finishPointer(event: PointerEvent): void {
  if (!pointers.has(event.pointerId)) return;
  const point = { x: event.clientX, y: event.clientY };
  const active = activeMap();
  if (active && event.type === 'pointerup' && pointers.size === 1 && down && !dragged && isTap(down, point)) {
    const rect = active.svg.getBoundingClientRect();
    if (rect.width > 0) {
      const world = screenToWorld(view, rect, point.x, point.y);
      active.select(pickRegion(map.regions, world.x, world.y, 22, rect.width / viewBoxOf(view).width));
    }
  }
  pointers.delete(event.pointerId);
  pinch = null;
  down = pointers.values().next().value ?? null;
  gestureView = view;
  if (down) dragged = true;
  else {
    window.removeEventListener('pointermove', movePointer);
    window.removeEventListener('pointerup', finishPointer);
    window.removeEventListener('pointercancel', finishPointer);
  }
}

function renderDetails(): string {
  if (!selectedId) return 'Область не вибрано';
  const details = selectRegionDetails(selectedId, startId ?? '');
  const fields = details.fieldCount === 0 ? 'Полів немає' : formatFieldCount(details.fieldCount);
  return `<h2>${escapeHtml(details.name)}</h2><p>${fields}</p>${details.isStart ? renderBadge('Стартова область', 'pause-badge mapa-start-badge') : ''}`;
}

export function renderMapPanel(): string {
  const controls = [
    ['zoom-in', 'Збільшити', '+'], ['zoom-out', 'Зменшити', '−'],
    ['left', 'Ліворуч', '←'], ['right', 'Праворуч', '→'],
    ['up', 'Вгору', '↑'], ['down', 'Вниз', '↓'], ['reset', 'Уся мапа', 'Уся мапа'],
  ].map(([action, label, content]) => renderButton({
    className: 'mapa-control',
    attributes: ` data-map-control="${action}" aria-label="${label}"`,
    content: content ?? '',
  })).join('');
  const regions = map.regions.map(({ id, name, path }) => `
    <path class="mapa-region" data-region="${id}"${id === startId ? ' data-start="true"' : ''} d="${path}" fill-rule="evenodd"
      tabindex="0" role="button" aria-label="${escapeHtml(name)}${id === startId ? ', стартова область' : ''}" aria-pressed="${id === selectedId}"/>`).join('');
  const labels = map.regions.map(({ id, name, label: [x, y] }) =>
    `<text data-label="${id}" x="${x.toFixed(2)}" y="${y.toFixed(2)}">${escapeHtml(name)}</text>`).join('');
  return `<h1>Мапа України</h1>${renderCard(`
    <p>Огляд областей України. Виберіть область на мапі.</p>
    <div class="mapa-controls" aria-label="Огляд мапи">${controls}</div>
    <section class="mapa-details" aria-live="polite">${renderDetails()}</section>
    <svg class="mapa-svg" viewBox="0 0 1000 640" role="group" aria-label="Області України">
      ${regions}<path class="mapa-river" d="${map.riverPath}"/>
      <g class="mapa-labels" aria-hidden="true">${labels}</g>
    </svg>
    <p class="mapa-legend">Стартова область — потовщена обводка</p>
    <p class="mapa-caption">Дніпро · Natural Earth · Ctrl + колесо — масштаб</p>
    <ul class="mapa-name-list" aria-label="Області України">${map.regions.map(({ id, name }) => `<li>${renderButton({
      className: 'mapa-name-item',
      attributes: ` data-region-pick="${id}" aria-pressed="${id === selectedId}"`,
      content: escapeHtml(name),
    })}</li>`).join('')}</ul>
  `, 'mapa-card')}`;
}

export function mountMapPanel(panel: HTMLElement, { startOblastId }: { startOblastId: string }): void {
  resizeObserver?.disconnect();
  resizeObserver = null;
  startId = startOblastId;
  panel.innerHTML = renderMapPanel();
  const svg = panel.querySelector<SVGSVGElement>('.mapa-svg');
  const current = panel.querySelector<HTMLElement>('.mapa-details');
  if (!svg || !current) throw new Error('MAP_PANEL_MISSING');
  const updateLabels = (): void => {
    const scale = svg.getBoundingClientRect().width / viewBoxOf(view).width;
    if (scale <= 0) return;
    const fontPx = Number.parseFloat(getComputedStyle(svg).getPropertyValue('--type-map-label'));
    const visible = layoutLabels(map.regions, view, scale, {
      fontPx, gapPx: 2, startOblastId: startId ?? undefined, selectedId,
    });
    svg.style.setProperty('--mapa-label-unit', String(1 / scale));
    svg.querySelectorAll<SVGElement>('[data-label]').forEach((label) => {
      const position = visible.get(label.dataset.label ?? '');
      label.toggleAttribute('hidden', !position);
      if (position) {
        label.setAttribute('x', String(position.x));
        label.setAttribute('y', String(position.y));
      }
    });
  };
  const updateView = (): void => {
    view = clampView(view);
    const box = viewBoxOf(view);
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    svg.classList.toggle('is-zoomed', view.zoom > 1);
    updateLabels();
  };
  updateView();
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(updateLabels);
    resizeObserver.observe(svg);
  }
  const select = (id: string | null): void => {
    selectedId = id;
    panel.querySelectorAll<SVGElement>('[data-region]').forEach((element) =>
      element.setAttribute('aria-pressed', String(element.dataset.region === id)));
    panel.querySelectorAll<HTMLButtonElement>('[data-region-pick]').forEach((element) =>
      element.setAttribute('aria-pressed', String(element.dataset.regionPick === id)));
    current.innerHTML = renderDetails();
    updateLabels();
  };
  mounted = { svg, updateView, select };
  panel.querySelectorAll<SVGElement>('[data-region]').forEach((element) => {
    element.addEventListener('click', (event) => {
      if (event.detail === 0) select(element.dataset.region ?? null);
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-region-pick]').forEach((element) =>
      element.addEventListener('click', () => select(element.dataset.regionPick ?? null)));
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(element.dataset.region ?? null); }
    });
  });
  const pxPerUnit = (): number => svg.getBoundingClientRect().width / viewBoxOf(view).width;
  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointers.size === 0) {
      window.addEventListener('pointermove', movePointer);
      window.addEventListener('pointerup', finishPointer);
      window.addEventListener('pointercancel', finishPointer);
    }
    const point = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, point);
    svg.setPointerCapture(event.pointerId);
    if (pointers.size === 1) {
      down = point;
      gestureView = view;
      dragged = false;
    } else {
      const points = pointPair();
      if (points) pinch = { view, points };
      dragged = true;
    }
  });
  svg.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const anchor = screenToWorld(view, svg.getBoundingClientRect(), event.clientX, event.clientY);
    view = zoomAt(view, Math.exp(-event.deltaY * 0.002), anchor);
    updateView();
  }, { passive: false });
  const action = (name: string): void => {
    const scale = pxPerUnit();
    const step = 120 * scale / view.zoom;
    switch (name) {
      case 'zoom-in': view = zoomAt(view, 1.5, { x: view.cx, y: view.cy }); break;
      case 'zoom-out': view = zoomAt(view, 1 / 1.5, { x: view.cx, y: view.cy }); break;
      case 'left': view = panByPixels(view, step, 0, scale); break;
      case 'right': view = panByPixels(view, -step, 0, scale); break;
      case 'up': view = panByPixels(view, 0, step, scale); break;
      case 'down': view = panByPixels(view, 0, -step, scale); break;
      case 'reset': view = fullView(); break;
      case 'clear': select(null); break;
    }
    updateView();
  };
  svg.addEventListener('keydown', (event) => {
    const keys: Record<string, string> = {
      '+': 'zoom-in', '=': 'zoom-in', '-': 'zoom-out', ArrowLeft: 'left', ArrowRight: 'right',
      ArrowUp: 'up', ArrowDown: 'down', '0': 'reset', Home: 'reset', Escape: 'clear',
    };
    const name = keys[event.key];
    if (name) { event.preventDefault(); action(name); }
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-map-control]').forEach((button) => {
    button.addEventListener('click', () => action(button.dataset.mapControl ?? ''));
  });
}
