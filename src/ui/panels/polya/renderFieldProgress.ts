import type { FieldTask } from '../../../core/types';
import { renderProgress } from '../../components';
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
  return renderProgress({
    className: 'polya-operation-progress',
    label: TASK_LABELS[task.kind],
    value: percent,
    text: label,
    fillClass: 'polya-operation-fill',
    labelClass: 'polya-operation-label',
  });
}
