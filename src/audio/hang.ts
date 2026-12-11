// Written by scripts/build-handpan.mjs: where each recorded strike lies in public/audio/hang.mp3.
// A real Hang in D minor, recorded by the FreePats project and placed in the public domain (CC0).

export const HANG_FILE = 'audio/hang.mp3';
/** seconds of silence in the file before its first strike (a decoder may add a little of its own) */
export const HANG_LEAD = 0.3;
/** MIDI note -> its strikes, soft to strong, each [start, length] in seconds */
export const HANG: Record<number, [number, number][]> = {
  57: [[0.3,3.3], [3.9,2.704], [6.9037,3.3]],
  62: [[10.5037,2.557], [13.361,2.64], [16.3008,2.387]],
  64: [[18.988,3.3], [22.588,3.3], [26.188,3.3]],
  65: [[29.788,3.3], [33.388,3.3], [36.988,3.3]],
  67: [[40.588,2.925], [43.8131,2.321], [46.434,2.447]],
  69: [[49.1811,3.032], [52.5127,3.3], [56.1127,3.3]],
  70: [[59.7127,2.458], [62.4711,2.609], [65.3804,2.679]],
  72: [[68.3594,3.3], [71.9594,2.464], [74.7233,2.808]],
  74: [[77.8317,2.844], [80.9761,2.348], [83.6243,2.632]],
};
