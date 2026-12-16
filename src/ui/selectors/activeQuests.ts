import type { WorldState } from '../../core/types';
import { getCrop } from '../../data/catalog';
import { formatGameDateTime } from '../format';

export type ActiveQuest =
  | { kind: 'task'; title: string; progressPct: number; unitId: string | null; etaDateTime: string }
  | { kind: 'growth'; title: string; cropName: string; progressPct: number }
  | { kind: 'empty'; title: string };

const TASK_LABELS: Record<NonNullable<WorldState['activeTask']>['kind'], string> = {
  SOIL_ANALYSIS: 'Аналіз ґрунту',
  SOWING: 'Посів',
  HARVEST: 'Збирання',
  DELIVERY: 'Рейс',
};

export function selectActiveQuests(state: WorldState): ActiveQuest[] {
  const quests: ActiveQuest[] = [];

  if (state.activeTask) {
    const task = state.activeTask;
    const minuteOfDay = state.gameMinute % 1440;
    const etaMinute = minuteOfDay + task.remainingMinutes;
    const [year, month, day] = state.calendarDate.split('-').map(Number);
    const etaDate = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) + etaMinute * 60_000)
      .toISOString().slice(0, 10);
    const duration = Math.max(1, task.durationMinutes);
    quests.push({
      kind: 'task',
      title: TASK_LABELS[task.kind],
      progressPct: Math.max(0, Math.min(100, ((duration - task.remainingMinutes) / duration) * 100)),
      unitId: task.kind === 'DELIVERY' ? task.truckUnitId : task.machineUnitId ?? null,
      etaDateTime: formatGameDateTime(etaDate, etaMinute % 1440),
    });
  }

  if (state.field.stage === 'GROWING' && state.field.cropId) {
    quests.push({
      kind: 'growth',
      title: 'Ріст культури',
      cropName: getCrop(state.field.cropId).name,
      progressPct: Math.max(0, Math.min(100, state.field.progressPct)),
    });
  }

  if (!state.activeTask && state.field.stage !== 'GROWING') {
    quests.push({ kind: 'empty', title: 'Немає активних робіт' });
  }
  return quests;
}
