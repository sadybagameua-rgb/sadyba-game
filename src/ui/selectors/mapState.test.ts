import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { weatherForDate, weatherKind } from '../../core/weather';
import { selectFieldVisualState } from './fieldVisual';
import { selectMapLod, selectMapLayers, selectMapState, selectMapTint } from './mapState';

describe('модель мапи', () => {
  it('включає стартове поле й погоду власної області', () => {
    const state = createInitialStateV40();
    const model = selectMapState(state);
    const weather = weatherForDate(state.seed, state.catalog.startOblastId, state.calendarDate);
    expect(model.fields).toHaveLength(1);
    expect(model.fields[0]?.phase).toBe('UNRENTED');
    expect(model.oblasts).toHaveLength(1);
    expect(model.oblasts[0]).toMatchObject({
      isHome: true, fieldCount: 1,
      weather: { kind: weatherKind(weather), tMaxC: weather.tMaxC, tMinC: weather.tMinC, rainMm: weather.rainMm },
    });
  });

  it('визначає масштаби й добове освітлення на межах', () => {
    expect([1.99, 2, 4.99, 5].map((zoom) => selectMapLod(zoom, null)))
      .toEqual(['COUNTRY', 'OBLAST', 'OBLAST', 'FARM']);
    expect(selectMapLod(1, 'UA-32')).toBe('OBLAST');
    expect(selectMapTint('2026-07-01', 0)).toEqual({ phase: 'NIGHT', opacity: 0.35 });
    expect(selectMapTint('2026-07-01', 720)).toEqual({ phase: 'DAY', opacity: 0 });
  });

  it('обирає шари країни, області та господарства', () => {
    const state = createInitialStateV40();
    const field = state.fields[0]!;
    field.tenure = 'LEASED';
    const model = selectMapState(state);
    expect(selectMapLayers(model, 'COUNTRY')).toMatchObject({
      oblastChips: [{ oblastId: 'UA-32', fieldCount: 1 }], fields: [], showCatalogParcels: false, maxContours: 0,
    });
    expect(selectMapLayers(model, 'OBLAST')).toMatchObject({
      oblastChips: [], fields: [{ fieldId: field.fieldId }], showCatalogParcels: false, maxContours: 0,
    });
    expect(selectMapLayers(model, 'FARM').maxContours).toBe(200);
    expect(selectMapLayers(model, 'FARM').showCatalogParcels).toBe(true);
    expect(selectMapLayers(model, 'FARM').contourFields).toHaveLength(1);
  });

  it('підсумовує поля та погоду окремо для кожної області', () => {
    const state = createInitialStateV40();
    const first = state.fields[0]!;
    first.tenure = 'LEASED';
    first.leaseUntilMinute = state.gameMinute + 100_000;
    state.fields.push({ ...structuredClone(first), fieldId: 'FIELD-02', oblastId: 'UA-46' });
    const model = selectMapState(state);
    for (const id of ['UA-32', 'UA-46']) {
      const region = model.oblasts.find((item) => item.oblastId === id);
      const weather = weatherForDate(state.seed, id, state.calendarDate);
      const fields = model.fields.filter((field) => field.oblastId === id);
      expect(region).toMatchObject({
        fieldCount: 1,
        actions: fields.filter((field) => field.badge === 'ACTION' || field.badge === 'READY').length,
        weather: { kind: weatherKind(weather), tMaxC: weather.tMaxC, tMinC: weather.tMinC, rainMm: weather.rainMm },
      });
    }
    expect(model.oblasts).toHaveLength(2);
    expect(selectMapLayers(model, 'OBLAST').fields).toHaveLength(2);
  });

  it('обмежує кількість контурів, зберігаючи решту маркерів', () => {
    const state = createInitialStateV40();
    const field = state.fields[0]!;
    field.tenure = 'LEASED';
    state.fields = Array.from({ length: 205 }, (_, i) => ({
      ...structuredClone(field), fieldId: `FIELD-${i + 1}`,
    }));
    const layers = selectMapLayers(selectMapState(state), 'FARM');
    expect(layers.fields).toHaveLength(205);
    expect(layers.contourFields).toHaveLength(200);
  });

  it('переобчислює змінене поле між копіями стану й реагує на глобальні ресурси', () => {
    const state = createInitialStateV40();
    const template = state.fields[0]!;
    template.tenure = 'LEASED';
    template.leaseUntilMinute = state.gameMinute + 100_000;
    state.fields.push({ ...structuredClone(template), fieldId: 'FIELD-02' });
    const first = selectMapState(state);

    const nextState = structuredClone(state);
    nextState.fields[1]!.tilled = true;
    const next = selectMapState(nextState);
    expect(next.fields[0]).toBe(first.fields[0]);
    expect(next.fields[1]).not.toBe(first.fields[1]);
    expect(next.fields[1]?.phase).toBe('TILLED');

    const later = structuredClone(nextState);
    later.gameMinute += 1;
    const afterMinute = selectMapState(later);
    expect(afterMinute.fields[0]).toBe(next.fields[0]);
    expect(afterMinute.fields[1]).toBe(next.fields[1]);

    const working = structuredClone(later);
    working.activeTasks.push({
      taskId: 'analysis-2', kind: 'SOIL_ANALYSIS', targetFieldId: 'FIELD-02',
      executor: 'CONTRACTOR', durationMinutes: 60, remainingMinutes: 30,
    });
    const afterTask = selectMapState(working);
    expect(afterTask.fields[0]).toBe(afterMinute.fields[0]);
    expect(afterTask.fields[1]?.workKind).toBe('SOIL_ANALYSIS');

    const expiring = structuredClone(later);
    expiring.gameMinute = expiring.fields[0]!.leaseUntilMinute! - 29 * 1440;
    const afterExpiryWarning = selectMapState(expiring);
    expect(afterExpiryWarning.fields[0]?.alerts.leaseExpiring).toBe(true);

    const paused = structuredClone(later);
    paused.isPaused = true;
    const afterPause = selectMapState(paused);
    expect(afterPause.fields[0]).not.toBe(afterMinute.fields[0]);
    expect(afterPause.fields[0]?.badge).toBe(selectFieldVisualState(paused, 'FIELD-01').badge);
  });

  it('переобчислює змінений порядок полів і не переносить дані між різними іграми', () => {
    const state = createInitialStateV40();
    state.fields[0]!.tenure = 'LEASED';
    state.fields[0]!.leaseUntilMinute = 100_000;
    state.fields.push({ ...structuredClone(state.fields[0]!), fieldId: 'FIELD-02' });
    const first = selectMapState(state);
    const reordered = structuredClone(state);
    reordered.fields.reverse();
    const next = selectMapState(reordered);
    expect(next.fields[0]?.title).toContain('Поле 1');
    expect(next.fields[0]).not.toBe(first.fields[1]);

    const anotherGame = structuredClone(state);
    anotherGame.seed += 1;
    const other = selectMapState(anotherGame);
    expect(other.fields[0]).not.toBe(first.fields[0]);
    expect(other.fields[0]?.badge).toBe(selectFieldVisualState(anotherGame, 'FIELD-01').badge);
  });

  it('переобчислює лише поля, що змінилися, та містить простий бюджетний бенчмарк', () => {
    const state = createInitialStateV40();
    const template = state.fields[0]!;
    state.fields = Array.from({ length: 2_000 }, (_, index) => ({
      ...template, fieldId: `FIELD-${index + 1}`, tenure: 'LEASED',
      leaseUntilMinute: 100_000, cycle: { ...template.cycle, costs: { ...template.cycle.costs } },
      npk: { ...template.npk }, appliedNpk: { ...template.appliedNpk },
    }));
    const first = selectMapState(state);
    expect(first.fields).toHaveLength(2_000);

    const field = state.fields[1]!;
    const timings: number[] = [];
    let next = first;
    for (let i = 0; i < 5; i++) {
      field.tilled = !field.tilled;
      const started = performance.now();
      next = selectMapState(state);
      timings.push(performance.now() - started);
    }
    timings.sort((a, b) => a - b);
    expect(timings[2]).toBeLessThan(30);
    expect(next.fields[1]?.phase).toBe('TILLED');
    expect(next.fields[0]).toBe(first.fields[0]);
  });
});
