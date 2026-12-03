import type { ActiveTask } from '../../core/types';

export function taskDone(task: ActiveTask): number {
  if (task.durationMinutes <= 0) return 0;
  return Math.max(0, Math.min(1, 1 - task.remainingMinutes / task.durationMinutes));
}
