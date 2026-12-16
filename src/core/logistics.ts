export function roadKm(a: readonly [number, number], b: readonly [number, number]): number {
  const radians = Math.PI / 180;
  const latitudeDifference = (b[1] - a[1]) * radians;
  const longitudeDifference = (b[0] - a[0]) * radians;
  const haversine = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(a[1] * radians) * Math.cos(b[1] * radians) * Math.sin(longitudeDifference / 2) ** 2;
  return Number((6371 * 2 * Math.asin(Math.sqrt(Math.min(1, haversine))) * 1.3).toFixed(1));
}
