import type { MapOblastState, MapStateModel } from '../../selectors/mapState';
import type { FieldVisualState } from '../../selectors/fieldVisual';
import { escapeHtml } from '../../html';

const PHASES: FieldVisualState['phase'][] = [
  'UNRENTED', 'FALLOW', 'TILLED', 'SOWN', 'GROWING', 'READY', 'HARVESTING', 'STUBBLE',
];

export interface MapStatePlacement {
  field: MapStateModel['fields'][number];
  x: number;
  y: number;
  outlinePath: string | null;
  workedPath?: string | null;
  machine?: 'OWN' | 'CONTRACTOR' | null;
}

export function intersectsMapView(
  x: number, y: number, radius: number,
  box: { x: number; y: number; width: number; height: number },
): boolean {
  return x + radius >= box.x && x - radius <= box.x + box.width
    && y + radius >= box.y && y - radius <= box.y + box.height;
}

export interface MapOblastPlacement {
  oblast: MapOblastState;
  x: number;
  y: number;
}

export interface MapStateLayerOptions {
  model: MapStateModel;
  fields: MapStatePlacement[];
  oblasts: MapOblastPlacement[];
  accessibleOblasts: Array<{ oblastId: string; name: string }>;
  includeAccessibility?: boolean;
  viewBox: { x: number; y: number; width: number; height: number };
  lod: 'COUNTRY' | 'OBLAST' | 'FARM';
  focusedOblastId: string | null;
  selectedWeather: { kind: 'CLEAR' | 'RAIN' | 'SNOW'; tMaxC: number; tMinC: number; rainMm: number; path: string; bounds: { minX: number; minY: number; maxX: number; maxY: number } } | null;
  yard: { x: number; y: number };
}

export interface RenderedMapStateLayer {
  html: string;
  renderKey: string;
  content: string;
  accessibilityHtml: string;
}

