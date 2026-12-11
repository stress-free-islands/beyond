import type * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { ENV } from '../content/environments';
import { JOURNEY } from '../content/journeys';
import type { EnvId, Viewpoint } from '../content/types';
import { Director, floatHeight } from '../engine/camera/Director';
import {
  GROUND_DEFAULT, ORBIT_DEFAULT, copyPose, groundPose, makePose, mixPose, orbitPose, smoothDamp, smoother,
  type GroundState, type OrbitState, type Pose,
} from '../engine/camera/rigs';
import { Engine } from '../engine/Engine';
import { registerLocales } from '../engine/locales';
import type { Locale } from '../engine/locales/Locale';
import { useApp, useSettings, type Favorite, type Motion, type Settings } from '../state/store';
import { compileJourney, evalShot, holdTime, type CompiledJourney, type CompiledShot } from './journey';

const MOTION: Record<Motion, number> = { full: 1, gentle: 0.4, still: 0 };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  x = clamp01(x);
  return x * x * (3 - 2 * x);
};
const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/**
 * The conductor: decides what the engine shows, where the camera is, and what is playing,
 * and makes every change of place or mode pass through a slow fade rather than a cut.
 */
export class Experience {
  readonly engine: Engine;
  readonly director = new Director();
  readonly audio = new AudioEngine();

  /** every transition takes a ticket; a newer one cancels the older */
  private token = 0;
  private cover = 1;
  private coverGoal = 1;
  private coverSpeed = 1;
  private waiters: { test: () => boolean; done: () => void }[] = [];

  private journey: CompiledJourney | null = null;
  private run = 0;
  private jt = 0;
  private rate = 0;
  private rateV = { v: 0 };
  private shotIndex = -1;
  private waiting = false;
  private poseA = makePose();
  private poseB = makePose();
  private ext = makePose();
  private so: OrbitState = { ...ORBIT_DEFAULT };
  private sg: GroundState = { ...GROUND_DEFAULT };

  private motion: Motion = 'full';
  private sceneEnv: EnvId = 'earth';
  private music = useSettings.getState().music;
  private ids = 0;
  private titleUntil = 0;
  private lineText = '';
  private lineUntil = Infinity;
  private pushAt = 0;
  private sleepVeil = 0;
  private sleepTimer = 0;
  private unsub: () => void;

  constructor(canvas: HTMLCanvasElement) {
    const s = useSettings.getState();
    this.engine = new Engine(canvas, s.quality);
    registerLocales(this.engine);
    this.engine.onFrame = (dt) => this.frame(dt);
    this.applySettings(s);
    this.unsub = useSettings.subscribe((next) => this.applySettings(next));
    this.sleepTimer = window.setInterval(() => this.sleepTick(), 500);
  }

  dispose() {
    this.unsub();
    clearInterval(this.sleepTimer);
    this.audio.dispose();
    this.engine.dispose();
  }

  // ------------------------------------------------------------------ lifecycle

  /** Load the first world and bring it up behind the title screen. */
  async boot() {
    const e = this.engine;
    try {
      await e.init();
      e.start();
      const loc = await e.ensure('earth');
      e.show('earth');
      this.director.setLocale(loc, 'earth');
      this.director.mode = 'still';
      this.director.setOrbit(this.homeView());
      useApp.setState({ ready: true, env: 'earth', mode: 'still' });
      await this.coverTo(0, 5);
    } catch (err) {
      this.fail(err);
    }
  }

  /** The traveller pressed "Begin": sound may start now. */
  begin() {
    this.audio.start();
    this.setScene(this.sceneEnv);
    useApp.setState({ screen: 'home' });
  }

  private homeView(): Partial<OrbitState> {
    // keep the Earth clear of the menu: to the right on wide screens, above it on tall ones
    return this.engine.camera.aspect > 1
      ? { dist: 3.6, lon: 40, lat: 16, fov: 42, fx: 0.5, fy: 0.02 }
      : { dist: 4.6, lon: 40, lat: 16, fov: 48, fx: 0, fy: 0.5 };
  }

