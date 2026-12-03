import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../core/initialState';
import type { ActiveTask } from '../../core/types';
import { selectActiveQuests } from './activeQuests';
import { formatGameDateTime } from '../format';

describe('селектор активних завдань', () => {
  it('показує наступний крок і порожній стан без активних робіт', () => {
    const quests = selectActiveQuests(createInitialState());
    expect(quests[0]).toMatchObject({ kind: 'goal', title: 'Орендуйте перше поле', action: 'Орендувати поле' });
    expect(quests[1]).toEqual({ kind: 'empty', title: 'Немає активних робіт' });
  });

  it.each<ActiveTask>([
    { taskId: 'soil', kind: 'SOIL_ANALYSIS', targetFieldId: 'FIELD-01', durationMinutes: 120, remainingMinutes: 60 },
    { taskId: 'sowing', kind: 'SOWING', targetFieldId: 'FIELD-01', durationMinutes: 180, remainingMinutes: 90, machineUnitId: 'M-01-1' },
    { taskId: 'harvest', kind: 'HARVEST', targetFieldId: 'FIELD-01', durationMinutes: 240, remainingMinutes: 120, machineUnitId: 'M-06-1' },
    { taskId: 'delivery', kind: 'DELIVERY', durationMinutes: 360, remainingMinutes: 180, batchId: 'B-1', quantityTons: 1, routeId: 'RT-01', salePriceUahPerTon: 1, truckUnitId: 'M-22-1', operationHours: 3 },
  ])('формує прогрес та ETA для задачі $kind', (task) => {
    const state = createInitialState();
    state.activeTask = task;
    const active = selectActiveQuests(state).find((quest) => quest.kind === 'task');
    expect(active).toMatchObject({
      kind: 'task',
      progressPct: 50,
      unitId: task.kind === 'DELIVERY' ? task.truckUnitId : task.machineUnitId ?? null,
    });
    if (active?.kind === 'task') {
      const expectedMinute = state.gameMinute % 1440 + task.remainingMinutes;
      const [year, month, day] = state.calendarDate.split('-').map(Number);
      const eta = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) + expectedMinute * 60_000);
      expect(active.etaDateTime).toBe(formatGameDateTime(
        eta.toISOString().slice(0, 10),
        expectedMinute % 1440,
      ));
    }
  });

  it('показує ріст культури з назвою з каталогу', () => {
    const state = createInitialState();
    state.field.cropId = 'C-03';
    state.field.stage = 'GROWING';
    state.field.progressPct = 42;
    expect(selectActiveQuests(state)).toContainEqual({
      kind: 'growth',
      title: 'Ріст культури',
      cropName: 'Ярий ячмінь',
      progressPct: 42,
    });
  });
});
