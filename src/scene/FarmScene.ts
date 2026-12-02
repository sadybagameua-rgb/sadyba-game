import * as THREE from 'three';
import type { Field } from '../core/types';
import { visualAssumptions } from '../core/config';

export interface FarmSceneHandle {
  dispose: () => void;
}

function box(
  scene: THREE.Scene,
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

function addFarmhouse(scene: THREE.Scene): void {
  const { houseWidth, houseHeight, houseDepth } = visualAssumptions;
  const x = -10;
  const z = -7;
  box(scene, [houseWidth, houseHeight, houseDepth], [x, houseHeight / 2, z], 0xe9e0ca);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3, 2, 4),
    new THREE.MeshStandardMaterial({ color: 0x7b4938, roughness: 0.94 }),
  );
  roof.position.set(x, houseHeight + 1, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  scene.add(roof);

  box(scene, [0.85, 1.35, 0.12], [x, 0.68, z + houseDepth / 2 + 0.07], 0x624b38);
  box(scene, [0.62, 0.6, 0.1], [x - 1.15, 1.22, z + houseDepth / 2 + 0.08], 0xa6c8c0);
  box(scene, [0.62, 0.6, 0.1], [x + 1.15, 1.22, z + houseDepth / 2 + 0.08], 0xa6c8c0);
  box(scene, [0.2, 0.18, 0.14], [x + 0.32, 0.7, z + houseDepth / 2 + 0.15], 0xd4b267);
}

function addBarn(scene: THREE.Scene): void {
  box(scene, [4.1, 2.7, 3.8], [9, 1.35, -7], 0x9c5e40);
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.2, 2.3, 4),
    new THREE.MeshStandardMaterial({ color: 0x614738, roughness: 0.95 }),
  );
  roof.position.set(9, 3.65, -7);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  scene.add(roof);
  box(scene, [1.7, 2.15, 0.14], [9, 1.08, -5.02], 0x573b2e);
}

function addSilo(scene: THREE.Scene): void {
  const silo = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.05, 3.8, 12),
    new THREE.MeshStandardMaterial({ color: 0xb9c2b1, roughness: 0.7, metalness: 0.15 }),
  );
  silo.position.set(12, 1.9, -3);
  silo.castShadow = true;
  scene.add(silo);
  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(1.2, 0.8, 12),
    new THREE.MeshStandardMaterial({ color: 0x6a7c69, roughness: 0.8 }),
  );
  cap.position.set(12, 4.2, -3);
  scene.add(cap);
}

function addTree(scene: THREE.Scene, x: number, z: number, scale: number): void {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13 * scale, 0.2 * scale, 1.45 * scale, 7),
    new THREE.MeshStandardMaterial({ color: 0x75563a, roughness: 1 }),
  );
  trunk.position.set(x, 0.72 * scale, z);
  trunk.castShadow = true;
  scene.add(trunk);
  const crown = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.95 * scale, 1),
    new THREE.MeshStandardMaterial({ color: 0x56764a, roughness: 1, flatShading: true }),
  );
  crown.position.set(x, 1.65 * scale, z);
  crown.castShadow = true;
  scene.add(crown);
}