  async home() {
    const token = ++this.token;
    const d = this.director;
    if (this.journey) {
      await this.coverTo(1, 1.2);
      if (token !== this.token) return;
      this.handOff(false);
    }
    d.mode = 'still';
    d.resetLook();
    d.setMove(0, 0, 0);
    this.setLine('');
    useApp.setState({ screen: 'home', mode: 'still', panel: null, menu: null, title: null, journeyId: null });
    await this.coverTo(0, 2.4);
  }

  // ------------------------------------------------------------------ places

  async enterEnv(env: EnvId, mode: 'wander' | 'still', view: number | Favorite = 0) {
    const def = ENV[env];
    const d = this.director;
    useApp.setState({ screen: 'experience', panel: null });
    this.setLine('');
    const here = !this.journey && this.engine.current?.id === env && this.cover < 0.05;
    if (here && typeof view === 'number') {
      // already looking at this world (it was the backdrop): no need to leave it
      d.mode = mode;
      useApp.setState({ mode, env, journeyId: null });
      this.showTitle(def.name, def.subtitle, 7);
      this.gotoView(view, true);
      this.hint(mode);
      return;
    }
    const token = ++this.token;
    await this.coverTo(1, 1.5);
    if (token !== this.token) return;
    if (this.journey) this.handOff(false);
    const loc = await this.load(env);
    if (!loc || token !== this.token) return;
    this.engine.show(env);
    d.external = null;
    d.mode = mode;
    if (typeof view === 'number') {
      const vp = def.viewpoints[view] ?? def.viewpoints[0];
      d.setLocale(loc, vp.anchor ?? def.anchor);
      this.place(vp);
      useApp.setState({ viewpoint: view, viewName: vp.name });
    } else {
      d.setLocale(loc, view.snap.anchor);
      d.adopt(view.snap);
      useApp.setState({ viewpoint: -1, viewName: view.name });
    }
    this.setScene(env);
    useApp.setState({ env, mode, journeyId: null });
    this.showTitle(def.name, def.subtitle, 7);
    await this.coverTo(0, 3.2);
    if (token === this.token) this.hint(mode);
  }

  private hint(mode: 'wander' | 'still') {
    if (mode !== 'wander' || useSettings.getState().hintSeen) return;
    useSettings.getState().set({ hintSeen: true });
    const surface = this.director.kind === 'surface';
    const touch = matchMedia('(pointer: coarse)').matches;
    this.toast(
      touch
        ? surface ? 'Drag to look around · pinch to drift forward' : 'Drag to circle this world · pinch to drift closer'
        : surface ? 'Drag to look around · W A S D to drift · scroll to move' : 'Drag to circle this world · scroll to drift closer or away',
    );
  }

  private async load(env: EnvId): Promise<Locale | null> {
    const slow = window.setTimeout(() => useApp.setState({ loading: true }), 450);
    try {
      return await this.engine.ensure(env);
    } catch (err) {
      this.fail(err);
      return null;
    } finally {
      clearTimeout(slow);
      useApp.setState({ loading: false });
    }
  }

  private place(vp: Viewpoint) {
    const d = this.director;
    if (d.kind === 'space') d.setOrbit(vp.orbit ?? {}, vp.anchor ?? ENV[d.locale!.id].anchor);
    else d.setGround(vp.ground ?? {});
  }

  /** Move to a curated viewpoint: a glide while wandering, a soft dissolve in stillness. */
  gotoView(index: number, forceGlide = false) {
    const app = useApp.getState();
    const d = this.director;
    if (this.journey || !d.locale) return;
    const def = ENV[d.locale.id];
    const n = def.viewpoints.length;
    const i = ((index % n) + n) % n;
    const vp = def.viewpoints[i];
    const anchor = vp.anchor ?? def.anchor;
    useApp.setState({ viewpoint: i, viewName: vp.name });
    const sameBody = d.kind === 'surface' || anchor === d.anchorName;
    const glide = sameBody && this.motion !== 'still' && (forceGlide || app.mode === 'wander') && this.cover < 0.5;
    if (glide) {
      d.flyTo({ orbit: vp.orbit, ground: vp.ground }, this.flightTime(vp));
      return;
    }
    const token = ++this.token;
    void (async () => {
      await this.coverTo(1, 1.1);
      if (token !== this.token) return;
      this.place(vp);
      await this.coverTo(0, 2.2);
    })();
  }

