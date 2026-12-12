type ShapePoint = readonly [number, number];

export function workedPolygon(points: readonly ShapePoint[], ratio: number): ShapePoint[] {
  if (points.length < 3 || ratio <= 0) return [];
  if (ratio >= 1) return [...points];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const axis = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 0 : 1;
  const values = axis === 0 ? xs : ys;
  const boundary = Math.min(...values) + (Math.max(...values) - Math.min(...values)) * ratio;
  const result: ShapePoint[] = [];
  let previous = points[points.length - 1]!;
  for (const current of points) {
    const previousInside = previous[axis] <= boundary;
    const currentInside = current[axis] <= boundary;
    if (previousInside !== currentInside) {
      const fraction = (boundary - previous[axis]) / (current[axis] - previous[axis]);
      result.push([
        previous[0] + (current[0] - previous[0]) * fraction,
        previous[1] + (current[1] - previous[1]) * fraction,
      ]);
    }
    if (currentInside) result.push(current);
    previous = current;
  }
  return result;
}
