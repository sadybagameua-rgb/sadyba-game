import * as THREE from 'three';
import type { Field } from '../core/types';
import { visualAssumptions } from '../core/config';
import { SceneLayer } from './SceneLayer';
import { sceneColor } from './themeColor';

export interface FarmSceneHandle {
  dispose: () => void;
}

function box(
  scene: THREE.Object3D,
  size: [number, number, number],
  position: [number, number, number],
  color: number,
  materialOptions: THREE.MeshStandardMaterialParameters = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...materialOptions }),
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function addFarmhouse(scene: THREE.Object3D): void {
  const { houseWidth, houseHeight, houseDepth } = visualAssumptions;
  const x = -10;
  const z = -7;
  box(scene, [houseWidth, houseHeight, houseDepth], [x, houseHeight / 2, z], sceneColor('scene-color-farmhouse-wall'));

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3, 2, 4),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-farmhouse-roof'), roughness: 0.94 }),
  );
  roof.position.set(x, houseHeight + 1, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  scene.add(roof);

  box(scene, [0.85, 1.35, 0.12], [x, 0.68, z + houseDepth / 2 + 0.07], sceneColor('scene-color-farmhouse-door'));
  box(scene, [0.62, 0.6, 0.1], [x - 1.15, 1.22, z + houseDepth / 2 + 0.08], sceneColor('scene-color-farmhouse-window'));
  box(scene, [0.62, 0.6, 0.1], [x + 1.15, 1.22, z + houseDepth / 2 + 0.08], sceneColor('scene-color-farmhouse-window'));
  box(scene, [0.2, 0.18, 0.14], [x + 0.32, 0.7, z + houseDepth / 2 + 0.15], sceneColor('scene-color-farmhouse-handle'));
}

function addBarn(scene: THREE.Object3D): void {
  box(scene, [4.1, 2.7, 3.8], [9, 1.35, -7], sceneColor('scene-color-barn-wall'));
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.2, 2.3, 4),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-barn-roof'), roughness: 0.95 }),
  );
  roof.position.set(9, 3.65, -7);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  scene.add(roof);
  box(scene, [1.7, 2.15, 0.14], [9, 1.08, -5.02], sceneColor('scene-color-barn-door'));
}

function addSilo(scene: THREE.Object3D): void {
  const silo = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.05, 3.8, 12),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-silo'), roughness: 0.7, metalness: 0.15 }),
  );
  silo.position.set(12, 1.9, -3);
  silo.castShadow = true;
  scene.add(silo);
  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(1.2, 0.8, 12),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-silo-cap'), roughness: 0.8 }),
  );
  cap.position.set(12, 4.2, -3);
  scene.add(cap);
}

function addTrees(scene: THREE.Object3D): void {
  const positions: [number, number, number][] = [
    [-16, -2, 1.1], [-15, 2, 0.9], [-14, 6, 1.2], [14, 7, 1], [18, 4, 1.3],
    [-19, -10, 1.1], [-17, -15, 0.8], [-11, -18, 1], [-4, -19, 1.2],
    [4, -20, 0.9], [12, -18, 1.1], [19, -14, 1.2], [21, -6, 0.9],
    [-21, 8, 1], [21, 10, 1.1], [-22, -4, 0.9],
  ];
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.13, 0.2, 1.45, 7),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-tree-trunk'), roughness: 1 }), positions.length,
  );
  const crowns = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.95, 1),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-tree-crown'), roughness: 1, flatShading: true }), positions.length,
  );
  const dummy = new THREE.Object3D();
  positions.forEach(([x, z, scale], index) => {
    dummy.scale.setScalar(scale);
    dummy.position.set(x, 0.72 * scale, z);
    dummy.updateMatrix();
    trunks.setMatrixAt(index, dummy.matrix);
    dummy.position.y = 1.65 * scale;
    dummy.updateMatrix();
    crowns.setMatrixAt(index, dummy.matrix);
  });
  trunks.castShadow = true;
  crowns.castShadow = true;
  scene.add(trunks, crowns);
}

