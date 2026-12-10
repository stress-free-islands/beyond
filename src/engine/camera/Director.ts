import * as THREE from 'three';
import type { BodyAnchor, Locale } from '../locales/Locale';
import {
  GROUND_DEFAULT, GROUND_FIELDS, ORBIT_DEFAULT, ORBIT_FIELDS,
  copyPose, groundPose, makePose, orbitPose, smoothDamp, smoother,
  type GroundState, type OrbitState, type Pose,
} from './rigs';

export type CameraMode = 'journey' | 'wander' | 'still';

export interface RigSnapshot {
  kind: 'space' | 'surface';
  anchor: string;
  orbit?: OrbitState;
  ground?: GroundState;
}

const D2R = Math.PI / 180;
const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Average the terrain under the camera so it floats over small craters instead of tracing them. */
export function floatHeight(locale: Locale, x: number, z: number): number {
  const r = 3.2;
  let s = locale.groundHeight(x, z) * 2, hi = s / 2;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const h = locale.groundHeight(x + Math.cos(a) * r, z + Math.sin(a) * r);
    s += h;
    if (h > hi) hi = h;
  }
  return Math.max(s / 8, hi - 0.9);
}

/**
 * Turns intent into camera motion. Every input only moves a target; the camera itself follows
 * through critically-damped springs, so nothing ever starts or stops abruptly.
 */
export class Director {
  readonly pose = makePose();
  mode: CameraMode = 'still';
  locale: Locale | null = null;
  anchorName = '';
  kind: 'space' | 'surface' = 'space';
  /** 0 = stationary, 1 = full gentle motion */
  motion = 1;
  speed = 1;
  aspect = 1.6;
  /** pose supplied by the journey player; used instead of the rigs while a journey runs */
  external: Pose | null = null;

