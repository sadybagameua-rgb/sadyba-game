import { describe, expect, it } from 'vitest';
import { assumptions } from './config';
import { createParcelField, createStartField, fieldLabel, getField, homeField, taskForField, zeroCosts } from './fields';
import { selectFieldCatalog } from './data/fieldCatalog/selectFieldCatalog';
import { createInitialState } from './initialState';
import { createInitialStateV40 } from './initialStateV40';
import { soilSupply } from './agronomy';

describe('створення полів', () => {
  it('створює нову гру v40 з ґрунтом із зерна гри та увімкненим радником', () => {
    const state = createInitialStateV40(12345, 'UA-51');
    expect(state.schemaVersion).toBe(40);
    expect(state.fields).toHaveLength(1);
    expect(state.fields[0]).toMatchObject({
      fieldId: 'FIELD-01', oblastId: 'UA-51', tenure: 'NONE',
      npk: soilSupply(12345, 'FIELD-01'),
    });
    expect(state.activeTasks).toEqual([]);
    expect(state.adviser).toEqual({ enabled: true, seenTipIds: [] });
  });

  it('створює незалежні цикли з початковими властивостями', () => {
    const first = createStartField('UA-32');
    const second = createStartField('UA-51');
    first.cycle.costs.RENT = 123;
    expect(second.cycle.costs).toEqual(zeroCosts());
    expect(first.fieldId).toBe('FIELD-01');
    expect(second.oblastId).toBe('UA-51');
    expect(first.areaHa).toBe(assumptions.initialFieldAreaHa);
  });

  it('зберігає властивості ділянки й строк оренди', () => {
    const catalogField = selectFieldCatalog(createInitialState())[0]!;
    const rented = createParcelField(catalogField, 'rented', 100);
    const owned = createParcelField(catalogField, 'owned', 100);
    expect(rented.fieldId).toBe(catalogField.id);
    expect(rented.areaHa).toBe(catalogField.areaHa);
    expect(rented.leaseUntilMinute).toBe(100 + assumptions.parcelRentTermGameMinutes);
    expect(owned.tenure).toBe('OWNED');
    expect(owned.leaseUntilMinute).toBeNull();
  });

  it('шукає поле й задачу за ідентифікатором та не підміняє домашнє поле', () => {
    const home = createStartField('UA-32');
    const parcel = createParcelField(selectFieldCatalog(createInitialState())[0]!, 'rented', 0);
    const state = {
      fields: [home, parcel],
      activeTasks: [{
        taskId: 'task-1', kind: 'TILL' as const, targetFieldId: parcel.fieldId,
        executor: 'CONTRACTOR' as const, durationMinutes: 60, remainingMinutes: 60,
      }],
    };

    expect(homeField(state)).toBe(home);
    expect(fieldLabel(state, home)).toBe('Поле старту');
    expect(fieldLabel(state, parcel)).toBe('Поле 2');
    expect(() => fieldLabel(state, { ...parcel, fieldId: 'missing' })).toThrow('FIELD_NOT_FOUND');
    expect(getField(state, parcel.fieldId)).toBe(parcel);
    expect(taskForField(state, parcel.fieldId)?.taskId).toBe('task-1');
    expect(taskForField(state, home.fieldId)).toBeNull();
    expect(() => getField(state, 'missing')).toThrow('FIELD_NOT_FOUND');
  });
});
