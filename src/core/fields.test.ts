import { describe, expect, it } from 'vitest';
import { assumptions } from './config';
import { createParcelField, createStartField, zeroCosts } from './fields';
import { selectFieldCatalog } from './data/fieldCatalog/selectFieldCatalog';
import { createInitialState } from './initialState';

describe('створення полів', () => {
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
});
