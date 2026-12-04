import { z } from 'zod';
import { ukraineOblasts } from '../../../data/geo/schema';
import dnipro from '../../../data/geo/dnipro.json';
import { renderButton } from '../../components/Button';
import { renderCard } from '../../components/Card';
import { escapeHtml } from '../../html';
import { projectMap } from './projection';
import './mapa.css';

const lines = z.array(z.array(z.tuple([z.number(), z.number()])).min(2)).min(1).parse(dnipro.lines);
const map = projectMap(ukraineOblasts.features, lines);
let selectedId: string | null = null;
let zoom = 1;
let centerX = 500;
let centerY = 320;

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
    <path class="mapa-region" data-region="${id}" d="${path}" fill-rule="evenodd"
      tabindex="0" role="button" aria-label="${escapeHtml(name)}" aria-pressed="${id === selectedId}"/>`).join('');
  const labels = map.regions.map(({ name, label: [x, y] }) =>
    `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}">${escapeHtml(name)}</text>`).join('');
  return `<h1>Мапа України</h1>${renderCard(`
    <p>Огляд областей України. Виберіть область на мапі.</p>
    <div class="mapa-controls" aria-label="Огляд мапи">${controls}</div>
    <p class="mapa-current" aria-live="polite">${escapeHtml(map.regions.find((region) => region.id === selectedId)?.name ?? 'Область не вибрано')}</p>
    <svg class="mapa-svg" viewBox="0 0 1000 640" role="group" aria-label="Області України">
      ${regions}<path class="mapa-river" d="${map.riverPath}"/>
      <g class="mapa-labels" aria-hidden="true">${labels}</g>
    </svg>
    <p class="mapa-caption">Дніпро · Natural Earth</p>
    <ul class="mapa-name-list" aria-label="Області України">${map.regions.map(({ name }) => `<li>${escapeHtml(name)}</li>`).join('')}</ul>
  `, 'mapa-card')}`;
}

export function mountMapPanel(panel: HTMLElement): void {
  panel.innerHTML = renderMapPanel();
  const svg = panel.querySelector<SVGSVGElement>('.mapa-svg');
  const current = panel.querySelector<HTMLElement>('.mapa-current');
  if (!svg || !current) throw new Error('MAP_PANEL_MISSING');
  const updateView = (): void => {
    const width = 1000 / zoom;
    const height = 640 / zoom;
    svg.setAttribute('viewBox', `${centerX - width / 2} ${centerY - height / 2} ${width} ${height}`);
  };
  updateView();
  const selectedName = (): string => map.regions.find((region) => region.id === selectedId)?.name ?? 'Область не вибрано';
  panel.querySelectorAll<SVGElement>('[data-region]').forEach((element) => {
    const name = element.getAttribute('aria-label') ?? '';
    const select = (): void => {
      selectedId = element.dataset.region ?? null;
      panel.querySelectorAll('[data-region]').forEach((region) =>
        region.setAttribute('aria-pressed', String(region === element)));
      current.textContent = name;
    };
    element.addEventListener('click', select);
    element.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); }
    });
    element.addEventListener('mouseenter', () => { current.textContent = name; });
    element.addEventListener('mouseleave', () => { current.textContent = selectedName(); });
    element.addEventListener('focus', () => { current.textContent = name; });
    element.addEventListener('blur', () => { current.textContent = selectedName(); });
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-map-control]').forEach((button) => {
    button.addEventListener('click', () => {
      const step = 120 / zoom;
      switch (button.dataset.mapControl) {
        case 'zoom-in': zoom = Math.min(4, zoom * 1.5); break;
        case 'zoom-out': zoom = Math.max(1, zoom / 1.5); break;
        case 'left': centerX -= step; break;
        case 'right': centerX += step; break;
        case 'up': centerY -= step; break;
        case 'down': centerY += step; break;
        case 'reset': zoom = 1; centerX = 500; centerY = 320; break;
      }
      centerX = Math.max(0, Math.min(1000, centerX));
      centerY = Math.max(0, Math.min(640, centerY));
      updateView();
    });
  });
}
