import type { GroundState, OrbitState } from '../engine/camera/rigs';
import type { LocaleId } from '../engine/locales/Locale';

export type EnvId = LocaleId;

/** A curated place to look from. Space worlds use `orbit`, surfaces use `ground`. */
export interface Viewpoint {
  name: string;
  anchor?: string;
  orbit?: Partial<OrbitState>;
  ground?: Partial<GroundState>;
}

export interface EnvDef {
  id: EnvId;
  name: string;
  /** one line under the title card */
  subtitle: string;
  /** shown in menus */
  blurb: string;
  music: string;
  /** CSS background for the small world glyph in menus */
  glyph: string;
  anchor: string;
  viewpoints: Viewpoint[];
}

export type OrbitKey = Partial<OrbitState> & { t: number };
export type GroundKey = Partial<GroundState> & { t: number };

export interface Shot {
  env: EnvId;
  anchor?: string;
  /** seconds */
  duration: number;
  /** how this shot begins: through black with a title, or by gliding out of the previous shot */
  enter: 'fade' | 'blend';
  /** cross-blend length in seconds (enter: 'blend') */
  blend?: number;
  /** soundscape for this shot; defaults to the environment's own */
  music?: EnvId;
  keys: (OrbitKey | GroundKey)[];
  /** gentle reflections, timed from the start of the shot */
  lines?: { at: number; text: string }[];
}

export interface Journey {
  id: string;
  name: string;
  tagline: string;
  description: string;
  shots: Shot[];
}

export const journeyDuration = (j: Journey) => j.shots.reduce((s, x) => s + x.duration, 0);