  nextView(step: number) {
    const v = useApp.getState().viewpoint;
    this.gotoView(v < 0 ? (step > 0 ? 0 : -1) : v + step);
  }

  private flightTime(vp: Viewpoint) {
    const d = this.director;
    let t: number;
    if (d.kind === 'space') {
      const o = { ...ORBIT_DEFAULT, ...(vp.orbit ?? {}) };
      const sep = Math.hypot(wrap180(o.lon - d.orbit.lon), o.lat - d.orbit.lat);
      t = 10 + sep / 9 + Math.abs(Math.log(o.dist / d.orbit.dist)) * 4;
    } else {
      const g = { ...GROUND_DEFAULT, ...(vp.ground ?? {}) };
      t = 9 + Math.hypot(g.x - d.ground.x, g.z - d.ground.z) / 4 + Math.abs(wrap180(g.yaw - d.ground.yaw)) / 20;
    }
    return Math.min(Math.max(t, 9), 30);
  }

  setMode(mode: 'wander' | 'still') {
    if (this.journey) {
      void this.stay(mode);
      return;
    }
    this.director.mode = mode;
    if (mode === 'still') this.director.setMove(0, 0, 0);
    useApp.setState({ mode });
    this.hint(mode);
  }

  /** Step out of a journey and remain where it has brought you. */
  private async stay(mode: 'wander' | 'still') {
    const token = ++this.token;
    await this.coverTo(1, 1);
    if (token !== this.token) return;
    this.handOff(false);
    this.director.mode = mode;
    useApp.setState({ mode });
    await this.coverTo(0, 2);
  }

  saveFavorite() {
    const d = this.director;
    if (this.journey || !d.locale) return;
    const app = useApp.getState();
    const s = useSettings.getState();
    const fav: Favorite = { id: `${Date.now().toString(36)}`, env: d.locale.id, name: app.viewName || 'A place of my own', snap: d.snapshot(), at: Date.now() };
    s.set({ favorites: [fav, ...s.favorites].slice(0, 12) });
    this.toast('Saved to your places');
  }

  // ------------------------------------------------------------------ journeys

  async startJourney(id: string, at = 0) {
    const def = JOURNEY[id];
    if (!def) return;
    const token = ++this.token;
    useApp.setState({ screen: 'experience', panel: null, title: null });
    this.setLine('');
    await this.coverTo(1, 1.6);
    if (token !== this.token) return;
    const j = compileJourney(def);
    this.journey = j;
    this.run++;
    this.jt = Math.min(Math.max(at, 0), j.duration - 1);
    this.rate = 0;
    this.rateV.v = 0;
    this.director.mode = 'journey';
    this.director.setMove(0, 0, 0);
    useApp.setState({ mode: 'journey', journeyId: id, playing: true, elapsed: this.jt, duration: j.duration, viewpoint: -1, viewName: '' });
    this.shotIndex = -1;
    this.enterShot(this.shotAt(this.jt));
    await this.until(() => !this.waiting);
    if (token !== this.token) return;
    await this.coverTo(0, at > 0 ? 2 : 0.01);
  }

  togglePlay() {
    if (!this.journey) return;
    useApp.setState({ playing: !useApp.getState().playing });
  }

  async seek(fraction: number) {
    const j = this.journey;
    if (!j) return;
    const token = ++this.token;
    await this.coverTo(1, 0.9);
    if (token !== this.token || this.journey !== j) return;
    this.jt = clamp01(fraction) * (j.duration - 2);
    this.run++;
    this.waiting = false;
    this.enterShot(this.shotAt(this.jt));
    useApp.setState({ elapsed: this.jt });
    await this.until(() => !this.waiting);
    if (token !== this.token) return;
    await this.coverTo(0, 1.8);
  }

  private shotAt(t: number) {
    const shots = this.journey!.shots;
    let i = 0;
    while (i < shots.length - 1 && t >= shots[i].end) i++;
    return i;
  }

