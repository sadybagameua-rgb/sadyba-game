import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../core/initialState';
import { readSceneThemeToken } from './themeColor.testSupport';

const rendererMocks = vi.hoisted(() => {
  const instances: MockRenderer[] = [];
  class MockRenderer {
    shadowMap = { enabled: false, type: 0 };
    info = {
      autoReset: true,
      render: { calls: 0 },
      reset: vi.fn(() => { this.info.render.calls = 0; }),
    };
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    setRenderTarget = vi.fn();
    render = vi.fn(() => {
      if (this.info.autoReset) this.info.reset();
      this.info.render.calls += 1;
    });
    dispose = vi.fn();
    constructor() { instances.push(this); }
  }
  return { instances, MockRenderer };
});
vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  return { ...actual, WebGLRenderer: rendererMocks.MockRenderer };
});

import { SceneLayer } from './SceneLayer';

class MockCanvas extends EventTarget {
  clientWidth = 640;
  clientHeight = 400;
  dataset: Record<string, string> = {};
  isConnected = true;
  getClientRects = () => [{}];
  closest = vi.fn(() => null);
  getContext = vi.fn(() => ({}));
  setPointerCapture = vi.fn();
  hasPointerCapture = vi.fn(() => false);
}

class MockMotion extends EventTarget {
  matches = false;
}

class MockObserver {
  observe = vi.fn();
  disconnect = vi.fn();
}

class MockOverlay {
  dataset: Record<string, string> = {};
  style = {};
  hidden = false;
  textContent = '';
  setAttribute = vi.fn();
  remove = vi.fn();
}

describe('SceneLayer lifecycle', () => {
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;
  let doc: EventTarget & {
    hidden: boolean;
    body: { appendChild: ReturnType<typeof vi.fn> };
    createElement: ReturnType<typeof vi.fn>;
  };
  let location: { search: string };
  let motion: MockMotion;
  let observer: MockObserver;
  let canvas: MockCanvas;
  let layer: SceneLayer;
  const state = createInitialState();

  function tick(time: number): void {
    const queued = [...frames.values()];
    frames.clear();
    queued.forEach((callback) => callback(time));
  }

  beforeEach(() => {
    rendererMocks.instances.length = 0;
    frames = new Map();
    nextFrame = 0;
    doc = Object.assign(new EventTarget(), {
      hidden: false,
      documentElement: {},
      body: { appendChild: vi.fn() },
      createElement: vi.fn(() => new MockOverlay()),
    });
    location = { search: '' };
    motion = new MockMotion();
    observer = new MockObserver();
    canvas = new MockCanvas();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', {
      devicePixelRatio: 3,
      location,
      getComputedStyle: () => ({ visibility: 'visible', getPropertyValue: readSceneThemeToken }),
      matchMedia: () => motion,
      requestAnimationFrame: (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; },
      cancelAnimationFrame: (id: number) => frames.delete(id),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('ResizeObserver', class { observe = observer.observe; disconnect = observer.disconnect; });
    layer = new SceneLayer();
  });

  afterEach(() => { layer.dispose(); vi.unstubAllGlobals(); });

  it('uses the fallback when WebGL is unavailable', () => {
    canvas.getContext.mockReturnValueOnce(null as unknown as object);
    expect(layer.mountOnce(canvas as unknown as HTMLCanvasElement)).toBe(false);
    expect(canvas.dataset.sceneError).toContain('недоступна');
    expect(rendererMocks.instances).toHaveLength(0);
  });

  it('mounts once, updates without replacing the renderer, and applies quality settings', () => {
    layer.update({ field: state.field, weather: 'CLEAR' });
    expect(layer.mountOnce(canvas as unknown as HTMLCanvasElement)).toBe(true);
    expect(layer.mountOnce(canvas as unknown as HTMLCanvasElement)).toBe(true);
    expect(layer.mountOnce(new MockCanvas() as unknown as HTMLCanvasElement)).toBe(false);
    const renderer = rendererMocks.instances[0]!;
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1.5);
    expect(renderer.shadowMap.enabled).toBe(true);
    for (let i = 0; i < 20; i++) layer.update({ field: { ...state.field, progressPct: i }, weather: 'RAIN' });
    expect(rendererMocks.instances).toHaveLength(1);
    tick(0);
    expect(renderer.setRenderTarget.mock.calls[0]?.[0]).not.toBeNull();
    layer.setQuality('mobile');
    expect(renderer.shadowMap.enabled).toBe(false);
    expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(1.25);
    tick(34);
    expect(renderer.render).toHaveBeenCalledTimes(3);
    layer.dispose();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(frames.size).toBe(0);
    expect(layer.mountOnce(canvas as unknown as HTMLCanvasElement)).toBe(false);
  });

  it('stops while hidden or paused and resumes without accumulating loops', () => {
    layer.mountOnce(canvas as unknown as HTMLCanvasElement);
    tick(0);
    expect(frames.size).toBe(0);
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(frames.size).toBe(0);
    layer.update({ field: state.field, weather: 'RAIN' });
    expect(frames.size).toBe(0);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(frames.size).toBe(1);
    layer.pause();
    expect(frames.size).toBe(0);
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(frames.size).toBe(0);
    layer.resume();
    layer.resume();
    expect(frames.size).toBe(1);
  });

  it('renders only on events with or without reduced motion and caps mobile frames', () => {
    motion.matches = true;
    layer.setQuality('mobile');
    layer.mountOnce(canvas as unknown as HTMLCanvasElement);
    tick(0);
    expect(frames.size).toBe(0);
    layer.update({ field: state.field, weather: 'CLEAR' });
    tick(16);
    expect(rendererMocks.instances[0]!.render).toHaveBeenCalledTimes(1);
    tick(34);
    expect(rendererMocks.instances[0]!.render).toHaveBeenCalledTimes(2);
    expect(frames.size).toBe(0);
    motion.matches = false;
    motion.dispatchEvent(new Event('change'));
    tick(50);
    tick(66);
    tick(84);
    expect(rendererMocks.instances[0]!.render).toHaveBeenCalledTimes(3);
    expect(layer.framesRendered).toBe(3);
    expect(frames.size).toBe(0);
  });

  it('only creates the non-interactive performance overlay when requested and removes it', () => {
    layer.mountOnce(canvas as unknown as HTMLCanvasElement);
    expect(doc.createElement).not.toHaveBeenCalled();
    layer.dispose();

    layer = new SceneLayer();
    location.search = '?perf=1';
    layer.mountOnce(canvas as unknown as HTMLCanvasElement);
    const overlay = doc.createElement.mock.results[0]!.value as MockOverlay;
    const renderer = rendererMocks.instances[1]!;
    expect(overlay.style).toMatchObject({ pointerEvents: 'none' });
    expect(overlay.setAttribute).toHaveBeenCalledWith('aria-hidden', 'true');
    expect(renderer.info.autoReset).toBe(false);
    tick(0);
    expect(overlay.textContent).toMatch(/FPS — · Frame [\d.]+ ms CPU · Calls 2/);
    layer.update({ field: state.field, weather: 'CLEAR' });
    tick(500);
    expect(overlay.textContent).toMatch(/FPS 2\.0 · Frame [\d.]+ ms CPU · Calls 2/);
    layer.setQuality('mobile');
    tick(1000);
    expect(overlay.textContent).toMatch(/Calls 1$/);
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(overlay.hidden).toBe(true);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(overlay.hidden).toBe(false);
    layer.dispose();
    expect(overlay.remove).toHaveBeenCalledOnce();
  });
});
