import * as THREE from 'three';
import type { Field, FieldTaskV40 } from '../core/types';
import { createFarmVisuals, type FarmVisuals } from './FarmScene';
import { viewOffsetFor, type SceneViewInsets } from './viewOffset';
import { readSceneCamera, writeSceneCamera } from './cameraState';

export type SceneQuality = 'desktop' | 'mobile';
export interface SceneState {
  field: Pick<Field, 'cropId' | 'stage' | 'progressPct' | 'tilled'> & { fieldId: string };
  weather: 'CLEAR' | 'RAIN';
  task?: Pick<FieldTaskV40, 'taskId' | 'kind'> | null;
  harvestProgressPct?: number | null;
}

export class SceneLayer {
  framesRendered = 0;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private visuals: FarmVisuals | null = null;
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 150);
  private target = new THREE.Vector3(0, 1.1, -1.5);
  private quality: SceneQuality = 'desktop';
  private state: SceneState | null = null;
  private observer: ResizeObserver | null = null;
  private motion: MediaQueryList | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private screenScene: THREE.Scene | null = null;
  private screenMaterial: THREE.MeshBasicMaterial | null = null;
  private screenGeometry: THREE.PlaneGeometry | null = null;
  private screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private perfOverlay: HTMLDivElement | null = null;
  private perfStart: number | null = null;
  private perfFrames = 0;
  private perfFps: number | null = null;
  private perfLastUpdate: number | null = null;
  private frame: number | null = null;
  private lastFrame: number | null = null;
  private paused = false;
  private disposed = false;
  private dragging = false;
  private pointerId: number | null = null;
  private pointerX = 0;
  private pointerY = 0;
  private azimuth = 0.28;
  private elevation = 0.48;
  private distance = 31;
  private viewInsets: SceneViewInsets = { top: 0, bottom: 0, left: 0, right: 0 };
  private dustTimer: number | null = null;

  mountOnce(canvas: HTMLCanvasElement): boolean {
    if (this.disposed) return false;
    if (this.canvas) return this.canvas === canvas && this.renderer !== null;
    this.canvas = canvas;
    try {
      const context = canvas.getContext('webgl2', { antialias: false, alpha: false });
      if (!context) {
        canvas.dataset.sceneError = '3D-сцена недоступна у цьому браузері.';
        return false;
      }
      // A multisampled offscreen target enables changing antialiasing without replacing the context.
      this.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, alpha: false });
    } catch {
      canvas.dataset.sceneError = '3D-сцена недоступна у цьому браузері.';
      return false;
    }
    delete canvas.dataset.sceneError;
    try {
      const saved = readSceneCamera(window.sessionStorage);
      if (saved) {
        this.azimuth = saved.azimuth;
        this.elevation = saved.elevation;
        this.distance = saved.distance;
      }
    } catch {
      // Session storage can be blocked by browser privacy settings.
    }
    if (new URLSearchParams(window.location.search).get('perf') === '1') {
      const overlay = document.createElement('div');
      overlay.dataset.scenePerf = '';
      overlay.setAttribute('aria-hidden', 'true');
      Object.assign(overlay.style, {
        position: 'fixed', top: 'var(--space-xxs)', left: 'var(--space-xxs)', zIndex: '2147483647',
        pointerEvents: 'none', background: 'var(--color-perf-bg)', color: 'var(--color-white)',
        font: 'var(--font-scene-performance)',
        padding: 'var(--space-xxs) var(--space-control-gap)', borderRadius: 'var(--radius-fuel)',
      });
      overlay.textContent = 'FPS — · Frame — ms CPU · Calls —';
      document.body.appendChild(overlay);
      this.perfOverlay = overlay;
      this.renderer.info.autoReset = false;
      this.updatePerfVisibility();
    }
    this.visuals = createFarmVisuals();
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (this.state) this.visuals.update(this.state.field, this.state.weather, this.motion.matches, this.state.harvestProgressPct);
    this.motion.addEventListener('change', this.onMotionChange);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('lostpointercapture', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.resize);
      this.observer.observe(canvas);
    } else {
      window.addEventListener('resize', this.resize);
    }
    this.applyQuality();
    this.resize();
    return true;
  }

  update(state: SceneState): void {
    if (this.disposed) return;
    const previousTaskId = this.state?.task?.taskId;
    this.state = state;
    if (state.task && state.task.taskId !== previousTaskId
      && (state.task.kind === 'FERTILIZE' || state.task.kind === 'SPRAY')) this.showOperationDust();
    this.visuals?.update(state.field, state.weather, this.motion?.matches, state.harvestProgressPct);
    this.invalidate();
  }

  setQuality(quality: SceneQuality): void {
    if (this.disposed || this.quality === quality) return;
    this.quality = quality;
    if (quality === 'mobile') this.clearOperationDust();
    this.applyQuality();
    this.resize();
  }

  setViewInsets(insets: SceneViewInsets): void {
    if (this.disposed || (this.viewInsets.top === insets.top
      && this.viewInsets.bottom === insets.bottom
      && this.viewInsets.left === insets.left
      && this.viewInsets.right === insets.right)) return;
    this.viewInsets = { ...insets };
    this.resize();
  }

  pause(): void {
    this.paused = true;
    this.cancelFrame();
    this.clearOperationDust();
  }

  resume(): void {
    if (this.disposed) return;
    this.paused = false;
    this.invalidate();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelFrame();
    this.observer?.disconnect();
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.motion?.removeEventListener('change', this.onMotionChange);
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onPointerDown);
      this.canvas.removeEventListener('pointermove', this.onPointerMove);
      this.canvas.removeEventListener('pointerup', this.onPointerUp);
      this.canvas.removeEventListener('pointercancel', this.onPointerUp);
      this.canvas.removeEventListener('lostpointercapture', this.onPointerUp);
      this.canvas.removeEventListener('wheel', this.onWheel);
      if (this.pointerId !== null && this.canvas.hasPointerCapture(this.pointerId)) {
        this.canvas.releasePointerCapture(this.pointerId);
      }
    }
    this.releaseTarget();
    this.perfOverlay?.remove();
    this.perfOverlay = null;
    this.visuals?.dispose();
    this.renderer?.dispose();
    this.visuals = null;
    this.renderer = null;
  }

  private showOperationDust(): void {
    if (this.quality !== 'desktop' || this.motion?.matches) return;
    const layer = this.canvas?.closest<HTMLElement>('#scene-layer');
    if (!layer) return;
    if (this.dustTimer !== null) window.clearTimeout(this.dustTimer);
    layer.classList.remove('scene-operation-dust');
    void layer.offsetWidth;
    layer.classList.add('scene-operation-dust');
    this.dustTimer = window.setTimeout(() => {
      layer.classList.remove('scene-operation-dust');
      this.dustTimer = null;
    }, 750);
  }

  private clearOperationDust(): void {
    if (this.dustTimer !== null) window.clearTimeout(this.dustTimer);
    this.dustTimer = null;
    this.canvas?.closest<HTMLElement>('#scene-layer')?.classList.remove('scene-operation-dust');
  }

  private releaseTarget(): void {
    this.renderTarget?.dispose();
    this.screenMaterial?.dispose();
    this.screenGeometry?.dispose();
    this.renderTarget = null;
    this.screenMaterial = null;
    this.screenGeometry = null;
    this.screenScene = null;
  }

  private applyQuality(): void {
    if (!this.renderer || !this.visuals) return;
    this.renderer.shadowMap.enabled = this.quality === 'desktop';
    this.visuals.sun.castShadow = this.quality === 'desktop';
    this.releaseTarget();
    if (this.quality === 'desktop') {
      this.renderTarget = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
      this.screenMaterial = new THREE.MeshBasicMaterial({ map: this.renderTarget.texture, toneMapped: false });
      this.screenGeometry = new THREE.PlaneGeometry(2, 2);
      this.screenScene = new THREE.Scene();
      this.screenScene.add(new THREE.Mesh(this.screenGeometry, this.screenMaterial));
    }
  }

  private resize = (): void => {
    if (!this.canvas || !this.renderer) return;
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'desktop' ? 1.5 : 1.25);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.renderTarget?.setSize(Math.floor(width * dpr), Math.floor(height * dpr));
    this.camera.aspect = width / height;
    const view = viewOffsetFor({ width, height }, this.viewInsets);
    if (view.x === 0 && view.y === 0) this.camera.clearViewOffset();
    else this.camera.setViewOffset(view.fullWidth, view.fullHeight, view.x, view.y, view.width, view.height);
    this.camera.updateProjectionMatrix();
    this.updatePerfVisibility();
    this.invalidate();
  };

  private updatePerfVisibility(): void {
    if (!this.perfOverlay || !this.canvas) return;
    this.perfOverlay.hidden = document.hidden || !this.canvas.isConnected
      || this.canvas.getClientRects().length === 0
      || window.getComputedStyle(this.canvas).visibility === 'hidden';
  }

  private invalidate(): void {
    this.schedule();
  }

  private schedule(): void {
    if (this.frame === null && this.renderer && !this.disposed && !this.paused && !document.hidden) {
      this.frame = window.requestAnimationFrame(this.draw);
    }
  }

  private cancelFrame(): void {
    if (this.frame !== null) window.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.lastFrame = null;
    this.perfStart = null;
    this.perfFrames = 0;
    this.perfFps = null;
    this.perfLastUpdate = null;
  }

  private draw = (time: number): void => {
    this.frame = null;
    if (!this.renderer || !this.visuals || this.disposed || this.paused || document.hidden) return;
    if (this.quality === 'mobile' && this.lastFrame !== null && time - this.lastFrame < 1000 / 30) {
      this.schedule();
      return;
    }
    const reduced = this.motion?.matches ?? false;
    this.lastFrame = time;
    const horizontal = this.distance * Math.cos(this.elevation);
    this.camera.position.set(
      this.target.x + horizontal * Math.sin(this.azimuth),
      this.target.y + this.distance * Math.sin(this.elevation),
      this.target.z + horizontal * Math.cos(this.azimuth),
    );
    this.camera.lookAt(this.target);
    const perfStart = this.perfOverlay ? performance.now() : 0;
    if (this.perfOverlay) this.renderer.info.reset();
    if (this.renderTarget && this.screenScene) {
      this.renderer.setRenderTarget(this.renderTarget);
      this.renderer.render(this.visuals.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.screenScene, this.screenCamera);
    } else {
      this.renderer.render(this.visuals.scene, this.camera);
    }
    this.framesRendered += 1;
    if (this.perfOverlay) {
      if (!reduced) {
        if (this.perfStart === null) this.perfStart = time;
        else {
          this.perfFrames += 1;
          if (time - this.perfStart >= 500) {
            this.perfFps = this.perfFrames * 1000 / (time - this.perfStart);
            this.perfFrames = 0;
            this.perfStart = time;
          }
        }
      }
      if (this.perfLastUpdate === null || time - this.perfLastUpdate >= 250) {
        const fps = reduced || this.perfFps === null ? '—' : this.perfFps.toFixed(1);
        const ms = (performance.now() - perfStart).toFixed(1);
        this.perfOverlay.textContent = `FPS ${fps} · Frame ${ms} ms CPU · Calls ${this.renderer.info.render.calls}`;
        this.perfLastUpdate = time;
        this.updatePerfVisibility();
      }
    }
  };

  private onVisibilityChange = (): void => {
    this.updatePerfVisibility();
    if (document.hidden) this.cancelFrame();
    else this.invalidate();
  };

  private onMotionChange = (): void => {
    this.cancelFrame();
    if (this.motion?.matches) this.clearOperationDust();
    if (this.state) this.visuals?.update(this.state.field, this.state.weather, this.motion?.matches, this.state.harvestProgressPct);
    this.invalidate();
  };

  private onPointerDown = (event: PointerEvent): void => {
    this.dragging = true;
    this.pointerId = event.pointerId;
    this.pointerX = event.clientX;
    this.pointerY = event.clientY;
    this.canvas?.setPointerCapture(event.pointerId);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging || event.pointerId !== this.pointerId) return;
    this.azimuth -= (event.clientX - this.pointerX) * 0.008;
    this.elevation = THREE.MathUtils.clamp(this.elevation + (event.clientY - this.pointerY) * 0.004, 0.18, 1.12);
    this.pointerX = event.clientX;
    this.pointerY = event.clientY;
    this.invalidate();
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    this.dragging = false;
    this.pointerId = null;
    this.saveCamera();
  };

  private onWheel = (event: WheelEvent): void => {
    this.distance = THREE.MathUtils.clamp(this.distance + event.deltaY * 0.018, 14, 48);
    this.saveCamera();
    this.invalidate();
  };

  private saveCamera(): void {
    try {
      writeSceneCamera(window.sessionStorage, {
        azimuth: this.azimuth, elevation: this.elevation, distance: this.distance,
      });
    } catch {
      // Session storage can be blocked by browser privacy settings.
    }
  }
}
