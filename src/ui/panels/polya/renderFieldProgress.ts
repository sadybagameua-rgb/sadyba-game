import type { FieldTask, FieldTaskV40 } from '../../../core/types';
import { renderProgress } from '../../components';
import { taskDone } from '../../selectors/taskProgress';

export const TASK_LABELS: Record<FieldTask['kind'] | FieldTaskV40['kind'], string> = {
  SOIL_ANALYSIS: 'Аналіз ґрунту',
  PEST_SCOUT: 'Огляд шкідників',
  SOWING: 'Посів',
  HARVEST: 'Збір',
  TILL: 'Культивація',
  DISC: 'Дискування',
  FERTILIZE: 'Внесення добрив',
  SPRAY: 'Обприскування',
};

export function renderFieldProgress(task: FieldTask | FieldTaskV40 | null): string {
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
