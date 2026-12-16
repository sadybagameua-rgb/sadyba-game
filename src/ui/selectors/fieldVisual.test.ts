import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { selectFieldAgronomy } from './fieldAgronomy';
import { selectFieldVisualState } from './fieldVisual';

describe('стан поля на мапі', () => {
  it('розрізняє неорендоване поле та роботу з прогресом', () => {
    const state = createInitialStateV40();
    const field = state.fields[0]!;
    expect(selectFieldVisualState(state, field.fieldId)).toMatchObject({ phase: 'UNRENTED', badge: 'ACTION' });
    field.tenure = 'LEASED';
    field.leaseUntilMinute = 100_000;
    expect(selectFieldVisualState(state, field.fieldId)).toMatchObject({ phase: 'FALLOW', status: 'Орендовано · вільне' });
    state.activeTasks.push({
      taskId: 'till', kind: 'TILL', targetFieldId: field.fieldId,
      executor: 'CONTRACTOR', durationMinutes: 120, remainingMinutes: 60,
    });
    expect(selectFieldVisualState(state, field.fieldId)).toMatchObject({
      workKind: 'TILL', workedRatio: 0.5, badge: 'WORKING',
    });
  });

  it('показує фазу, посуху й готовність урожаю без службових кодів', () => {
    const state = createInitialStateV40();
    const field = state.fields[0]!;
    Object.assign(field, {
      tenure: 'OWNED', cropId: 'C-08', stage: 'GROWING', progressPct: 60,
      waterMm: 0, moisturePct: 0,
    });
    const visual = selectFieldVisualState(state, field.fieldId);
    expect(visual).toMatchObject({ phase: 'GROWING', badge: 'PROBLEM', alerts: { drought: true } });
    expect(visual.phaseIndex).toBe(selectFieldAgronomy(state, field.fieldId)?.phase.index);
    expect(visual.status).not.toMatch(/FIELD-|C-08|GROWING/);
    field.stage = 'READY';
    expect(selectFieldVisualState(state, field.fieldId).alerts.harvestReady).toBe(true);
    field.waterMm = 150;
    field.progressPct = 100;
    field.growth = {
      sownAtMinute: 0, sumEtcMm: 0, sumEtaMm: 0, frostLossPct: 0,
      lateLossPct: 0, weedsControlled: true, weedWindowMissed: false, lastPhaseIndex: 0,
    };
    expect(selectFieldVisualState(state, field.fieldId)).toMatchObject({
      phase: 'READY', badge: 'READY', alerts: { harvestReady: true },
    });
  });
});
