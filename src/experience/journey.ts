import { Track } from '../engine/camera/spline';
import { GROUND_DEFAULT, ORBIT_DEFAULT, type GroundState, type OrbitState } from '../engine/camera/rigs';
import type { EnvId, Journey, Shot } from '../content/types';

export const SURFACES: ReadonlySet<EnvId> = new Set<EnvId>(['moon', 'mars', 'enceladus']);

export interface CompiledShot {
  def: Shot;
  index: number;
  start: number;
  end: number;
  kind: 'space' | 'surface';
  tracks: Record<string, Track>;
  /** key times inside the shot, for the stationary (reduced motion) presentation */
  keyTimes: number[];
}

export interface CompiledJourney {
  def: Journey;
  shots: CompiledShot[];
  duration: number;
}

/** Turn keyframes into one smooth track per camera parameter. */
export function compileJourney(def: Journey): CompiledJourney {
  let start = 0;
  const shots = def.shots.map((shot, index): CompiledShot => {
    const kind = SURFACES.has(shot.env) ? 'surface' : 'space';
    const defaults = (kind === 'space' ? ORBIT_DEFAULT : GROUND_DEFAULT) as unknown as Record<string, number>;
    const keys = shot.keys as unknown as (Record<string, number | undefined> & { t: number })[];
    const t0 = keys[0].t, t1 = keys[keys.length - 1].t;
    const last = index === def.shots.length - 1;
    const tracks: Record<string, Track> = {};
    for (const field of Object.keys(defaults)) {
      const ts: number[] = [], vs: number[] = [];
      for (const k of keys) {
        const v = k[field];
        if (v !== undefined) {
          ts.push(k.t);
          vs.push(v);
        }
      }
      if (ts.length === 0 || ts[0] > t0) {
        ts.unshift(t0);
        vs.unshift(defaults[field]);
      }
      if (ts[ts.length - 1] < t1) {
        ts.push(t1);
        vs.push(vs[vs.length - 1]);
      }
      // distance is splined in log space: a retreat feels even when it covers orders of magnitude
      tracks[field] = new Track(ts, field === 'dist' ? vs.map(Math.log) : vs, last);
    }
    const s: CompiledShot = {
      def: shot, index, start, end: start + shot.duration, kind, tracks,
      keyTimes: keys.map((k) => k.t).filter((t) => t <= shot.duration + 1e-6),
    };
    start += shot.duration;
    return s;
  });
  return { def, shots, duration: start };
}

export function evalShot(shot: CompiledShot, t: number, out: OrbitState | GroundState) {
  const o = out as unknown as Record<string, number>;
  for (const k in shot.tracks) o[k] = shot.tracks[k].eval(t);
  if (shot.kind === 'space') o.dist = Math.exp(o.dist);
  return out;
}

/**
 * Reduced-motion presentation: instead of flying, hold a series of stationary views.
 * The first hold shows the first key, the last hold shows the last, the ones between are spread along the path.
 */
export function holdTime(shot: CompiledShot, t: number): { at: number; since: number; until: number } {
  const ks = shot.keyTimes;
  const n = ks.length;
  if (n < 2) return { at: ks[0] ?? 0, since: t, until: shot.def.duration - t };
  let k = 0;
  while (k < n - 2 && t >= ks[k + 1]) k++;
  const f = n > 2 ? k / (n - 2) : 1;
  return { at: ks[k] + (ks[k + 1] - ks[k]) * f, since: k === 0 ? Infinity : t - ks[k], until: k === n - 2 ? Infinity : ks[k + 1] - t };
}
