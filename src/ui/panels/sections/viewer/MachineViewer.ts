import * as THREE from 'three';
import { sceneColor } from '../../../../scene/themeColor';
import { renderMachineSilhouette } from '../../../components/MachineSilhouette';
import { renderButton } from '../../../components/Button';
import type { MachineModelSpec, MachinePartRole } from '../../../selectors/machineModel';
import { cameraPosition, clampOrbit, DEFAULT_ORBIT, orbitByPixels, rotateStep, zoomOrbit, type OrbitState } from '../../../selectors/orbitCamera';

export interface MachineViewerHandle {
  element: HTMLElement;
  setSpec(spec: MachineModelSpec): void;
  rotate(direction: 1 | -1): void;
  zoom(factor: number): void;
  reset(): void;
  getOrbit(): OrbitState;
  pause(): void;
  resume(): void;
  dispose(): void;
}

export function createMachineViewer(initialSpec: MachineModelSpec): MachineViewerHandle | { error: 'WEBGL_UNAVAILABLE' } {
  let renderer: THREE.WebGLRenderer;
  const canvas = document.createElement('canvas');
  let context: WebGL2RenderingContext | null = null;
  try {
    const antialias = !window.matchMedia('(max-width: 760px)').matches;
    context = canvas.getContext('webgl2', { antialias });
    if (!context) return { error: 'WEBGL_UNAVAILABLE' };
    renderer = new THREE.WebGLRenderer({ canvas, context, antialias });
  } catch (error) {
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    console.warn('WebGL недоступний:', error);
    return { error: 'WEBGL_UNAVAILABLE' };
  }
  const element = document.createElement('div');
  element.className = 'machine-viewer';
  element.dataset.viewerMode = 'webgl';
  element.innerHTML = `<div class="machine-viewer-stage"></div><div class="machine-viewer-controls">
    ${renderButton({ className: 'staff-action secondary', attributes: ' data-viewer-rotate="left" aria-label="Обертати ліворуч"', content: '←' })}
    ${renderButton({ className: 'staff-action secondary', attributes: ' data-viewer-rotate="right" aria-label="Обертати праворуч"', content: '→' })}
    ${renderButton({ className: 'staff-action secondary', attributes: ' data-viewer-zoom="in" aria-label="Збільшити"', content: '+' })}
    ${renderButton({ className: 'staff-action secondary', attributes: ' data-viewer-zoom="out" aria-label="Зменшити"', content: '−' })}
    ${renderButton({ className: 'staff-action secondary', attributes: ' data-viewer-reset aria-label="Скинути огляд"', content: '0' })}
  </div><p>Ctrl + колесо — масштаб</p>`;
  const stage = element.querySelector<HTMLElement>('.machine-viewer-stage')!;
  canvas.dataset.viewerCanvas = '';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '3D огляд техніки');
  stage.append(canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sceneColor('machine-color-background'));
  scene.add(new THREE.HemisphereLight(sceneColor('machine-color-light'), sceneColor('machine-color-shadow'), 2));
  const light = new THREE.DirectionalLight(sceneColor('machine-color-light'), 2);
  light.position.set(4, 8, 5);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const group = new THREE.Group();
  scene.add(group);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(5, 48), new THREE.MeshLambertMaterial({ color: sceneColor('machine-color-ground') }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const materials = new Map<MachinePartRole, THREE.Material>();
  const roles: MachinePartRole[] = ['body', 'cab', 'glass', 'wheel', 'accent', 'implement'];
  for (const role of roles) materials.set(role, new THREE.MeshStandardMaterial({ color: sceneColor(`machine-color-${role}`), roughness: 0.7 }));
  const abort = new AbortController();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let spec = initialSpec;
  let orbit = clampOrbit({ ...DEFAULT_ORBIT, distance: initialSpec.boundingRadius * 2.8 }, initialSpec.boundingRadius);
  let frame = 0;
  let lastTime = 0;
  let visible = true;
  let paused = false;
  let disposed = false;
  let fallback = false;
  let pointer: { id: number; x: number; y: number } | null = null;
  let lastInteraction = 0;

  function clearParts(): void {
    for (const child of [...group.children]) {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
      group.remove(child);
    }
  }
  function draw(): void {
    if (disposed || fallback) return;
    camera.position.set(...cameraPosition(orbit));
    camera.lookAt(0, 0, 0);
    element.dataset.viewerAzimuth = String(Math.round(orbit.azimuth * 180 / Math.PI));
    renderer.render(scene, camera);
  }
  function active(): boolean { return !disposed && !fallback && !paused && visible && !document.hidden; }
  function tick(time: number): void {
    frame = 0;
    if (!active()) return;
    if (!reduced.matches && !pointer && time - lastInteraction > 1500 && lastTime) {
      orbit = clampOrbit({ ...orbit, azimuth: orbit.azimuth + Math.min(time - lastTime, 100) * 0.00015 }, spec.boundingRadius);
    }
    lastTime = time;
    draw();
    if (!reduced.matches) frame = requestAnimationFrame(tick);
  }
  function invalidate(): void {
    if (active() && !frame) frame = requestAnimationFrame(tick);
  }
  function changeOrbit(next: OrbitState): void {
    orbit = clampOrbit(next, spec.boundingRadius);
    lastInteraction = performance.now();
    invalidate();
  }
  function setSpec(next: MachineModelSpec): void {
    spec = next;
    element.dataset.viewerModel = spec.modelId;
    if (fallback) {
      element.innerHTML = `${renderMachineSilhouette(spec.kind)}<p>3D недоступний у цьому браузері. Показано силует.</p>`;
      return;
    }
    clearParts();
    for (const part of spec.parts) {
      const geometry = part.shape === 'box' ? new THREE.BoxGeometry(...part.size) : new THREE.CylinderGeometry(part.radius, part.radius, part.length, 20);
      const mesh = new THREE.Mesh(geometry, materials.get(part.role)!);
      mesh.position.set(...part.position);
      if (part.shape === 'cylinder') mesh.rotation[part.axis === 'x' ? 'z' : 'x'] = Math.PI / 2;
      group.add(mesh);
    }
    group.scale.setScalar(spec.scale);
    orbit = clampOrbit(orbit, spec.boundingRadius);
    invalidate();
  }
  const resize = new ResizeObserver(() => {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height || disposed || fallback) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    invalidate();
  });
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? false;
    if (visible) invalidate();
    else { cancelAnimationFrame(frame); frame = 0; lastTime = 0; }
  });
  resize.observe(stage);
  intersection.observe(element);
  const signal = abort.signal;
  canvas.addEventListener('pointerdown', (event) => {
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointer || pointer.id !== event.pointerId) return;
    changeOrbit(orbitByPixels(orbit, event.clientX - pointer.x, event.clientY - pointer.y));
    pointer.x = event.clientX; pointer.y = event.clientY;
  }, { signal });
  const endPointer = (event: PointerEvent) => { if (pointer?.id === event.pointerId) { pointer = null; lastInteraction = performance.now(); invalidate(); } };
  canvas.addEventListener('pointerup', endPointer, { signal });
  canvas.addEventListener('pointercancel', endPointer, { signal });
  canvas.addEventListener('lostpointercapture', endPointer, { signal });
  canvas.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    changeOrbit(zoomOrbit(orbit, event.deltaY < 0 ? 0.9 : 1.1));
  }, { signal, passive: false });
  const rotate = (direction: 1 | -1) => changeOrbit(rotateStep(orbit, direction));
  const zoom = (factor: number) => changeOrbit(zoomOrbit(orbit, factor));
  const reset = () => changeOrbit({ ...DEFAULT_ORBIT, distance: spec.boundingRadius * 2.8 });
  canvas.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') rotate(-1);
    else if (event.key === 'ArrowRight') rotate(1);
    else if (event.key === 'ArrowUp') changeOrbit({ ...orbit, elevation: orbit.elevation + Math.PI / 12 });
    else if (event.key === 'ArrowDown') changeOrbit({ ...orbit, elevation: orbit.elevation - Math.PI / 12 });
    else if (event.key === '+' || event.key === '=') zoom(0.9);
    else if (event.key === '-') zoom(1.1);
    else if (event.key === '0') reset();
    else return;
    event.preventDefault();
  }, { signal });
  element.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const rotation = target.closest<HTMLElement>('[data-viewer-rotate]')?.dataset.viewerRotate;
    const scaling = target.closest<HTMLElement>('[data-viewer-zoom]')?.dataset.viewerZoom;
    if (rotation) rotate(rotation === 'left' ? -1 : 1);
    else if (scaling) zoom(scaling === 'in' ? 0.9 : 1.1);
    else if (target.closest('[data-viewer-reset]')) reset();
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; lastTime = 0; }
    else invalidate();
  }, { signal });
  reduced.addEventListener('change', () => { cancelAnimationFrame(frame); frame = 0; lastTime = 0; invalidate(); }, { signal });
  function cleanup(): void {
    abort.abort();
    resize.disconnect(); intersection.disconnect();
    cancelAnimationFrame(frame); frame = 0;
    clearParts();
    floor.geometry.dispose();
    floor.material.dispose();
    for (const material of materials.values()) material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    fallback = true;
    cleanup();
    element.dataset.viewerMode = 'fallback';
    setSpec(spec);
  }, { signal });
  setSpec(spec);
  return {
    element, setSpec, rotate, zoom, reset, getOrbit: () => ({ ...orbit }),
    pause: () => { paused = true; cancelAnimationFrame(frame); frame = 0; lastTime = 0; },
    resume: () => { paused = false; invalidate(); },
    dispose: () => { if (disposed) return; disposed = true; if (!fallback) cleanup(); element.remove(); },
  };
}
