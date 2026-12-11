export interface SceneCameraState {
  azimuth: number;
  elevation: number;
  distance: number;
}

const KEY = 'sadyba.scene.camera';

export function readSceneCamera(storage: Pick<Storage, 'getItem'>): SceneCameraState | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const { azimuth, elevation, distance } = value as Record<string, unknown>;
    if (typeof azimuth !== 'number' || !Number.isFinite(azimuth)
      || typeof elevation !== 'number' || !Number.isFinite(elevation)
      || typeof distance !== 'number' || !Number.isFinite(distance)) return null;
    return {
      azimuth,
      elevation: Math.max(0.18, Math.min(1.12, elevation)),
      distance: Math.max(14, Math.min(48, distance)),
    };
  } catch {
    return null;
  }
}

export function writeSceneCamera(storage: Pick<Storage, 'setItem'>, camera: SceneCameraState): void {
  try {
    storage.setItem(KEY, JSON.stringify(camera));
  } catch {
    // Storage is optional; the current camera remains usable.
  }
}
