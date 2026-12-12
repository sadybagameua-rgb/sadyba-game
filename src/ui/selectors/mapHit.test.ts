import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { projectMap } from '../panels/mapa/projection';
import { ukraineOblasts } from '../../data/geo/schema';
import { pickMapObject } from './mapHit';
import { selectMapState } from './mapState';
import { pickRegion } from './mapRegions';

describe('hit-test об’єктів мапи', () => {
  it('підтримує допуск пальця та пріоритет пін, поле, ділянка, область', () => {
    const model = selectMapState(createInitialStateV40());
    const hitModel = {
      ...model,
      yard: { x: 10, y: 10, radiusUnits: 20 },
      fieldTargets: [{ fieldId: 'FIELD-01', x: 10, y: 10, radiusUnits: 16 }],
      parcelTargets: [{ parcelId: 'UA-32-F0001', x: 10, y: 10, radiusUnits: 8 }],
      regions: projectMap(ukraineOblasts.features, []).regions,
    };
    expect(pickMapObject(hitModel, { x: 10, y: 10 }, 1, 22)).toEqual({ kind: 'yard' });
    hitModel.yard.x = 100;
    expect(pickMapObject(hitModel, { x: 10, y: 10 }, 1, 22)).toEqual({ kind: 'field', fieldId: 'FIELD-01' });
    hitModel.fieldTargets = [];
    expect(pickMapObject(hitModel, { x: 10, y: 10 }, 1, 22)).toEqual({ kind: 'parcel', parcelId: 'UA-32-F0001' });
    hitModel.parcelTargets = [];
    const region = hitModel.regions.find((item) => item.id === 'UA-32')!;
    let point: { x: number; y: number } | null = null;
    for (let row = 1; row < 20 && !point; row += 1) {
      for (let col = 1; col < 20 && !point; col += 1) {
        const x = region.bounds.minX + col * (region.bounds.maxX - region.bounds.minX) / 20;
        const y = region.bounds.minY + row * (region.bounds.maxY - region.bounds.minY) / 20;
        if (pickRegion(hitModel.regions, x, y, 22, 1) === 'UA-32') point = { x, y };
      }
    }
    if (!point) throw new Error('MAP_TEST_REGION_POINT_MISSING');
    const { x, y } = point;
    expect(pickMapObject(hitModel, { x, y }, 1, 22)).toEqual({ kind: 'oblast', oblastId: 'UA-32' });
  });

  it('вибирає найближчий об’єкт у межах допуску пальця', () => {
    const model = selectMapState(createInitialStateV40());
    const hitModel = {
      ...model, yard: { x: 1000, y: 1000, radiusUnits: 1 },
      fieldTargets: [
        { fieldId: 'far', x: 20, y: 0, radiusUnits: 1 },
        { fieldId: 'near', x: 10, y: 0, radiusUnits: 1 },
      ],
      parcelTargets: [], regions: [],
    };
    expect(pickMapObject(hitModel, { x: 0, y: 0 }, 1, 22)).toEqual({ kind: 'field', fieldId: 'near' });
    expect(pickMapObject(hitModel, { x: -13, y: 0 }, 1, 22)).toBeNull();
  });
});
