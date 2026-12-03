import type { FieldTask } from '../../../core/types';
import { taskDone } from '../../selectors/taskProgress';

export const TASK_LABELS: Record<FieldTask['kind'], string> = {
  SOIL_ANALYSIS: 'Аналіз ґрунту',
  SOWING: 'Посів',
  HARVEST: 'Збір',
};

export function renderFieldProgress(task: FieldTask | null): string {
  if (!task) return '';
  const percent = Math.round(taskDone(task) * 100);
  const label = `${TASK_LABELS[task.kind]} · ${percent} %`;
  return `<div class="polya-operation-progress" role="progressbar" aria-label="${TASK_LABELS[task.kind]}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
    <span class="polya-operation-fill" style="width: ${percent}%"></span><span class="polya-operation-label">${label}</span>
  </div>`;
}
