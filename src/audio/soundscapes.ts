import type { EnvId } from '../content/types';

/**
 * Eight generative soundscapes, one per place, and four pieces for handpan that belong to no
 * place. Nothing loops: each is a small set of rules (harmony, voices, pacing) that the engine
 * plays indefinitely. The places are synthesised entirely; the handpan pieces are played on the
 * recorded notes of a real instrument (see hang.ts), over synthesised pads.
 * Notes are MIDI numbers.
 */

export type HandpanId = 'orbit' | 'weightless' | 'deepfield' | 'stillpoint';
export type ScapeId = EnvId | HandpanId;

export type PadKind = 'strings' | 'warm' | 'deep' | 'air' | 'glass';
export type LeadKind = 'piano' | 'bell' | 'glow' | 'bowl';
export type TextureKind = 'air' | 'wind' | 'ocean' | 'rumble' | 'shimmer';

export interface PadLayer {
  kind: PadKind;
  /** peak level per note */
  gain: number;
  cutoff: number;
  attack: number;
  release: number;
  /** transpose this layer (semitones) */
  shift?: number;
  /** use only the lowest / highest n chord notes */
  low?: number;
  high?: number;
}

export interface Chord {
  pad: number[];
  /** notes the melody may use over this chord (for a handpan: the chord's own notes first) */
  pool: number[];
  bass?: number;
}

/**
 * How a handpan piece is played. Unlike the wandering melodies of the places it keeps a pulse:
 * bars of a few steps, some felt more strongly than others, in four-bar phrases that state a
 * figure, repeat it changed, answer it and come to rest.
 */
export interface HandpanDef {
  /** level of a full strike */
  gain: number;
  /** seconds per step, and steps in a bar */
  step: number;
  steps: number;
  /** how strongly each step of the bar is felt, 0..1: the skeleton of the rhythm */
  accents: number[];
  /** bars each chord lasts */
  bars: number;
  /** how much of the bar is played, at its sparsest and at its most flowing; the playing breathes between the two over minutes */
  density: [number, number];
  /** chance that a phrase is followed by a bar left almost empty */
  rest: number;
}

export interface ScapeDef {
  id: ScapeId;
  name: string;
  hint: string;
  /** reverb send, 0..1 */
  reverb: number;
  level: number;
  chordSeconds: [number, number];
  chords: Chord[];
  pads: PadLayer[];
  lead?: {
    kind: LeadKind;
    gain: number;
    /** notes per phrase */
    phrase: [number, number];
    /** seconds between notes in a phrase */
    gap: [number, number];
    /** seconds of rest between phrases */
    rest: [number, number];
    /** chance of a soft low note under the start of a phrase */
    bass?: number;
    /** transpose the melody (semitones) */
    shift?: number;
  };
  drone?: { notes: number[]; gain: number; partials?: number };
  texture?: { kind: TextureKind; gain: number };
  /** a handpan piece: played in time, on the recorded instrument, in place of a lead */
  pan?: HandpanDef;
  /** cents the synthesised voices are raised, to meet a recorded instrument's tuning */
  tune?: number;
}