function addVillage(scene: THREE.Object3D): void {
  const houses: [number, number, number, number][] = [
    [-18, -13, sceneColor('scene-color-village-wall-northwest'), sceneColor('scene-color-village-roof-northwest')], [-13, -16, sceneColor('scene-color-village-wall-west'), sceneColor('scene-color-village-roof-west')],
    [-7, -17, sceneColor('scene-color-village-wall-north'), sceneColor('scene-color-village-roof-north')], [0, -18, sceneColor('scene-color-village-wall-center'), sceneColor('scene-color-village-roof-center')],
    [7, -17, sceneColor('scene-color-village-wall-northeast'), sceneColor('scene-color-barn-wall')], [14, -15, sceneColor('scene-color-village-wall-east'), sceneColor('scene-color-village-roof-east')],
  ];
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(2.8, 1.8, 2.4),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-instance-base'), roughness: 0.9 }), houses.length);
  const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(2.1, 1.35, 4),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-instance-base'), roughness: 0.95 }), houses.length);
  const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.65, 0.08),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-village-window'), roughness: 0.9 }), houses.length);
  const dummy = new THREE.Object3D();
  houses.forEach(([x, z, wallColor, roofColor], index) => {
    dummy.position.set(x, 0.9, z);
    dummy.rotation.y = 0;
    dummy.updateMatrix();
    walls.setMatrixAt(index, dummy.matrix);
    walls.setColorAt(index, new THREE.Color(wallColor));
    dummy.position.y = 2.45;
    dummy.rotation.y = Math.PI / 4;
    dummy.updateMatrix();
    roofs.setMatrixAt(index, dummy.matrix);
    roofs.setColorAt(index, new THREE.Color(roofColor));
    dummy.position.set(x + 0.65, 1, z + 1.24);
    dummy.rotation.y = 0;
    dummy.updateMatrix();
    windows.setMatrixAt(index, dummy.matrix);
  });
  walls.castShadow = true;
  roofs.castShadow = true;
  scene.add(walls, roofs, windows);
  box(scene, [45, 0.04, 2.6], [0, -0.07, -11.3], sceneColor('scene-color-road'));
}

type SceneField = Pick<Field, 'cropId' | 'stage' | 'progressPct' | 'tilled'> & { fieldId: string };

function addField(scene: THREE.Object3D, field: SceneField, harvestProgressPct: number | null): void {
  const { fieldWidth, fieldDepth, cropRows, plantsPerRow } = visualAssumptions;
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(fieldWidth, fieldDepth),
    new THREE.MeshStandardMaterial({
      color: field.cropId ? sceneColor('scene-color-planted-ground')
        : field.tilled ? sceneColor('scene-color-tilled-soil') : sceneColor('scene-color-bare-soil'),
      roughness: 1,
    }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(0, 0.015, 0);
  surface.receiveShadow = true;
  scene.add(surface);

  const furrowMaterial = new THREE.MeshStandardMaterial({
    color: field.cropId ? sceneColor('scene-color-planted-soil')
      : field.tilled ? sceneColor('scene-color-tilled-soil') : sceneColor('scene-color-bare-field'),
    roughness: 1,
  });
  for (let row = 0; row < cropRows; row += 1) {
    const z = -fieldDepth / 2 + ((row + 0.5) * fieldDepth) / cropRows;
    const furrow = new THREE.Mesh(new THREE.BoxGeometry(fieldWidth * 0.94, 0.025, 0.055), furrowMaterial);
    furrow.position.set(0, 0.045, z);
    scene.add(furrow);
  }

  if (!field.cropId || field.stage === 'FALLOW') return;
  const readyCropHeight = harvestProgressPct !== null
    ? 0.72 * (1 - harvestProgressPct / 100)
    : field.stage === 'READY' ? 0.72 : null;
  const height = readyCropHeight ?? 0.2 + (field.progressPct / 100) * 0.48;
  const plantGeometry = new THREE.CylinderGeometry(0.028, 0.042, 1, 5);
  const plantMaterial = new THREE.MeshStandardMaterial({
    color: field.cropId === 'C-03' ? sceneColor('scene-color-barley-leaf') : sceneColor('scene-color-soybean-leaf'),
    roughness: 0.95,
  });
  const count = cropRows * plantsPerRow;
  const plants = new THREE.InstancedMesh(plantGeometry, plantMaterial, count);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let row = 0; row < cropRows; row += 1) {
    const z = -fieldDepth / 2 + ((row + 0.5) * fieldDepth) / cropRows;
    for (let plant = 0; plant < plantsPerRow; plant += 1) {
      const x = -fieldWidth / 2 + ((plant + 0.5) * fieldWidth) / plantsPerRow;
      dummy.position.set(x, height / 2 + 0.05, z);
      dummy.scale.set(1, height, 1);
      dummy.rotation.y = ((row * plantsPerRow + plant) % 4) * 0.12;
      dummy.updateMatrix();
      plants.setMatrixAt(index, dummy.matrix);
      index += 1;
    }
  }
  plants.castShadow = true;
  scene.add(plants);

  if (field.stage === 'READY' && harvestProgressPct === null) {
    const heads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.075, 5, 4),
      new THREE.MeshStandardMaterial({ color: field.cropId === 'C-03' ? sceneColor('scene-color-barley-ready') : sceneColor('scene-color-soybean-ready'), roughness: 1 }),
      count,
    );
    index = 0;
    for (let row = 0; row < cropRows; row += 1) {
      const z = -fieldDepth / 2 + ((row + 0.5) * fieldDepth) / cropRows;
      for (let plant = 0; plant < plantsPerRow; plant += 1) {
        const x = -fieldWidth / 2 + ((plant + 0.5) * fieldWidth) / plantsPerRow;
        dummy.position.set(x, height + 0.12, z);
        dummy.scale.set(0.8, 1.5, 0.8);
        dummy.updateMatrix();
        heads.setMatrixAt(index, dummy.matrix);
        index += 1;
      }
    }
    scene.add(heads);
  }
}

