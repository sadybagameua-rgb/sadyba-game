import { assumptions } from './config';
import { dateForGameMinute } from './calendar';
import { applyCropDay } from './agronomy';
import { weatherForDate } from './weather';
import type { WorldStateV40 } from './types';

export function advanceNonHomeFields(
  current: WorldStateV40,
  fromMinute: number,
  toMinute: number,
): WorldStateV40 {
  if (toMinute <= fromMinute || current.fields.length < 2) return current;
  const state = structuredClone(current);
  for (const field of state.fields.slice(1)) {
    let minute = fromMinute;
    while (minute < toMinute) {
      const nextDay = (Math.floor(minute / 1440) + 1) * 1440;
      const nextMinute = Math.min(toMinute, nextDay);
      const elapsed = nextMinute - minute;
      if (field.stage === 'GROWING') {
        field.growthRemainingMinutes = Math.max(0, field.growthRemainingMinutes - elapsed);
        const totalGrowth = field.cropId === 'C-03'
          ? assumptions.barleyGrowthDurationGameMinutes
          : assumptions.soybeanGrowthDurationGameMinutes;
        field.progressPct = Number((((totalGrowth - field.growthRemainingMinutes) / totalGrowth) * 100).toFixed(1));
        if (field.growthRemainingMinutes === 0) field.stage = 'READY';
      }
      minute = nextMinute;
      if (minute === nextDay) {
        const day = weatherForDate(state.seed, field.oblastId, dateForGameMinute(minute));
        const result = applyCropDay(field, day);
        field.waterMm = result.field.waterMm;
        field.moisturePct = result.field.moisturePct;
        if (field.stage === 'GROWING' && result.field.growth) field.growth = result.field.growth;
      }
    }
  }
  return state;
}