  readonly orbit: OrbitState = { ...ORBIT_DEFAULT };
  readonly orbitT: OrbitState = { ...ORBIT_DEFAULT };
  readonly ground: GroundState = { ...GROUND_DEFAULT };
  readonly groundT: GroundState = { ...GROUND_DEFAULT };
  private vel: Record<string, { v: number }> = {};
  private look = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0 };
  private move = { f: 0, s: 0, u: 0, vf: 0, vs: 0, vu: 0 };
  private tween: { fromO: OrbitState; toO: OrbitState; fromG: GroundState; toG: GroundState; t: number; dur: number; bump: number } | null = null;
  private time = 0;
  private lastInput = -1e9;
  private idle = 0;
  /** when true the orbit rig frames the body automatically (tilting toward the horizon as you descend) */
  private autoFrame = false;
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');

  private v(k: string) {
    return (this.vel[k] ??= { v: 0 });
  }

  get anchor(): BodyAnchor | null {
    return this.locale?.anchors[this.anchorName] ?? null;
  }

  setLocale(locale: Locale, anchor?: string) {
    this.locale = locale;
    this.kind = locale.kind;
    this.anchorName = anchor ?? Object.keys(locale.anchors)[0] ?? '';
    this.tween = null;
    this.vel = {};
    this.look.yaw = this.look.pitch = this.look.yawT = this.look.pitchT = 0;
    this.move.vf = this.move.vs = this.move.vu = 0;
  }

  /** Jump straight to a state (used under a fade). */
  setOrbit(s: Partial<OrbitState>, anchor?: string) {
    if (anchor) this.anchorName = anchor;
    Object.assign(this.orbit, ORBIT_DEFAULT, s);
    Object.assign(this.orbitT, this.orbit);
    this.afterSet();
  }

  setGround(s: Partial<GroundState>) {
    Object.assign(this.ground, GROUND_DEFAULT, s);
    Object.assign(this.groundT, this.ground);
    this.afterSet();
  }

  private afterSet() {
    this.tween = null;
    this.vel = {};
    this.autoFrame = false;
    this.look.yaw = this.look.pitch = this.look.yawT = this.look.pitchT = 0;
    this.idle = 1;
    this.lastInput = -1e9;
  }

  /** Glide to a new view around the same body or across the same ground. */
  flyTo(target: { orbit?: Partial<OrbitState>; ground?: Partial<GroundState> }, seconds: number) {
    const toO = { ...ORBIT_DEFAULT, ...(target.orbit ?? {}) }, toG = { ...GROUND_DEFAULT, ...(target.ground ?? {}) };
    toO.lon = this.orbit.lon + wrap180(toO.lon - this.orbit.lon);
    toG.yaw = this.ground.yaw + wrap180(toG.yaw - this.ground.yaw);
    // pull back a little on long arcs, like a breath between two views
    const sep = Math.hypot(wrap180(toO.lon - this.orbit.lon), toO.lat - this.orbit.lat);
    const bump = Math.min(0.75, (sep / 120) * 0.55) * Math.exp(-Math.min(this.orbit.dist, toO.dist) / 5);
    this.tween = { fromO: { ...this.orbit }, toO, fromG: { ...this.ground }, toG, t: 0, dur: Math.max(seconds, 0.01), bump };
    this.autoFrame = false;
    this.look.yawT = this.look.pitchT = 0;
  }

  get flying() {
    return this.tween !== null;
  }

  // ------------------------------------------------------------------ input

  private touch() {
    this.lastInput = this.time;
    if (this.tween) {
      // the traveller takes the wheel: stop the flight where it is
      Object.assign(this.orbitT, this.orbit);
      Object.assign(this.groundT, this.ground);
      this.tween = null;
    }
  }

  /** Pointer drag in CSS pixels. `secondary` = right button / two fingers / shift. */
  drag(dx: number, dy: number, secondary: boolean, viewportH: number) {
    const k = 900 / Math.max(viewportH, 320);
    dx *= k; dy *= k;
    const lookOnly = this.mode !== 'wander' || secondary || (this.kind === 'space' && this.anchor?.lookOnly);
    if (this.mode === 'wander' && this.kind === 'surface' && !secondary) {
      this.touch();
      this.groundT.yaw -= dx * 0.1;
      this.groundT.pitch = THREE.MathUtils.clamp(this.groundT.pitch + dy * 0.1, -35, 62);
      return;
    }
    if (lookOnly) {
      this.lastInput = this.time;
      const f = (this.pose.fov / 55) * 0.085;
      const lim = this.mode === 'wander' ? 110 : 55;
      this.look.yawT = THREE.MathUtils.clamp(this.look.yawT + dx * f, -lim, lim);
      this.look.pitchT = THREE.MathUtils.clamp(this.look.pitchT + dy * f, -45, 45);
      return;
    }
    this.touch();
    this.beginAutoFrame();
    const a = this.anchor;
    const alt = Math.max(this.orbitT.dist - 1, 0.02);
    const deg = 0.2 * Math.min(1, alt * 1.1 + 0.03) * (this.pose.fov / 45);
    this.orbitT.lon += dx * deg;
    this.orbitT.lat = THREE.MathUtils.clamp(this.orbitT.lat + dy * deg, -80, 80);
    if (a) this.orbitT.dist = THREE.MathUtils.clamp(this.orbitT.dist, a.minDist, a.maxDist);
  }

  /** Wheel / pinch. Positive = pull away. */
  zoom(delta: number) {
    if (this.mode !== 'wander') return;
    this.touch();
    if (this.kind === 'surface') {
      const yaw = this.groundT.yaw * D2R;
      const step = -delta * 0.012;
      this.groundT.x += Math.cos(yaw) * step;
      this.groundT.z += Math.sin(yaw) * step;
      this.clampGround();
      return;
    }
    const a = this.anchor;
    if (!a) return;
    if (a.lookOnly) {
      this.orbitT.fov = THREE.MathUtils.clamp(this.orbitT.fov * Math.exp(delta * 0.0006), 30, 75);
      return;
    }
    this.beginAutoFrame();
    const alt = Math.max(this.orbitT.dist - 1, 1e-3) * Math.exp(delta * 0.0011);
    this.orbitT.dist = THREE.MathUtils.clamp(1 + alt, a.minDist, a.maxDist);
  }

  /** Held movement keys on a surface: forward, strafe, up in -1..1. */
  setMove(f: number, s: number, u: number) {
    this.move.f = f; this.move.s = s; this.move.u = u;
    if (f || s || u) this.touch();
  }

  resetLook() {
    this.look.yawT = this.look.pitchT = 0;
  }

  private beginAutoFrame() {
    if (this.autoFrame) return;
    this.autoFrame = true;
    Object.assign(this.orbitT, { heading: 0, pan: 0, fx: 0, fy: 0, roll: 0 });
  }

  private clampGround() {
    const roam = this.locale?.roam ?? 80;
    const r = Math.hypot(this.groundT.x, this.groundT.z);
    if (r > roam) {
      this.groundT.x *= roam / r;
      this.groundT.z *= roam / r;
    }
    this.groundT.h = THREE.MathUtils.clamp(this.groundT.h, 1.5, 45);
  }

  // ------------------------------------------------------------------ per frame

  update(dt: number) {
    this.time += dt;
    const loc = this.locale;
    if (!loc) return;
    const sinceInput = this.time - this.lastInput;

    if (this.mode === 'journey' && this.external) {
      copyPose(this.pose, this.external);
    } else {
      if (this.tween) this.stepTween(dt);
      else this.stepFree(dt, sinceInput);
      if (this.kind === 'space') {
        const a = this.anchor;
        if (a) orbitPose(this.orbit, a, this.aspect, this.pose);
      } else {
        groundPose(this.ground, loc, floatHeight(loc, this.ground.x, this.ground.z), this.pose);
      }
    }

    // glance offsets: a look around that eases back to the composed shot
    const lk = this.look;
    const persistent = this.mode === 'wander';
    if (!persistent && sinceInput > 2.5) {
      const back = 1 - Math.exp(-dt * 0.45);
      lk.yawT -= lk.yawT * back;
      lk.pitchT -= lk.pitchT * back;
    }
    lk.yaw = smoothDamp(lk.yaw, lk.yawT, this.v('lookYaw'), 0.55, dt);
    lk.pitch = smoothDamp(lk.pitch, lk.pitchT, this.v('lookPitch'), 0.55, dt);

    // a trace of organic float so the frame is never dead still
    const t = this.time, A = (this.mode === 'still' ? 0.3 : 0.22) * this.motion;
    const swayYaw = A * (Math.sin(t * 0.11) + 0.5 * Math.sin(t * 0.173 + 1.3));
    const swayPitch = A * 0.8 * (Math.sin(t * 0.093 + 2.1) + 0.5 * Math.sin(t * 0.151 + 0.4));
    const swayRoll = A * 0.7 * Math.sin(t * 0.071 + 4);
    this.e.set((lk.pitch + swayPitch) * D2R, (lk.yaw + swayYaw) * D2R, swayRoll * D2R);
    this.pose.quat.multiply(this.q.setFromEuler(this.e));
  }

  private stepTween(dt: number) {
    const tw = this.tween!;
    tw.t += dt / tw.dur;
    const u = smoother(tw.t);
    if (this.kind === 'space') {
      for (const k of ORBIT_FIELDS) this.orbit[k] = lerp(tw.fromO[k], tw.toO[k], u);
      this.orbit.dist = Math.exp(lerp(Math.log(tw.fromO.dist), Math.log(tw.toO.dist), u) + tw.bump * Math.sin(Math.PI * u));
      Object.assign(this.orbitT, this.orbit);
    } else {
      for (const k of GROUND_FIELDS) this.ground[k] = lerp(tw.fromG[k], tw.toG[k], u);
      Object.assign(this.groundT, this.ground);
    }
    if (tw.t >= 1) {
      this.tween = null;
      this.vel = {};
      this.idle = 0;
      this.lastInput = this.time - 2;
    }
  }

  private stepFree(dt: number, sinceInput: number) {
    // drift fades in once the traveller lets go
    const wantIdle = sinceInput > (this.mode === 'wander' ? 4 : 0.5) ? 1 : 0;
    this.idle += (wantIdle - this.idle) * (1 - Math.exp(-dt * 0.5));
    const drift = this.idle * this.motion * this.speed;

    if (this.kind === 'space') {
      const o = this.orbit, T = this.orbitT, a = this.anchor;
      const alt = Math.max(T.dist - 1, 0.03);
      // slower over the ground when close, like a real low orbit seen from the window
      const rate = (this.mode === 'still' ? 0.07 : 0.3) * Math.min(1, 0.22 + alt * 0.5);
      if (!a?.lookOnly) T.lon += rate * drift * dt;
      else T.lon += 0.05 * drift * dt;
      if (this.autoFrame && this.mode === 'wander' && a && !a.lookOnly) {
        const close = 1 - THREE.MathUtils.smoothstep(T.dist, 1.12, 2.5);
        T.tilt = 0.9 * close;
        T.fov = 44 + 12 * close;
      }
      const st = this.mode === 'wander' ? 0.85 : 1.6;
      for (const k of ORBIT_FIELDS) {
        if (k === 'dist') o.dist = Math.exp(smoothDamp(Math.log(o.dist), Math.log(T.dist), this.v('o.dist'), st, dt));
        else o[k] = smoothDamp(o[k], T[k], this.v('o.' + k), k === 'lon' || k === 'lat' ? st * 0.8 : st * 1.3, dt);
      }
    } else {
      const g = this.ground, T = this.groundT, mv = this.move;
      const maxV = 3.2 * this.speed;
      mv.vf = smoothDamp(mv.vf, mv.f * maxV, this.v('mv.f'), 1.1, dt);
      mv.vs = smoothDamp(mv.vs, mv.s * maxV, this.v('mv.s'), 1.1, dt);
      mv.vu = smoothDamp(mv.vu, mv.u * maxV * 0.6, this.v('mv.u'), 1.1, dt);
      const yaw = g.yaw * D2R;
      T.x += (Math.cos(yaw) * mv.vf - Math.sin(yaw) * mv.vs) * dt;
      T.z += (Math.sin(yaw) * mv.vf + Math.cos(yaw) * mv.vs) * dt;
      T.h += mv.vu * dt;
      this.clampGround();
      // a slow pan while idle, as if turning your head to take it in
      T.yaw += (this.mode === 'still' ? 0.12 : 0.35) * Math.sin(this.time * 0.021) * drift * dt;
      for (const k of GROUND_FIELDS) g[k] = smoothDamp(g[k], T[k], this.v('g.' + k), k === 'yaw' || k === 'pitch' ? 0.7 : 1.5, dt);
    }
  }

  apply(camera: THREE.PerspectiveCamera) {
    camera.position.copy(this.pose.pos);
    camera.quaternion.copy(this.pose.quat);
    camera.fov = this.pose.fov;
  }

  /** Adopt a rig state as the live one (e.g. when a journey hands over to stillness). */
  adopt(s: RigSnapshot) {
    this.anchorName = s.anchor;
    if (s.orbit) { Object.assign(this.orbit, s.orbit); Object.assign(this.orbitT, s.orbit); }
    if (s.ground) { Object.assign(this.ground, s.ground); Object.assign(this.groundT, s.ground); }
    this.tween = null;
    this.vel = {};
    this.autoFrame = false;
    this.idle = 0;
    this.lastInput = this.time;
  }

  snapshot(): RigSnapshot {
    return this.kind === 'space'
      ? { kind: 'space', anchor: this.anchorName, orbit: { ...this.orbit } }
      : { kind: 'surface', anchor: this.anchorName, ground: { ...this.ground } };
  }
}