function addWeather(scene: THREE.Object3D, weather: 'CLEAR' | 'RAIN'): THREE.InstancedMesh | null {
  if (weather === 'CLEAR') return null;
  const cloudMaterial = new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-cloud'), roughness: 1 });
  for (let i = 0; i < 5; i += 1) {
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 7), cloudMaterial);
    cloud.scale.set(1.8, 0.62, 0.8);
    cloud.position.set(-5 + i * 2.5, 10 + (i % 2) * 0.5, -12);
    scene.add(cloud);
  }
  const rain = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.018, 0.38, 0.018),
    new THREE.MeshBasicMaterial({ color: sceneColor('scene-color-rain'), transparent: true, opacity: 0.7 }),
    70,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 70; i += 1) {
    dummy.position.set(((i * 13) % 34) - 17, 3 + ((i * 7) % 12), ((i * 17) % 28) - 14);
    dummy.rotation.z = -0.12;
    dummy.updateMatrix();
    rain.setMatrixAt(i, dummy.matrix);
  }
  scene.add(rain);
  return rain;
}

export interface FarmVisuals {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  update: (field: SceneField, weather: 'CLEAR' | 'RAIN', reducedMotion?: boolean, harvestProgressPct?: number | null) => void;
  dispose: () => void;
}

function disposeObjects(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      if (object instanceof THREE.InstancedMesh) object.dispose();
      geometries.add(object.geometry);
      (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => materials.add(material));
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export function createFarmVisuals(): FarmVisuals {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sceneColor('scene-color-sky-clear'));
  scene.fog = new THREE.Fog(sceneColor('scene-color-sky-clear'), 34, 85);
  scene.add(new THREE.HemisphereLight(sceneColor('scene-color-sky-light'), sceneColor('scene-color-ground-light'), 1.8));
  const sun = new THREE.DirectionalLight(sceneColor('scene-color-sunlight'), 2.3);
  sun.position.set(-12, 25, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -25;
  sun.shadow.camera.right = 25;
  sun.shadow.camera.top = 25;
  sun.shadow.camera.bottom = -25;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(visualAssumptions.groundWidth, visualAssumptions.groundDepth),
    new THREE.MeshStandardMaterial({ color: sceneColor('scene-color-ground'), roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);
  addFarmhouse(scene);
  addBarn(scene);
  addSilo(scene);
  addVillage(scene);
  addTrees(scene);

  const fieldGroup = new THREE.Group();
  const rainGroup = new THREE.Group();
  const rain = addWeather(rainGroup, 'RAIN');
  rainGroup.visible = false;
  scene.add(fieldGroup, rainGroup);
  let fieldKey = '';

  return {
    scene, sun,
    update: (field, weather, reducedMotion = false, harvestProgressPct = null) => {
      const key = `${field.cropId}:${field.stage}:${field.progressPct}:${field.tilled ?? false}:${harvestProgressPct ?? ''}`;
      if (fieldKey !== key) {
        disposeObjects(fieldGroup);
        fieldGroup.clear();
        addField(fieldGroup, field, harvestProgressPct);
        fieldKey = key;
      }
      const raining = weather === 'RAIN';
      rainGroup.visible = raining;
      if (rain) rain.visible = !reducedMotion;
      const color = raining ? sceneColor('scene-color-sky-rain') : sceneColor('scene-color-sky-clear');
      (scene.background as THREE.Color).setHex(color);
      (scene.fog as THREE.Fog).color.setHex(color);
      sun.intensity = raining ? 1.1 : 2.3;
    },
    dispose: () => {
      sun.shadow.dispose();
      disposeObjects(scene);
    },
  };
}

export function mountFarmScene(
  canvas: HTMLCanvasElement,
  field: SceneField,
  weather: 'CLEAR' | 'RAIN',
): FarmSceneHandle | null {
  const layer = new SceneLayer();
  layer.update({ field, weather });
  if (!layer.mountOnce(canvas)) {
    layer.dispose();
    return null;
  }
  return layer;
}