  private enterShot(i: number) {
    const j = this.journey!;
    const shot = j.shots[i];
    const first = this.shotIndex < 0;
    this.shotIndex = i;
    const env = shot.def.env;
    const def = ENV[env];
    const anchor = shot.def.anchor ?? def.anchor;
    const through = shot.def.enter === 'fade' || first;
    this.setScene(shot.def.music ?? env);
    useApp.setState({ env });
    const announce = () => {
      if (shot.def.enter !== 'fade' || this.jt - shot.start > 10) return;
      if (i === 0) this.showTitle(j.def.name, j.def.tagline, 9);
      else this.showTitle(def.name, def.subtitle, 8);
    };
    const cur = this.engine.current;
    if (cur && cur.id === env && cur.loaded) {
      if (through) this.director.setLocale(cur, anchor);
      else this.director.anchorName = anchor;
      announce();
      return;
    }
    // the next world is prepared in the dark, so nothing ever stutters on screen
    this.waiting = true;
    announce();
    const run = this.run;
    const slow = window.setTimeout(() => {
      if (run === this.run && this.waiting) useApp.setState({ loading: true });
    }, 900);
    this.engine.ensure(env).then(
      (loc) => {
        clearTimeout(slow);
        if (run !== this.run || this.journey !== j || this.shotIndex !== i) return;
        this.engine.show(env);
        this.director.setLocale(loc, anchor);
        this.waiting = false;
        useApp.setState({ loading: false });
        announce();
      },
      (err) => {
        clearTimeout(slow);
        this.fail(err);
      },
    );
  }

  private evalPose(shot: CompiledShot, t: number, out: Pose): number {
    const loc = this.engine.current!;
    if (shot.kind === 'space') {
      evalShot(shot, t, this.so);
      const a = loc.anchors[shot.def.anchor ?? ENV[shot.def.env].anchor];
      orbitPose(this.so, a, this.engine.camera.aspect, out);
      return this.so.p;
    }
    evalShot(shot, t, this.sg);
    groundPose(this.sg, loc, floatHeight(loc, this.sg.x, this.sg.z), out);
    return this.sg.p;
  }

  /** Advance the journey and compute its camera. Returns how dark the frame should be. */
  private stepJourney(dt: number): number {
    const j = this.journey!;
    const playing = useApp.getState().playing;
    this.rate = smoothDamp(this.rate, playing && !this.waiting ? 1 : 0, this.rateV, 0.9, dt);
    if (!this.waiting) this.jt += dt * Math.max(this.rate, 0);
    if (this.jt >= j.duration) {
      this.handOff(true);
      return 0;
    }
    const i = this.shotAt(this.jt);
    if (i !== this.shotIndex) this.enterShot(i);
    if (this.waiting) return 1;

    const shot = j.shots[i];
    const lt = this.jt - shot.start;
    const D = shot.def.duration;
    const next = j.shots[i + 1];
    const loc = this.engine.current!;
    let veil = 0;
    let p: number;
    if (shot.def.enter === 'fade') veil = 1 - smooth(lt / (i === 0 ? 7 : 5.5));
    if (next?.def.enter === 'fade') veil = Math.max(veil, smooth((lt - (D - 4.6)) / 4.2));

    if (this.motion === 'still') {
      // stationary presentation: a sequence of held views that dissolve into one another
      const h = holdTime(shot, lt);
      this.evalPose(shot, h.at, this.ext);
      p = shot.tracks.p.eval(lt);
      veil = Math.max(veil, 1 - smooth(h.since / 2.2), 1 - smooth(h.until / 2.2));
      if (shot.def.enter === 'blend') veil = Math.max(veil, 1 - smooth(lt / 2.2));
      if (next?.def.enter === 'blend') veil = Math.max(veil, 1 - smooth((D - lt) / 2.2));
    } else {
      p = this.evalPose(shot, lt, this.poseB);
      const blend = shot.def.enter === 'blend' ? shot.def.blend ?? 30 : 0;
      if (i > 0 && lt < blend) {
        // glide out of the previous shot, which carries on along its own path while this one takes over
        const prev = j.shots[i - 1];
        const pa = this.evalPose(prev, prev.def.duration + lt, this.poseA);
        const u = smoother(lt / blend);
        mixPose(this.ext, this.poseA, this.poseB, u);
        p = pa + (p - pa) * u;
      } else copyPose(this.ext, this.poseB);
      this.keepClear(loc, this.ext.pos);
    }
    loc.param = p;
    this.director.external = this.ext;

    let text = '';
    for (const l of shot.def.lines ?? []) if (lt >= l.at && lt < l.at + 10) text = l.text;
    this.setLine(text);
    return veil;
  }

