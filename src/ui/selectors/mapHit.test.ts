import { describe, expect, it } from 'vitest';
import { createInitialStateV40 } from '../../core/initialStateV40';
import { projectMap } from '../panels/mapa/projection';
import { ukraineOblasts } from '../../data/geo/schema';
import { pickMapObject } from './mapHit';
import { selectMapState } from './mapState';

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
    const x = (region.bounds.minX + region.bounds.maxX) / 2;
    const y = (region.bounds.minY + region.bounds.maxY) / 2;
    expect(pickMapObject(hitModel, { x, y }, 1, 22)).toEqual({ kind: 'oblast', oblastId: 'UA-32' });
  });
});
