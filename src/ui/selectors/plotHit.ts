import type { RegionPlot } from './regionPlots';

export function selectPlotTarget(id: string | null, plots: readonly RegionPlot[]): string | null {
  return id && plots.some((plot) => plot.parcelId === id) ? id : null;
}
