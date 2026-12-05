export interface OrbitState { azimuth: number; elevation: number; distance: number }
export const DEFAULT_ORBIT: OrbitState = { azimuth: Math.PI / 4, elevation: 0.45, distance: 6 };

export function clampOrbit(o: OrbitState, boundingRadius: number): OrbitState {
  const azimuth = ((o.azimuth + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return { azimuth: azimuth === -Math.PI ? Math.PI : azimuth, elevation: Math.max(0.1, Math.min(1.45, o.elevation)), distance: Math.max(1.6 * boundingRadius, Math.min(5 * boundingRadius, o.distance)) };
}
export function orbitByPixels(o: OrbitState, dx: number, dy: number, pxPerRadian = 200): OrbitState {
  return { ...o, azimuth: o.azimuth + dx / pxPerRadian, elevation: o.elevation + dy / pxPerRadian };
}
export function rotateStep(o: OrbitState, direction: 1 | -1, stepRad = Math.PI / 12): OrbitState { return { ...o, azimuth: o.azimuth + direction * stepRad }; }
export function zoomOrbit(o: OrbitState, factor: number): OrbitState { return { ...o, distance: o.distance * factor }; }
export function cameraPosition(o: OrbitState): [number, number, number] {
  const horizontal = o.distance * Math.cos(o.elevation);
  return [horizontal * Math.sin(o.azimuth), o.distance * Math.sin(o.elevation), horizontal * Math.cos(o.azimuth)];
}
