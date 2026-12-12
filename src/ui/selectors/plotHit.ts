import type { RegionPlot } from './regionPlots';

export function selectPlotTarget(id: string | null, plots: readonly RegionPlot[]): string | null {
  return id && plots.some((plot) => plot.parcelId === id) ? id : null;
}

export function selectNearestPlotPin(
  point: { x: number; y: number },
  pins: readonly { parcelId: string; x: number; y: number; mine: boolean }[],
  radius: number,
): string | null {
  const candidates = pins.map((pin) => ({ ...pin, distance: Math.hypot(pin.x - point.x, pin.y - point.y) }))
    .filter((pin) => pin.distance <= radius);
  candidates.sort((a, b) => Number(b.mine) - Number(a.mine) || a.distance - b.distance);
  return candidates[0]?.parcelId ?? null;
}