function addField(scene: THREE.Scene, field: Field): void {
  const { fieldWidth, fieldDepth, cropRows, plantsPerRow } = visualAssumptions;
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(fieldWidth, fieldDepth),
    new THREE.MeshStandardMaterial({
      color: field.cropId ? 0x756342 : 0x6d5a3f,
      roughness: 1,
    }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(0, 0.015, 0);
  surface.receiveShadow = true;
  scene.add(surface);

  const furrowMaterial = new THREE.MeshStandardMaterial({
    color: field.cropId ? 0x5d633e : 0x947b54,
    roughness: 1,
  });
  for (let row = 0; row < cropRows; row += 1) {
    const z = -fieldDepth / 2 + ((row + 0.5) * fieldDepth) / cropRows;
    const furrow = new THREE.Mesh(new THREE.BoxGeometry(fieldWidth * 0.94, 0.025, 0.055), furrowMaterial);
    furrow.position.set(0, 0.045, z);
    scene.add(furrow);
  }

  if (!field.cropId || field.stage === 'FALLOW') return;
  const height = field.stage === 'READY' ? 0.72 : 0.2 + (field.progressPct / 100) * 0.48;
  const plantGeometry = new THREE.CylinderGeometry(0.028, 0.042, 1, 5);
  const plantMaterial = new THREE.MeshStandardMaterial({
    color: field.cropId === 'C-03' ? 0x91a54d : 0x688848,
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

  if (field.stage === 'READY') {
    const heads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.075, 5, 4),
      new THREE.MeshStandardMaterial({ color: field.cropId === 'C-03' ? 0xd8bd62 : 0xa4b962, roughness: 1 }),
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

function addWeather(scene: THREE.Scene, weather: 'CLEAR' | 'RAIN'): void {
  if (weather === 'CLEAR') return;
  const cloudMaterial = new THREE.MeshStandardMaterial({ color: 0xaeb9bb, roughness: 1 });
  for (let i = 0; i < 5; i += 1) {
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 7), cloudMaterial);
    cloud.scale.set(1.8, 0.62, 0.8);
    cloud.position.set(-5 + i * 2.5, 10 + (i % 2) * 0.5, -12);
    scene.add(cloud);
  }
  const rain = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.018, 0.38, 0.018),
    new THREE.MeshBasicMaterial({ color: 0x91bfd0, transparent: true, opacity: 0.7 }),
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
}

export function mountFarmScene(
  canvas: HTMLCanvasElement,
  field: Field,
  weather: 'CLEAR' | 'RAIN',
): FarmSceneHandle | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    canvas.dataset.sceneError = '3D-сцена недоступна у цьому браузері.';
    return null;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(weather === 'RAIN' ? 0xbac7c7 : 0xc8d8c1);
  scene.fog = new THREE.Fog(0xc8d8c1, 35, 85);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.add(new THREE.HemisphereLight(0xe4f0dc, 0x796b50, 2));
  const sun = new THREE.DirectionalLight(0xfff0d7, weather === 'RAIN' ? 1.5 : 2.5);
  sun.position.set(-12, 25, 16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(visualAssumptions.groundWidth, visualAssumptions.groundDepth),
    new THREE.MeshStandardMaterial({ color: 0x82976b, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);

  addField(scene, field);
  addFarmhouse(scene);
  addBarn(scene);
  addSilo(scene);
  addTree(scene, -16, -2, 1.1);
  addTree(scene, -15, 2, 0.9);
  addTree(scene, -14, 6, 1.2);
  addTree(scene, 14, 7, 1.0);
  addTree(scene, 18, 4, 1.3);
  addWeather(scene, weather);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 150);
  const target = new THREE.Vector3(0, 1.1, -1.5);
  let azimuth = 0.28;
  let elevation = 0.48;
  let distance = 31;
  let frame = 0;
  let isDragging = false;
  let pointerX = 0;
  let pointerY = 0;
  let disposed = false;

  function resize(): void {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function updateCamera(): void {
    const horizontal = distance * Math.cos(elevation);
    camera.position.set(
      target.x + horizontal * Math.sin(azimuth),
      target.y + distance * Math.sin(elevation),
      target.z + horizontal * Math.cos(azimuth),
    );
    camera.lookAt(target);
  }

  function draw(): void {
    if (disposed) return;
    updateCamera();
    renderer.render(scene, camera);
    frame = window.requestAnimationFrame(draw);
  }

  function onPointerDown(event: PointerEvent): void {
    isDragging = true;
    pointerX = event.clientX;
    pointerY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent): void {
    if (!isDragging) return;
    azimuth -= (event.clientX - pointerX) * 0.008;
    elevation = THREE.MathUtils.clamp(elevation + (event.clientY - pointerY) * 0.004, 0.18, 1.12);
    pointerX = event.clientX;
    pointerY = event.clientY;
  }

  function onPointerUp(): void {
    isDragging = false;
  }

  function onWheel(event: WheelEvent): void {
    distance = THREE.MathUtils.clamp(distance + event.deltaY * 0.018, 19, 48);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: true });
  resize();
  draw();

  return {
    dispose: () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
    },
  };
}
