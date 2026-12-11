import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { weatherForDate, weatherKind } from '../../core/weather';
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
    expect(selectMapLayers(model, 'COUNTRY', null)).toMatchObject({
      oblastChips: [{ oblastId: 'UA-32', fieldCount: 1 }], fields: [], showCatalogParcels: false, maxContours: 0,
    });
    expect(selectMapLayers(model, 'OBLAST', 'UA-32')).toMatchObject({
      oblastChips: [], fields: [{ fieldId: field.fieldId }], showCatalogParcels: true, maxContours: 0,
    });
    expect(selectMapLayers(model, 'FARM', 'UA-32').maxContours).toBe(200);
    expect(selectMapLayers(model, 'FARM', 'UA-32').contourFields).toHaveLength(1);
  });

  it('переобчислює лише поля, що змінилися, та містить простий бюджетний бенчмарк', () => {
    const state = createInitialStateV40();
    const template = state.fields[0]!;
    state.fields = Array.from({ length: 2_000 }, (_, index) => ({
      ...template, fieldId: `FIELD-${index + 1}`, tenure: 'LEASED',
      leaseUntilMinute: 100_000, cycle: { ...template.cycle, costs: { ...template.cycle.costs } },
      npk: { ...template.npk }, appliedNpk: { ...template.appliedNpk },
    }));
    const started = performance.now();
    const first = selectMapState(state);
    const elapsedMs = performance.now() - started;
    expect(first.fields).toHaveLength(2_000);
    expect(elapsedMs).toBeLessThan(8);

    const field = state.fields[1]!;
    field.tilled = true;
    const next = selectMapState(state);
    expect(next.fields[1]?.phase).toBe('TILLED');
    expect(next.fields[0]).toBe(first.fields[0]);
  });
});