export const SCAPES: Record<ScapeId, ScapeDef> = {
  earth: {
    id: 'earth', name: 'Earth Orbit', hint: 'warm piano, soft strings', reverb: 0.5, level: 1,
    chordSeconds: [22, 30],
    chords: [
      { pad: [38, 45, 54, 57, 64], pool: [62, 64, 66, 69, 71, 74, 76, 78], bass: 38 },
      { pad: [47, 54, 57, 62, 64], pool: [62, 64, 66, 69, 71, 74, 78], bass: 35 },
      { pad: [43, 50, 54, 59, 62], pool: [59, 62, 64, 66, 69, 71, 74, 78], bass: 43 },
      { pad: [45, 52, 57, 62, 64], pool: [57, 62, 64, 69, 71, 76], bass: 45 },
    ],
    pads: [
      { kind: 'strings', gain: 0.03, cutoff: 1100, attack: 7, release: 9 },
      { kind: 'warm', gain: 0.045, cutoff: 600, attack: 6, release: 9, low: 2 },
    ],
    lead: { kind: 'piano', gain: 0.2, phrase: [2, 5], gap: [1.5, 3.2], rest: [5, 11], bass: 0.6 },
  },
  moon: {
    id: 'moon', name: 'Lunar Silence', hint: 'sparse piano, spacious reverb', reverb: 0.85, level: 1,
    chordSeconds: [30, 42],
    chords: [
      { pad: [45, 52, 59, 64], pool: [57, 59, 60, 64, 67, 69, 72, 76], bass: 33 },
      { pad: [41, 48, 57, 64], pool: [57, 60, 64, 65, 69, 72, 76], bass: 41 },
      { pad: [48, 55, 59, 64], pool: [55, 59, 60, 64, 67, 71, 72], bass: 36 },
      { pad: [40, 52, 55, 62], pool: [55, 59, 62, 64, 67, 71, 74], bass: 40 },
    ],
    pads: [{ kind: 'air', gain: 0.5, cutoff: 0, attack: 9, release: 12 }, { kind: 'glass', gain: 0.012, cutoff: 900, attack: 10, release: 12, high: 2 }],
    lead: { kind: 'piano', gain: 0.17, phrase: [1, 3], gap: [2.6, 4.8], rest: [9, 18], bass: 0.35 },
  },
  mars: {
    id: 'mars', name: 'Martian Sunset', hint: 'organic drones, soft synths', reverb: 0.55, level: 1,
    chordSeconds: [28, 40],
    chords: [
      { pad: [50, 57, 62, 65], pool: [62, 64, 65, 69, 72, 74], bass: 38 },
      { pad: [48, 55, 60, 64], pool: [60, 62, 64, 67, 69, 72], bass: 36 },
      { pad: [50, 57, 60, 67], pool: [62, 65, 67, 69, 72, 74], bass: 38 },
      { pad: [45, 52, 60, 64], pool: [60, 62, 64, 67, 69, 72], bass: 33 },
    ],
    pads: [{ kind: 'warm', gain: 0.05, cutoff: 750, attack: 8, release: 11 }],
    lead: { kind: 'glow', gain: 0.05, phrase: [1, 3], gap: [3, 5.5], rest: [10, 20] },
    drone: { notes: [38, 45], gain: 0.07, partials: 3 },
    texture: { kind: 'wind', gain: 0.05 },
  },
  jupiter: {
    id: 'jupiter', name: "Jupiter's Embrace", hint: 'deep atmospheric pads', reverb: 0.6, level: 1,
    chordSeconds: [36, 50],
    chords: [
      { pad: [36, 43, 51, 55, 62], pool: [60, 62, 63, 67], bass: 24 },
      { pad: [32, 44, 51, 55, 60], pool: [60, 63, 67, 68], bass: 32 },
      { pad: [39, 46, 55, 58, 62], pool: [58, 62, 63, 67], bass: 27 },
      { pad: [34, 41, 53, 56, 60], pool: [60, 62, 65, 68], bass: 34 },
    ],
    pads: [
      { kind: 'deep', gain: 0.085, cutoff: 320, attack: 10, release: 14, low: 3 },
      { kind: 'warm', gain: 0.035, cutoff: 520, attack: 12, release: 14, high: 3 },
    ],
    drone: { notes: [24, 36], gain: 0.085, partials: 2 },
    texture: { kind: 'rumble', gain: 0.16 },
  },
  saturn: {
    id: 'saturn', name: "Saturn's Serenity", hint: 'ethereal strings, airy synths', reverb: 0.7, level: 2,
    chordSeconds: [26, 36],
    chords: [
      { pad: [52, 59, 64, 68, 71], pool: [76, 78, 80, 83, 87], bass: 40 },
      { pad: [54, 61, 66, 70, 73], pool: [75, 78, 80, 82, 85], bass: 42 },
      { pad: [49, 56, 63, 68, 71], pool: [75, 76, 80, 83, 87], bass: 37 },
      { pad: [47, 59, 63, 66, 70], pool: [75, 78, 82, 83, 87], bass: 35 },
    ],
    pads: [
      { kind: 'strings', gain: 0.03, cutoff: 1500, attack: 8, release: 10 },
      { kind: 'air', gain: 0.4, cutoff: 0, attack: 9, release: 11, shift: 12, high: 3 },
    ],
    lead: { kind: 'glow', gain: 0.035, phrase: [1, 2], gap: [4, 6], rest: [12, 22] },
    texture: { kind: 'air', gain: 0.025 },
  },
  enceladus: {
    id: 'enceladus', name: 'Frozen Sanctuary', hint: 'crystalline tones, soft bells', reverb: 0.8, level: 1,
    chordSeconds: [24, 34],
    chords: [
      { pad: [54, 61, 66, 70], pool: [78, 80, 82, 85, 87, 90, 92, 94] },
      { pad: [51, 58, 66, 70], pool: [78, 82, 85, 87, 90, 94] },
      { pad: [47, 59, 66, 70], pool: [78, 80, 82, 85, 87, 90, 92] },
      { pad: [49, 56, 68, 73], pool: [80, 82, 85, 87, 89, 92] },
    ],
    pads: [{ kind: 'glass', gain: 0.03, cutoff: 1400, attack: 7, release: 10 }],
    lead: { kind: 'bell', gain: 0.075, phrase: [2, 6], gap: [0.9, 2.6], rest: [4, 10] },
    texture: { kind: 'shimmer', gain: 0.02 },
  },
  neptune: {
    id: 'neptune', name: 'Blue Frontier', hint: 'oceanic ambient textures', reverb: 0.65, level: 1,
    chordSeconds: [32, 44],
    chords: [
      { pad: [43, 50, 58, 62, 65], pool: [62, 65, 67, 70, 74], bass: 31 },
      { pad: [39, 46, 55, 58, 65], pool: [62, 63, 67, 70, 74], bass: 39 },
      { pad: [46, 53, 58, 62, 69], pool: [62, 65, 69, 70, 74], bass: 34 },
      { pad: [41, 48, 57, 60, 67], pool: [60, 65, 67, 69, 72], bass: 29 },
    ],
    pads: [
      { kind: 'warm', gain: 0.05, cutoff: 650, attack: 10, release: 13 },
      { kind: 'glass', gain: 0.012, cutoff: 1000, attack: 11, release: 13, shift: 12, high: 2 },
    ],
    lead: { kind: 'glow', gain: 0.04, phrase: [1, 2], gap: [4, 7], rest: [14, 26] },
    texture: { kind: 'ocean', gain: 0.085 },
  },
  infinity: {
    id: 'infinity', name: 'Into Infinity', hint: 'minimalist evolving drones', reverb: 0.75, level: 1,
    chordSeconds: [44, 64],
    chords: [
      { pad: [48, 55, 62, 67], pool: [72, 74, 79] },
      { pad: [48, 55, 64, 69], pool: [72, 76, 79] },
      { pad: [41, 53, 60, 67], pool: [72, 77, 79] },
      { pad: [43, 55, 62, 71], pool: [74, 79, 83] },
    ],
    pads: [{ kind: 'air', gain: 0.5, cutoff: 0, attack: 14, release: 18 }, { kind: 'glass', gain: 0.014, cutoff: 800, attack: 14, release: 18, low: 2 }],
    drone: { notes: [36, 43, 48], gain: 0.075, partials: 5 },
    texture: { kind: 'air', gain: 0.02 },
  },

  // ---- handpan. The instrument has nine notes: A3 (its deep centre note), D4 E4 F4 G4 A4 Bb4 C5 D5.
  orbit: {
    id: 'orbit', name: 'Slow Orbit', hint: 'handpan in D minor, a slow turning pulse', reverb: 0.5, level: 1, tune: 5,
    chordSeconds: [12, 13],
    chords: [
      { pad: [38, 45, 53, 57, 64], pool: [62, 65, 69, 74, 64, 72], bass: 62 }, // D minor
      { pad: [34, 41, 53, 58, 62], pool: [65, 70, 74, 62, 69, 72], bass: 65 }, // B flat
      { pad: [41, 48, 53, 57, 60], pool: [65, 69, 72, 67, 74, 64], bass: 65 }, // F
      { pad: [36, 43, 52, 55, 60], pool: [64, 67, 72, 62, 69, 74], bass: 64 }, // C
    ],
    pads: [
      { kind: 'warm', gain: 0.022, cutoff: 620, attack: 5, release: 8, low: 3 },
      { kind: 'air', gain: 0.24, cutoff: 0, attack: 6, release: 9, shift: 12, high: 2 },
    ],
    pan: { gain: 0.47, step: 0.4, steps: 8, accents: [1, 0.2, 0.5, 0.85, 0.25, 0.5, 0.8, 0.35], bars: 4, density: [0.36, 0.72], rest: 0.3 },
    texture: { kind: 'air', gain: 0.014 },
  },
  weightless: {
    id: 'weightless', name: 'Weightless', hint: 'handpan in F, rocking gently in six', reverb: 0.55, level: 1, tune: 5,
    chordSeconds: [8, 9],
    chords: [
      { pad: [41, 48, 53, 57, 60], pool: [65, 69, 72, 67, 74, 62], bass: 65 }, // F
      { pad: [38, 45, 53, 57, 60], pool: [62, 65, 69, 72, 64, 74], bass: 62 }, // D minor 7
      { pad: [34, 46, 50, 57, 60], pool: [65, 70, 74, 69, 72, 62], bass: 62 }, // B flat major 7
      { pad: [33, 43, 52, 55, 60], pool: [64, 67, 72, 69, 62, 74], bass: 57 }, // C over A
    ],
    pads: [
      { kind: 'warm', gain: 0.022, cutoff: 700, attack: 4, release: 7, low: 3 },
      { kind: 'glass', gain: 0.012, cutoff: 1200, attack: 5, release: 8, shift: 12, high: 3 },
    ],
    pan: { gain: 0.44, step: 0.36, steps: 6, accents: [1, 0.3, 0.55, 0.8, 0.3, 0.5], bars: 4, density: [0.42, 0.8], rest: 0.25 },
    texture: { kind: 'shimmer', gain: 0.01 },
  },
  deepfield: {
    id: 'deepfield', name: 'Deep Field', hint: 'a few slow handpan notes over the dark', reverb: 0.8, level: 1, tune: 5,
    chordSeconds: [19, 20],
    chords: [
      { pad: [33, 45, 52, 57, 62], pool: [57, 64, 69, 62, 67, 72], bass: 57 }, // A, open
      { pad: [38, 45, 52, 57, 65], pool: [62, 65, 69, 64, 74, 72], bass: 57 }, // D minor over A
      { pad: [33, 45, 53, 60, 65], pool: [65, 69, 72, 67, 64, 74], bass: 57 }, // F over A
      { pad: [31, 43, 50, 58, 62], pool: [62, 67, 70, 74, 64, 69], bass: 62 }, // G minor
    ],
    pads: [
      { kind: 'air', gain: 0.2, cutoff: 0, attack: 9, release: 12 },
      { kind: 'deep', gain: 0.02, cutoff: 300, attack: 9, release: 12, low: 2 },
    ],
    pan: { gain: 0.5, step: 0.62, steps: 8, accents: [1, 0, 0.35, 0, 0.6, 0, 0.3, 0.1], bars: 4, density: [0.3, 0.72], rest: 0.5 },
    drone: { notes: [33, 45], gain: 0.032, partials: 3 },
    texture: { kind: 'air', gain: 0.01 },
  },
  // a sound bath: singing bowls an octave below the handpan, each left to ring out, and the
  // handpan itself only now and then (a bar here is nearly nine seconds, and most hold one note)
  stillpoint: {
    id: 'stillpoint', name: 'Still Point', hint: 'a sound bath: singing bowls, a rare handpan note', reverb: 0.85, level: 1, tune: 5,
    chordSeconds: [35, 36],
    chords: [
      { pad: [38, 50, 57, 64, 69], pool: [62, 69, 74, 64, 72, 65], bass: 62 }, // D, open, with its ninth
      { pad: [38, 50, 57, 65, 69], pool: [62, 65, 69, 74, 64, 72], bass: 57 }, // D minor
      { pad: [34, 50, 58, 65, 69], pool: [62, 65, 70, 69, 74, 72], bass: 62 }, // B flat over D
      { pad: [33, 45, 57, 64, 67], pool: [57, 64, 69, 67, 62, 72], bass: 57 }, // A, suspended
    ],
    pads: [
      { kind: 'glass', gain: 0.013, cutoff: 900, attack: 12, release: 16 },
      { kind: 'warm', gain: 0.012, cutoff: 420, attack: 12, release: 16, low: 2 },
    ],
    lead: { kind: 'bowl', gain: 0.06, phrase: [1, 2], gap: [6, 10], rest: [11, 20], shift: -12 },
    pan: { gain: 0.42, step: 1.1, steps: 8, accents: [1, 0, 0, 0.1, 0.55, 0, 0.15, 0.3], bars: 4, density: [0.2, 0.62], rest: 0.5 },
    drone: { notes: [38, 45], gain: 0.03, partials: 2 },
  },
};

export const SCAPE_LIST = Object.values(SCAPES);