export function renderMapStateLayer(options: MapStateLayerOptions): RenderedMapStateLayer {
  const { model, fields, oblasts, viewBox, lod, focusedOblastId } = options;
  const reducedMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const desktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
  const signature = JSON.stringify([
    lod, focusedOblastId, model.tint, reducedMotion, desktop,
    fields.map(({ field, x, y, outlinePath, workedPath, machine }) =>
      [field.renderKey, x, y, outlinePath, workedPath, machine]),
    model.oblasts, options.selectedWeather, options.yard,
  ]);
  let hash = 2166136261;
  for (let index = 0; index < signature.length; index += 1) {
    hash = Math.imul(hash ^ signature.charCodeAt(index), 16777619);
  }
  const renderKey = (hash >>> 0).toString(36);
  const phasePaths = PHASES.map((phase) => {
    const path = fields.filter((item) => item.field.phase === phase && item.outlinePath)
      .map((item) => item.outlinePath).join('');
    return `<path class="mapa-phase-path" data-phase="${phase}" d="${path}"/>`;
  }).join('');
  const workedPaths = fields.map((item) => item.workedPath ?? '').join('');
  const fieldMarkers = fields.map(({ field, x, y, machine }) => {
    const badge = field.badge === 'PROBLEM' ? '!' : field.badge === 'READY' ? '✓'
      : field.badge === 'WORKING' ? '◷' : field.badge === 'ACTION' ? '•' : '·';
    const circumference = 2 * Math.PI * 17;
    const dash = circumference * field.workedRatio;
    const cropMark = field.cropId === 'C-03' ? 'Я' : field.cropId === 'C-08' ? 'С' : '';
    const alert = field.alerts.hail ? 'hail' : field.alerts.pests ? 'pests' : field.alerts.machineFault ? 'machine'
      : field.alerts.drought ? 'drought' : field.alerts.weeds ? 'weeds' : field.alerts.frost ? 'frost' : '';
    const riskMark = field.alerts.hail ? '◆' : field.alerts.pests ? (field.alerts.pestsAboveThreshold ? '⚠' : '?')
      : field.alerts.machineFault ? '⚙' : '';
    const cropClass = field.cropId === 'C-03' ? 'mapa-crop-barley' : field.cropId === 'C-08' ? 'mapa-crop-soybean' : '';
    return `<g class="mapa-state-field" data-map-owned-field="${escapeHtml(field.fieldId)}" data-phase="${field.phase}"${alert ? ` data-alert="${alert}"` : ''} data-map-overlay-x="${x}" data-map-overlay-y="${y}" aria-label="${escapeHtml(`${field.title} · ${field.status}`)}">
      <circle class="mapa-field-hit" r="22"/>
      ${field.workedRatio > 0 ? `<circle class="mapa-work-ring" r="17" stroke-dasharray="${dash} ${circumference - dash}" transform="rotate(-90)"/>` : ''}
      <g class="mapa-field-badge"><circle r="13"/><text text-anchor="middle" y="4">${badge}</text>
        ${cropMark ? `<text class="mapa-field-crop ${cropClass}" x="10" y="-8">${cropMark}</text>` : ''}
      </g>
      ${riskMark ? `<text x="-12" y="20" text-anchor="middle" aria-hidden="true">${riskMark}</text>` : ''}
      ${machine ? `<text class="mapa-machine" x="-14" y="-15" aria-label="${machine === 'OWN' ? 'Працює власна техніка' : 'Працює підрядник'}">🚜</text>` : ''}
    </g>`;
  }).join('');
  const oblastChips = oblasts.map(({ oblast, x, y }) => {
    const warning = oblast.problems > 0 ? ' · !' : '';
    const weather = oblast.weather.kind === 'RAIN' ? '☂' : oblast.weather.kind === 'SNOW' ? '❄' : '☀';
    const noun = oblast.fieldCount === 1 ? 'поле' : 'полів';
    const label = `${oblast.name}: ${oblast.fieldCount} ${noun} · ${oblast.actions} дії${warning} · ${weather} ${Math.round(oblast.weather.tMaxC)}°`;
    return `<g class="mapa-oblast-chip" data-map-oblast-chip="${escapeHtml(oblast.oblastId)}" data-map-overlay-x="${x}" data-map-overlay-y="${y}" role="button" tabindex="0" aria-label="${escapeHtml(label)}">
      <rect x="-72" y="-13" width="144" height="26" rx="8"/><text text-anchor="middle" y="4">${oblast.fieldCount} пол. · ${oblast.actions} дії${warning} · ${weather} ${Math.round(oblast.weather.tMaxC)}°</text>
    </g>`;
  }).join('');
  const weather = options.selectedWeather;
  const weatherChip = weather && focusedOblastId ? `<g class="mapa-weather-chip" data-map-overlay-x="${(weather.bounds.minX + weather.bounds.maxX) / 2}" data-map-overlay-y="${weather.bounds.minY + 22}" aria-label="Погода в області">
    <rect x="-68" y="-12" width="136" height="24" rx="8"/>
    <text text-anchor="middle" y="4">
      ${weather.kind === 'RAIN' ? '☂' : weather.kind === 'SNOW' ? '❄' : '☀'} ${Math.round(weather.tMaxC)}° / ${Math.round(weather.tMinC)}° · ${weather.rainMm} мм
    </text>
  </g>` : '';
  const weatherStrokes = weather && weather.kind !== 'CLEAR' && focusedOblastId && !reducedMotion
    && desktop
    ? Array.from({ length: 40 }, (_, index) => {
      const { minX, minY, maxX, maxY } = weather.bounds;
      const x = minX + ((index * 37) % 97) / 97 * (maxX - minX);
      const y = minY + ((index * 61) % 89) / 89 * (maxY - minY);
      return weather.kind === 'SNOW'
        ? `<path d="M${x} ${y - 1}v2m-1-1h2"/>`
        : `<path d="M${x} ${y}l-1 3"/>`;
    }).join('')
    : '';
  const weatherOverlay = weatherStrokes
    ? `<defs><clipPath id="map-weather-clip"><path d="${weather?.path ?? ''}"/></clipPath></defs>
      <g class="mapa-weather-strokes" clip-path="url(#map-weather-clip)" aria-hidden="true">${weatherStrokes}</g>`
    : '';
  const accessibilityHtml = options.includeAccessibility === false ? '' : (() => {
    const srFields = model.fields.map((field) => `<li><button class="ui-button ui-button--secondary" type="button" data-map-object="field:${escapeHtml(field.fieldId)}" aria-label="${escapeHtml(`${field.title} · ${field.status}`)}">${escapeHtml(`${field.title} · ${field.status}`)}</button></li>`).join('');
    const srOblasts = options.accessibleOblasts.map((oblast) => `<li><button class="ui-button ui-button--secondary" type="button" data-map-object="oblast:${escapeHtml(oblast.oblastId)}" aria-label="${escapeHtml(oblast.name)}">${escapeHtml(oblast.name)}</button></li>`).join('');
    return `<ul class="mapa-objects sr-only" data-map-objects aria-label="Об’єкти мапи">${srFields}${srOblasts}
      <li><button class="ui-button ui-button--secondary" type="button" data-map-object="yard" aria-label="Господарство">Господарство</button></li></ul>`;
  })();
  const tint = `<rect class="mapa-tint" x="${viewBox.x}" y="${viewBox.y}" width="${viewBox.width}" height="${viewBox.height}" opacity="${model.tint.opacity}"/>`;
  const content = `${tint}${weatherOverlay}${weatherChip}<g class="mapa-phases">${phasePaths}<path class="mapa-worked-path" d="${workedPaths}"/></g><g class="mapa-state-markers">${oblastChips}${fieldMarkers}</g>`;
  return {
    renderKey, content, accessibilityHtml,
    html: `<g class="mapa-state" data-map-render-key="${escapeHtml(renderKey)}" data-map-lod="${lod}">${content}</g>`,
  };
}

export function updateMapState(svg: SVGSVGElement, rendered: RenderedMapStateLayer): boolean {
  let layer = svg.querySelector<SVGGElement>('.mapa-state');
  if (layer?.dataset.mapRenderKey === rendered.renderKey) return false;
  if (!layer) {
    layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    layer.classList.add('mapa-state');
    svg.insertBefore(layer, svg.querySelector('[data-yard-pin]'));
  }
  layer.dataset.mapRenderKey = rendered.renderKey;
  layer.dataset.mapLod = rendered.html.match(/data-map-lod="([^"]+)"/)?.[1] ?? '';
  layer.innerHTML = rendered.content;
  return true;
}
