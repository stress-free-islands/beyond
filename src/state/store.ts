import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { EnvId } from '../content/types';
import type { ScapeId } from '../audio/soundscapes';
import type { CameraMode, RigSnapshot } from '../engine/camera/Director';
import type { QualityPref } from '../engine/quality';

export type Motion = 'full' | 'gentle' | 'still';

export interface Favorite {
  id: string;
  env: EnvId;
  name: string;
  snap: RigSnapshot;
  at: number;
}

export interface Settings {
  volume: number;
  muted: boolean;
  /** 'auto' follows the place you are in */
  music: 'auto' | ScapeId;
  motion: Motion;
  /** camera pace in Free Wander and Stillness */
  speed: number;
  quality: QualityPref;
  /** frame-rate ceiling */
  fps: 60 | 30;
  reflections: boolean;
  breathing: boolean;
  /** seconds for one full breath of the guide (in, hold, out, rest) */
  breath: number;
  favorites: Favorite[];
  hintSeen: boolean;
  set: (patch: Partial<Omit<Settings, 'set'>>) => void;
}

const prefersReducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Everything worth remembering between visits. Stored in the browser only. */
export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      volume: 0.7,
      muted: false,
      music: 'auto',
      motion: prefersReducedMotion ? 'gentle' : 'full',
      speed: 1,
      quality: 'auto',
      fps: 60,
      reflections: true,
      breathing: false,
      breath: 14,
      favorites: [],
      hintSeen: false,
      set: (patch) => set(patch),
    }),
    { name: 'beyond.settings.v1', version: 1 },
  ),
);

export type Screen = 'intro' | 'home' | 'experience';
export type Panel = null | 'music' | 'settings' | 'sleep' | 'views';
export type MenuPage = null | 'journeys' | 'wander' | 'still';

export interface AppState {
  screen: Screen;
  /** the first world is on screen */
  ready: boolean;
  /** a world is being prepared behind the veil */
  loading: boolean;
  error: string | null;
  /** the open sheet (sound, comfort, sleep, viewpoints) */
  panel: Panel;
  /** which page of the home menu is showing */
  menu: MenuPage;
  mode: CameraMode | null;
  env: EnvId;
  journeyId: string | null;
  playing: boolean;
  elapsed: number;
  duration: number;
  title: { main: string; sub: string; id: number } | null;
  line: { text: string; id: number } | null;
  toast: { text: string; id: number } | null;
  viewpoint: number;
  viewName: string;
  sleepEndsAt: number | null;
  asleep: boolean;
  /** which soundscape is actually playing */
  scene: ScapeId;
}

/** Live session state, written by the experience controller and read by the interface. */
export const useApp = create<AppState>()(() => ({
  screen: 'intro',
  ready: false,
  loading: false,
  error: null,
  panel: null,
  menu: null,
  mode: null,
  env: 'earth',
  journeyId: null,
  playing: true,
  elapsed: 0,
  duration: 0,
  title: null,
  line: null,
  toast: null,
  viewpoint: 0,
  viewName: '',
  sleepEndsAt: null,
  asleep: false,
  scene: 'earth',
}));
