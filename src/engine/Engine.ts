import * as THREE from 'three';
import { Assets } from './assets';
import { Post } from './post';
import { makeQuality, type Quality, type QualityPref } from './quality';
import { Sky } from './sky/Sky';
import { Sun } from './sky/Sun';
import type { Locale, LocaleCtx, LocaleId } from './locales/Locale';

type LocaleFactory = (ctx: LocaleCtx) => Locale;

/**
 * Owns the renderer, the shared sky and the set of worlds ("locales").
 * It knows nothing about journeys or UI; the camera pose is supplied each frame by `onFrame`.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.01, 4e5);
  readonly quality: Quality;
  readonly assets: Assets;
  readonly sky: Sky;
  readonly sun = new Sun();
  readonly post: Post;
  time = 0;
  /** 0 = clear, 1 = black */
  veil = 1;
  onFrame: ((dt: number, time: number) => void) | null = null;
  current: Locale | null = null;
  width = 1;
  height = 1;
  pixelRatio = 1;
  /** frames-per-second estimate, for the adaptive resolution and the dev overlay */
  fps = 60;
  /** frame-rate ceiling. 30 halves the work on a slow device, and this camera is slow enough to suit it. */
  maxFps = 60;

  private locales = new Map<LocaleId, Locale>();
  private loading = new Map<LocaleId, Promise<Locale>>();
  private factories = new Map<LocaleId, LocaleFactory>();
  private lru: LocaleId[] = [];
  private raf = 0;
  private last = 0;
  private running = false;
  private frameMs = 16;
  private slowFor = 0;
  private fastFor = 0;
  /** a change of canvas size is only ever applied at the start of a frame, never after one is drawn */
  private sizeDirty = false;
  /** after resolution has had to drop, how long (seconds) to wait before trying a higher one again */
  private raiseHold = 30;
  private raiseAfter = 0;
  private ctx: LocaleCtx;
  private resizeObserver: ResizeObserver;

  constructor(readonly canvas: HTMLCanvasElement, pref: QualityPref) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the final pass does its own tone mapping and encoding
    this.renderer.setClearColor(0x000000, 1);
    this.quality = makeQuality(pref, this.renderer.capabilities.maxTextureSize);
    this.pixelRatio = this.quality.maxPixelRatio;
    this.assets = new Assets(this.renderer);
    this.sky = new Sky(this.renderer, this.quality);
    this.scene.add(this.sky.group, this.sun.mesh);
    this.post = new Post(this.renderer, this.scene, this.camera, this.quality);
    this.ctx = { renderer: this.renderer, assets: this.assets, quality: this.quality, sky: this.sky };
    // Resizing a canvas clears it. Doing that after the frame has been drawn (which is when a
    // ResizeObserver fires) would present one black frame, so only note it here.
    this.resizeObserver = new ResizeObserver(() => { this.sizeDirty = true; });
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  register(id: LocaleId, factory: LocaleFactory) {
    this.factories.set(id, factory);
  }

  async init() {
    this.sky.load();
  }

  isLoaded(id: LocaleId) {
    return this.locales.get(id)?.loaded === true;
  }

  /** Create and load a locale (idempotent). Safe to call ahead of time to preload. */
  ensure(id: LocaleId): Promise<Locale> {
    const have = this.locales.get(id);
    if (have?.loaded) return Promise.resolve(have);
    let p = this.loading.get(id);
    if (!p) {
      p = (async () => {
        const factory = this.factories.get(id);
        if (!factory) throw new Error(`Unknown locale ${id}`);
        const loc = this.locales.get(id) ?? factory(this.ctx);
        this.locales.set(id, loc);
        await loc.load();
        this.scene.add(loc.group);
        this.loading.delete(id);
        return loc;
      })();
      this.loading.set(id, p);
      p.catch(() => this.loading.delete(id));
    }
    return p;
  }

  /** Make a loaded locale the visible one. */
  show(id: LocaleId): Locale {
    const loc = this.locales.get(id);
    if (!loc || !loc.loaded) throw new Error(`Locale ${id} is not loaded`);
    if (this.current === loc) return loc;
    if (this.current) this.current.group.visible = false;
    this.current = loc;
    loc.group.visible = true;
    this.lru = [id, ...this.lru.filter((x) => x !== id)];
    // keep GPU memory bounded: only the three most recent worlds stay resident
    while (this.lru.length > 3) {
      const old = this.lru.pop()!;
      const o = this.locales.get(old);
      if (o && !this.loading.has(old)) {
        this.scene.remove(o.group);
        o.dispose();
        this.locales.delete(old);
      }
    }
    return loc;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** Render exactly one frame with a fixed timestep (used by the screenshot harness). */
  step(dt: number) {
    this.tick(dt, dt * 1000);
  }

  private frame(now: number) {
    const ms = now - this.last;
    // Hold to the ceiling by sitting out display refreshes that come too soon (every other one for
    // 30 on a 60 Hz screen, or for 60 on a 120 Hz one). The margin absorbs timer jitter.
    if (ms < 1000 / this.maxFps - 4) return;
    this.last = now;
    this.tick(Math.min(ms / 1000, 0.1), ms);
  }

  private tick(dt: number, ms: number) {
    this.time += dt;
    if (this.sizeDirty) {
      this.sizeDirty = false;
      this.resize(true);
    }
    this.onFrame?.(dt, this.time);
    const loc = this.current;
    const cam = this.camera;
    if (loc) {
      const [near, far] = loc.nearFar(cam);
      if (near !== cam.near || far !== cam.far) {
        cam.near = near;
        cam.far = far;
      }
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (loc) {
      loc.update(dt, this.time, cam, this.height * this.pixelRatio);
      this.sun.dir.copy(loc.sunDir);
      this.sun.look = loc.sunLook;
      Object.assign(this.sky.weights, loc.sky);
      this.post.exposure = loc.exposure;
      if (this.post.bloom) {
        this.post.bloom.strength = loc.bloomStrength;
        this.post.bloom.threshold = loc.bloomThreshold;
      }
    }
    this.sun.update(cam);
    this.sky.update(cam, this.time, this.pixelRatio, this.height);
    this.post.fade = this.veil;
    this.post.render(dt, this.time);
    this.adapt(ms);
  }

  /** The ceiling moved, so what counted as a slow frame has too: start judging afresh. */
  frameRateChanged() {
    this.frameMs = 1000 / this.maxFps;
    this.slowFor = 0;
    this.fastFor = 0;
    this.raiseAfter = 0;
    this.raiseHold = 30;
  }

  /** Trade resolution for smoothness: a steady frame rate matters more here than pixel count. */
  private adapt(ms: number) {
    this.frameMs += (ms - this.frameMs) * 0.05;
    this.fps = 1000 / this.frameMs;
    if (ms > 250) return; // tab was hidden or a load hitch; not representative
    const max = this.quality.maxPixelRatio, min = Math.min(0.6, max);
    const budget = 1000 / this.maxFps;
    if (this.frameMs > budget * 1.26) { this.slowFor += ms; this.fastFor = 0; }
    else if (this.frameMs < budget * 1.05) { this.fastFor += ms; this.slowFor = 0; }
    else { this.slowFor = 0; this.fastFor = 0; }
    if (this.slowFor > 1200 && this.pixelRatio > min) {
      this.pixelRatio = Math.max(min, this.pixelRatio * 0.86);
      this.slowFor = 0;
      // Do not hunt: each time the resolution has to come down, wait twice as long before trying
      // to raise it again, so a device on the edge settles instead of stepping up and down.
      this.raiseAfter = this.time + this.raiseHold;
      this.raiseHold = Math.min(this.raiseHold * 2, 900);
      this.sizeDirty = true;
    } else if (this.fastFor > 6000 && this.pixelRatio < max && this.time >= this.raiseAfter) {
      this.pixelRatio = Math.min(max, this.pixelRatio * 1.08);
      this.fastFor = 0;
      this.sizeDirty = true;
    }
  }

  resize(force = false) {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    if (w === this.width && h === this.height && !force) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.applySize();
  }

  private applySize() {
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.post.setSize(this.width, this.height, this.pixelRatio);
  }

  dispose() {
    this.stop();
    this.resizeObserver.disconnect();
    this.renderer.dispose();
  }
}
