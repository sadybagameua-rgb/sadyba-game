import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createInitialState } from '../core/initialState';
import { createFarmVisuals } from './FarmScene';
import { sceneColor } from './themeColor';
import { readSceneThemeToken } from './themeColor.testSupport';

describe('farm visuals', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('window', {
      getComputedStyle: () => ({ getPropertyValue: readSceneThemeToken }),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('updates crops and weather, disposing replaced instanced resources', () => {
    const visuals = createFarmVisuals();
    const field = createInitialState().field;
    visuals.update({ ...field, cropId: 'C-03', stage: 'GROWING', progressPct: 20 }, 'CLEAR');
    const instanced: THREE.InstancedMesh[] = [];
    visuals.scene.traverse((object) => { if (object instanceof THREE.InstancedMesh) instanced.push(object); });
    const crops = instanced.find((mesh) => mesh.count > 70)!;
    const dispose = vi.spyOn(crops, 'dispose');
    const geometryDispose = vi.spyOn(crops.geometry, 'dispose');
    visuals.update({ ...field, cropId: 'C-03', stage: 'READY', progressPct: 100 }, 'RAIN');
    expect(dispose).toHaveBeenCalledOnce();
    expect(geometryDispose).toHaveBeenCalledOnce();
    expect((visuals.scene.background as THREE.Color).getHex()).toBe(sceneColor('scene-color-sky-rain'));
    expect((visuals.scene.fog as THREE.Fog).color.getHex()).toBe(sceneColor('scene-color-sky-rain'));
    expect(visuals.sun.intensity).toBe(1.1);
    const activeInstances: THREE.InstancedMesh[] = [];
    visuals.scene.traverse((object) => { if (object instanceof THREE.InstancedMesh) activeInstances.push(object); });
    expect(activeInstances.filter((mesh) => mesh.count > 70)).toHaveLength(2);
    visuals.update(field, 'CLEAR');
    expect((visuals.scene.background as THREE.Color).getHex()).toBe(sceneColor('scene-color-sky-clear'));
    visuals.dispose();
  });

  it('при зменшеному русі приховує дощ, залишаючи похмуре небо', () => {
    const visuals = createFarmVisuals();
    const field = createInitialState().field;
    let rain: THREE.InstancedMesh | undefined;
    visuals.scene.traverse((object) => {
      if (object instanceof THREE.InstancedMesh && object.count === 70) rain = object;
    });
    expect(rain).toBeDefined();
    visuals.update(field, 'RAIN', true);
    expect(rain!.visible).toBe(false);
    expect((visuals.scene.background as THREE.Color).getHex()).toBe(sceneColor('scene-color-sky-rain'));
    visuals.update(field, 'RAIN', false);
    expect(rain!.visible).toBe(true);
    visuals.dispose();
  });
});