  /** Never let a blended path cut through a world. */
  private keepClear(loc: Locale, pos: THREE.Vector3) {
    for (const k in loc.anchors) {
      const a = loc.anchors[k];
      if (a.lookOnly) continue;
      const min = a.radius * 1.03;
      const d = pos.distanceTo(a.position);
      if (d < min && d > 1e-9) pos.sub(a.position).multiplyScalar(min / d).add(a.position);
    }
  }

  /** End the journey and leave the traveller exactly where it stopped, in stillness. */
  private handOff(arrived: boolean) {
    const j = this.journey;
    if (!j) return;
    const d = this.director;
    const shot = j.shots[Math.max(this.shotIndex, 0)];
    const loc = this.engine.current;
    this.journey = null;
    this.run++;
    d.external = null;
    d.mode = 'still';
    if (!this.waiting && loc && loc.id === shot.def.env) {
      const lt = Math.min(this.jt, j.duration) - shot.start;
      const t = this.motion === 'still' ? holdTime(shot, Math.min(lt, shot.def.duration - 1e-3)).at : lt;
      const anchor = shot.def.anchor ?? ENV[shot.def.env].anchor;
      if (shot.kind === 'space') {
        evalShot(shot, t, this.so);
        d.adopt({ kind: 'space', anchor, orbit: { ...this.so } });
      } else {
        evalShot(shot, t, this.sg);
        d.adopt({ kind: 'surface', anchor, ground: { ...this.sg } });
      }
    }
    this.waiting = false;
    useApp.setState({ mode: 'still', journeyId: null, playing: true, loading: false, viewpoint: -1, viewName: '' });
    if (arrived) this.say('Stay as long as you like.', 12);
    else this.setLine('');
  }

  // ------------------------------------------------------------------ per frame

  private frame(dt: number) {
    const e = this.engine;
    const d = this.director;
    const step = this.coverSpeed * dt;
    this.cover = this.cover < this.coverGoal ? Math.min(this.coverGoal, this.cover + step) : Math.max(this.coverGoal, this.cover - step);

    d.aspect = e.camera.aspect;
    let veil = 0;
    if (this.journey) veil = this.stepJourney(dt);
    d.update(dt);
    d.apply(e.camera);
    if (!this.journey && d.locale) d.locale.param = d.kind === 'space' ? d.orbit.p : d.ground.p;

    const asleep = useApp.getState().asleep || useApp.getState().sleepEndsAt !== null;
    if (!asleep && this.sleepVeil > 0) this.sleepVeil = Math.max(0, this.sleepVeil - dt / 3);
    e.veil = Math.max(smooth(this.cover), veil, this.sleepVeil);

    if (this.waiters.length) {
      const ready = this.waiters.filter((w) => w.test());
      if (ready.length) {
        this.waiters = this.waiters.filter((w) => !ready.includes(w));
        for (const w of ready) w.done();
      }
    }

    const app = useApp.getState();
    if (app.title && e.time > this.titleUntil && !this.waiting) useApp.setState({ title: null });
    if (!this.journey && this.lineText && e.time > this.lineUntil) this.setLine('');
    if (this.journey && e.time > this.pushAt) {
      this.pushAt = e.time + 0.25;
      useApp.setState({ elapsed: this.jt });
    }
  }

  private until(test: () => boolean) {
    return new Promise<void>((done) => {
      if (test()) done();
      else this.waiters.push({ test, done });
    });
  }

  private coverTo(goal: number, seconds: number) {
    this.coverGoal = goal;
    this.coverSpeed = 1 / Math.max(seconds, 0.01);
    return this.until(() => this.cover === goal || this.coverGoal !== goal);
  }

