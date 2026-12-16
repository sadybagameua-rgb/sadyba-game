import { describe, expect, it } from 'vitest';
import type { RegionPlot } from './regionPlots';
import { searchRegionPlots } from './plotSearch';

const plot = (number: number, overrides: Partial<RegionPlot> = {}): RegionPlot => ({
  parcelId: `UA-32-F${String(number).padStart(4, '0')}`, number, name: `Ділянка ${number}`,
  status: 'AVAILABLE', areaHa: 10, cropName: null, stageText: null, visualBadge: null,
  rentUahYear: 100, fieldId: null, anchor: [30, 50], shape: [[0, 0], [1, 0], [0, 1]], ...overrides,
});
const plots = [
  plot(42), plot(2, { name: 'Поле 2', fieldId: 'FIELD-02', cropName: 'Соя', status: 'MINE_RENTED' }),
  plot(4, { name: 'Поле 3', fieldId: 'FIELD-03', cropName: 'Ячмінь', status: 'MINE_OWNED', areaHa: 20 }),
];

describe('пошук ділянок', () => {
  it('знаходить точний номер, назву та культуру без урахування регістру', () => {
    expect(searchRegionPlots(plots, ' № 42 ')[0]?.plot.number).toBe(42);
    expect(searchRegionPlots(plots, 'ДІЛЯНКА 42')[0]?.plot.number).toBe(42);
    expect(searchRegionPlots(plots, 'поле   2')[0]?.plot.number).toBe(2);
    expect(searchRegionPlots(plots, 'ЯЧМІНЬ')[0]?.plot.number).toBe(4);
    expect(searchRegionPlots(plots, 'сОя')[0]?.plot.number).toBe(2);
  });

  it('нормалізує апострофи, не шукає поза переданим списком і обмежує кількість', () => {
    const apostrophe = plot(7, { name: 'Поле Пʼять' });
    expect(searchRegionPlots([apostrophe], "п'ЯТЬ")[0]?.plot.number).toBe(7);
    expect(searchRegionPlots(plots.filter((item) => item.number !== 42), '42')).toEqual([]);
    expect(searchRegionPlots(Array.from({ length: 10 }, (_, index) => plot(index + 1)), 'ділянка')).toHaveLength(8);
    expect(searchRegionPlots(plots, '')).toEqual([]);
  });
});
