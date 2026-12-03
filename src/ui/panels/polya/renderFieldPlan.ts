import type { FieldViewModel } from '../../selectors/fields';
import { taskDone } from '../../selectors/taskProgress';

export interface FieldOutline {
  width: number;
  height: number;
  path: string;
}

const STAGE_PATTERNS: Record<FieldViewModel['stage'], string> = {
  FALLOW: '<path d="M0 10 10 0" />',
  SOIL_ANALYSIS: '<circle cx="5" cy="5" r="1.5" />',
  SOWN: '<path d="M2 0v10 M7 0v10" stroke-dasharray="1 2" />',
  GROWING: '<path d="M2 0v10 M7 0v10 M0 3l2 2 2-2 M5 7l2 2 2-2" />',
  READY: '<path d="M2 0v10 M7 0v10 M0 2l2 2 2-2 M5 6l2 2 2-2" />',
  HARVESTING: '<path d="M0 2h10 M0 7h10" />',
};

const SOY_PATTERNS: Partial<Record<FieldViewModel['stage'], string>> = {
  SOWN: '<path d="M0 2h10 M0 7h10" stroke-dasharray="1 2" />',
  GROWING: '<path d="M2 0v10 M7 0v10 M2 4l-2-2 M2 4l2-2 M7 8l-2-2 M7 8l2-2" />',
  READY: '<path d="M2 0v10 M7 0v10" /><circle cx="2" cy="3" r="1" /><circle cx="7" cy="7" r="1" />',
  HARVESTING: '<path d="M0 3h10 M0 8h10" stroke-dasharray="2 2" />',
};

export function renderFieldPlan(field: FieldViewModel, outline?: FieldOutline): string {
  const width = Math.sqrt(field.areaHa * 2);
  const height = Math.sqrt(field.areaHa / 2);
  const shape = outline ?? { width, height, path: `M0 0h${width}v${height}H0Z` };
  const id = `field-plan-${field.fieldId}`;
  const knownCrop = field.cropId === null || field.cropId === 'C-03' || field.cropId === 'C-08';
  const pattern = knownCrop
    ? (field.cropId === 'C-08' ? SOY_PATTERNS[field.stage] ?? STAGE_PATTERNS[field.stage] : STAGE_PATTERNS[field.stage])
    : '';
  const done = field.activeTask ? taskDone(field.activeTask) : null;

  return `<svg class="polya-field-plan stage-${field.stage.toLowerCase()}${knownCrop ? '' : ' is-unknown-crop'}" viewBox="0 0 ${shape.width} ${shape.height}" aria-hidden="true" focusable="false">
  <defs>
    <clipPath id="${id}-outline"><path d="${shape.path}" /></clipPath>
    <pattern id="${id}-pattern" width=".08" height=".16" viewBox="0 0 10 10"><g fill="currentColor" stroke="currentColor" stroke-width=".6">${pattern}</g></pattern>
  </defs>
  <g clip-path="url(#${id}-outline)">
    <path class="polya-plan-base" d="${shape.path}" />
    <path class="polya-plan-pattern" d="${shape.path}" fill="url(#${id}-pattern)" />
    ${done === null ? '' : `<rect class="polya-plan-done" x="0" y="0" width="${shape.width * done}" height="${shape.height}" />`}
  </g>
  <path class="polya-plan-outline" d="${shape.path}" />
</svg>`;
}