  // ------------------------------------------------------------------ words

  private showTitle(main: string, sub: string, seconds: number) {
    this.titleUntil = this.engine.time + seconds;
    const cur = useApp.getState().title;
    if (cur && cur.main === main && cur.sub === sub) return;
    useApp.setState({ title: { main, sub, id: ++this.ids } });
  }

  private setLine(text: string) {
    if (text === this.lineText) return;
    this.lineText = text;
    this.lineUntil = Infinity;
    useApp.setState({ line: text ? { text, id: ++this.ids } : null });
  }

  private say(text: string, seconds: number) {
    this.setLine(text);
    this.lineUntil = this.engine.time + seconds;
  }

  toast(text: string) {
    const id = ++this.ids;
    useApp.setState({ toast: { text, id } });
    window.setTimeout(() => {
      if (useApp.getState().toast?.id === id) useApp.setState({ toast: null });
    }, 7000);
  }

  private fail(err: unknown) {
    console.error(err);
    this.waiting = false;
    useApp.setState({ loading: false, error: 'This place could not be loaded. Please check your connection and try again.' });
    void this.coverTo(0, 1.5);
  }

  // ------------------------------------------------------------------ input

  drag(dx: number, dy: number, secondary: boolean) {
    const d = this.director;
    d.drag(dx, dy, secondary, this.engine.height);
    if (d.mode === 'wander' && !secondary) this.wandered();
  }

  zoom(delta: number) {
    this.director.zoom(delta);
    if (this.director.mode === 'wander') this.wandered();
  }

  move(f: number, s: number, u: number) {
    const d = this.director;
    if (d.mode !== 'wander' || d.kind !== 'surface') {
      d.setMove(0, 0, 0);
      return;
    }
    d.setMove(f, s, u);
    if (f || s || u) this.wandered();
  }

  private wandered() {
    if (useApp.getState().viewName) useApp.setState({ viewName: '' });
  }

  // ------------------------------------------------------------------ settings, sound, sleep

  private applySettings(s: Settings) {
    this.motion = s.motion;
    this.director.motion = MOTION[s.motion];
    this.director.speed = s.speed;
    if (this.engine.maxFps !== s.fps) {
      this.engine.maxFps = s.fps;
      this.engine.frameRateChanged();
    }
    this.audio.setVolume(s.volume);
    this.audio.setMuted(s.muted);
    // music picked by hand changes at once; music that follows the journey changes slowly
    const picked = s.music !== this.music;
    this.music = s.music;
    this.setScene(this.sceneEnv, picked ? 2.5 : undefined);
  }

  private setScene(env: EnvId, seconds?: number) {
    this.sceneEnv = env;
    const pick = useSettings.getState().music;
    const id = pick === 'auto' ? env : pick;
    this.audio.setScene(id, seconds);
    if (useApp.getState().scene !== id) useApp.setState({ scene: id });
  }

  setSleep(minutes: number | null) {
    useApp.setState({ sleepEndsAt: minutes ? Date.now() + minutes * 60000 : null });
    if (!minutes) this.audio.setDuck(1, 1.5);
  }

  /** Runs on a wall-clock timer so it still works while the tab is in the background. */
  private sleepTick() {
    const { sleepEndsAt, asleep } = useApp.getState();
    if (!sleepEndsAt || asleep) return;
    const FADE = 50;
    const left = (sleepEndsAt - Date.now()) / 1000;
    if (left > FADE) return;
    const k = clamp01(left / FADE);
    this.audio.setDuck(k * k, 0.7);
    this.sleepVeil = 1 - k;
    if (left <= 0) {
      useApp.setState({ asleep: true, sleepEndsAt: null, panel: null, playing: false });
      window.setTimeout(() => {
        if (!useApp.getState().asleep) return;
        this.audio.suspend();
        this.engine.stop();
      }, 1500);
    }
  }

  wake() {
    if (!useApp.getState().asleep) return;
    this.engine.start();
    this.audio.resume();
    this.audio.setDuck(1, 4);
    useApp.setState({ asleep: false, playing: true });
  }
}
