import type { ActiveTask } from '../../core/types';

export function taskDone(task: Pick<ActiveTask, 'durationMinutes' | 'remainingMinutes'>): number {
  if (task.durationMinutes <= 0) return 0;
  return Math.max(0, Math.min(1, 1 - task.remainingMinutes / task.durationMinutes));
}
