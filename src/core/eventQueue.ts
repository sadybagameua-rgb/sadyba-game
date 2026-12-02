import type { ScheduledSimulationEvent } from './types';

function compareEvents(a: ScheduledSimulationEvent, b: ScheduledSimulationEvent): number {
  return a.dueGameMinute - b.dueGameMinute || a.priority - b.priority || a.sequence - b.sequence
    || (a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0);
}

export function enqueueEvent(
  queue: ScheduledSimulationEvent[],
  event: ScheduledSimulationEvent,
): ScheduledSimulationEvent[] {
  if (!Number.isSafeInteger(event.dueGameMinute) || event.dueGameMinute < 0
    || !Number.isSafeInteger(event.sequence) || event.sequence < 0
    || !event.eventId || (event.kind === 'TASK_COMPLETION' && !event.taskId)
    || queue.some((queued) => queued.eventId === event.eventId || queued.sequence === event.sequence)) {
    throw new Error('INVALID_SCHEDULED_EVENT');
  }
  return [...queue, event].sort(compareEvents);
}

export function takeDueEvents(
  queue: ScheduledSimulationEvent[],
  gameMinute: number,
): { due: ScheduledSimulationEvent[]; remaining: ScheduledSimulationEvent[] } {
  let firstFutureIndex = 0;
  while (firstFutureIndex < queue.length && queue[firstFutureIndex]!.dueGameMinute <= gameMinute) {
    firstFutureIndex += 1;
  }
  return {
    due: queue.slice(0, firstFutureIndex),
    remaining: queue.slice(firstFutureIndex),
  };
}
