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
  const done = field.activeTask ? taskDone(field.activeTask) : null;
  const previousStage = field.activeTask?.kind === 'HARVEST' ? 'READY' : 'FALLOW';
  const pattern = (stage: FieldViewModel['stage']): string => knownCrop
    ? (field.cropId === 'C-08' ? SOY_PATTERNS[stage] ?? STAGE_PATTERNS[stage] : STAGE_PATTERNS[stage])
    : '';
  const surface = (stage: FieldViewModel['stage'], patternId: string): string =>
    `<g class="polya-plan-surface stage-${stage.toLowerCase()}${knownCrop ? '' : ' is-unknown-crop'}">
      <path class="polya-plan-base" d="${shape.path}" />
      <path class="polya-plan-pattern" d="${shape.path}" fill="url(#${patternId})" />
    </g>`;

  return `<svg class="polya-field-plan stage-${field.stage.toLowerCase()}${knownCrop ? '' : ' is-unknown-crop'}" viewBox="0 0 ${shape.width} ${shape.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
  <defs>
    <clipPath id="${id}-outline"><path d="${shape.path}" /></clipPath>
    ${done === null ? '' : `<clipPath id="${id}-done"><rect x="0" y="0" width="${shape.width * done}" height="${shape.height}" /></clipPath>
    <clipPath id="${id}-remaining"><rect x="${shape.width * done}" y="0" width="${shape.width * (1 - done)}" height="${shape.height}" /></clipPath>
    <pattern id="${id}-previous" width=".08" height=".16" viewBox="0 0 10 10"><g fill="currentColor" stroke="currentColor" stroke-width=".6">${pattern(previousStage)}</g></pattern>`}
    <pattern id="${id}-pattern" width=".08" height=".16" viewBox="0 0 10 10"><g fill="currentColor" stroke="currentColor" stroke-width=".6">${pattern(field.stage)}</g></pattern>
  </defs>
  <g clip-path="url(#${id}-outline)">
    ${done === null ? surface(field.stage, `${id}-pattern`) : `<g class="polya-plan-remaining" clip-path="url(#${id}-remaining)">${surface(previousStage, `${id}-previous`)}</g>
    <g class="polya-plan-done" clip-path="url(#${id}-done)">${surface(field.stage, `${id}-pattern`)}</g>`}
  </g>
  <path class="polya-plan-outline" d="${shape.path}" />
</svg>`;
}
