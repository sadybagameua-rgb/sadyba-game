import { orderRegionPlots, type RegionPlot } from './regionPlots';

export interface PlotSearchResult { plot: RegionPlot; exactNumber: boolean }

function normalize(value: string): string {
  return value.toLocaleLowerCase('uk-UA').replace(/['’ʼ]/gu, '').replace(/\s+/gu, ' ').trim();
}

export function searchRegionPlots(plots: readonly RegionPlot[], query: string): PlotSearchResult[] {
  const search = normalize(query);
  if (!search) return [];
  const number = /^(?:(?:№|ділянка|поле)\s*)?(\d+)$/u.exec(search);
  const exactNumber = number ? Number(number[1]) : null;
  return orderRegionPlots(plots).flatMap((plot) => {
    const exact = exactNumber === plot.number;
    const matches = exact || normalize(`${plot.name} ${plot.number} ${plot.cropName ?? ''}`).includes(search);
    return matches ? [{ plot, exactNumber: exact }] : [];
  }).sort((a, b) => Number(b.exactNumber) - Number(a.exactNumber)).slice(0, 8);
}
