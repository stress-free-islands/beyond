/** One breath, as shares of the whole cycle: the out-breath is the long one. */
export const BREATH_PHASES = [
  { label: 'Breathe in', part: 4.5 / 14, scale: 1 },
  { label: 'Hold', part: 1.5 / 14, scale: 1 },
  { label: 'Breathe out', part: 6.5 / 14, scale: 0.56 },
  { label: 'Rest', part: 1.5 / 14, scale: 0.56 },
];

/** Seconds of the in-breath and the out-breath for a cycle of the given length. */
export function breathTimes(cycle: number): { inS: number; outS: number } {
  return { inS: cycle * BREATH_PHASES[0].part, outS: cycle * BREATH_PHASES[2].part };
}
