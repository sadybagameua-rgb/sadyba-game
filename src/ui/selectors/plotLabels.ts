export interface PlotLabelCandidate {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export function layoutPlotLabels(
  candidates: readonly PlotLabelCandidate[], viewport: { width: number; height: number }, gap: number,
): Set<string> {
  const visible = new Set<string>();
  const occupied: PlotLabelCandidate[] = [];
  for (const candidate of candidates) {
    const right = candidate.left + candidate.width;
    const bottom = candidate.top + candidate.height;
    if (candidate.left < 0 || candidate.top < 0 || right > viewport.width || bottom > viewport.height) continue;
    if (occupied.some((other) => candidate.left < other.left + other.width + gap
      && right + gap > other.left && candidate.top < other.top + other.height + gap
      && bottom + gap > other.top)) continue;
    occupied.push(candidate);
    visible.add(candidate.id);
  }
  return visible;
}
