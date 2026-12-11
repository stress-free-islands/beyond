// Cuts the demo film together: the frames from scripts/demo.mjs, a narration (one wav per
// sentence) and the music from scripts/demo-music.mjs.
//   node scripts/demo-build.mjs <capture-dir> <voice-dir> <music-file> <out.mp4> [--plan] [--size=1920x1080] [--crf=17] [--video=built.mp4]
// --size is the picture's size: 1920x1080 for the wide film, 1170x2532 for the one recorded for a phone.
// --plan only prints the timeline (scene starts, when each sentence is spoken, and the music plan
// to hand to demo-music.mjs) without building anything.
// --video reuses the picture of a film already built (for trying another voice).
// Also writes <out>.srt (captions) next to the video. Needs ffmpeg and ffprobe on the PATH.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const [capture, voiceDir, musicFile, outFile] = args.filter((a) => !a.startsWith('--'));
const flag = (k) => args.includes(`--${k}`);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=').slice(1).join('=');
if (!capture) { console.error('usage: node scripts/demo-build.mjs <capture-dir> <voice-dir> <music-file> <out.mp4> [--plan] [--crf=17]'); process.exit(1); }

const FPS = 30, RATE = 48000;
const SIZE = opt('size', '1920x1080').replace('x', ':');
const CROSS = 0.8; // seconds two scenes overlap,
const SLOW = { end: 2.6 }; // and the cuts that take their time: sky to sky, into the last scene
const cross = (name) => SLOW[name] ?? CROSS;
const ORDER = ['open', 'moon', 'mars', 'jupiter', 'saturn', 'enceladus', 'end'];
const scenes = JSON.parse(readFileSync(join(capture, 'scenes.json'), 'utf8'));

// ---------------------------------------------------------------------------------- timeline
const at = {}; // when each scene starts in the film
let total = 0;
for (const [i, name] of ORDER.entries()) {
  if (!scenes[name]) throw new Error('no scene ' + name + ' in ' + capture);
  at[name] = i ? total - cross(name) : 0;
  total = at[name] + scenes[name].seconds;
}
const cue = (scene, label) => {
  const v = scenes[scene].cues[label];
  if (v === undefined) throw new Error(`no cue ${scene}.${label}`);
  return at[scene] + v;
};

// what is said, and the moment in the picture each sentence belongs to (null: straight after the one before)
const SCRIPT = [
  ['l1a', 'There is a kind of quiet you can only find a long way from home.', () => 1.0],
  ['l2a', 'This is Beyond.', () => cue('open', 'begin') + 2.6],
  ['l2b', 'A journey across the solar system, drawn live, in your browser.', null, 0.55],
  ['l3a', 'It plays like a film.', () => cue('open', 'journey') + 6.3],
  ['l3b', 'Earthrise, over the still grey hills of the Moon.', () => at.moon + 0.9],
  ['l4a', 'A blue sunset, on Mars.', () => at.mars + 1.1],
  ['l5a', 'The slow storms of Jupiter.', () => at.jupiter + 1.1],
  ['l6a', 'And Saturn, with sunlight pouring through its rings.', () => at.saturn + 0.4],
  ['l7a', 'But this is not a film.', null, 0.5],
  ['l7b', 'At any moment, you can reach in.', () => cue('saturn', 'look') + 0.5],
  ['l7c', 'Look around.', null, 0.45],
  ['l7d', 'Stay, as long as you like.', () => cue('saturn', 'stay') - 0.7],
  ['l8a', 'Wander wherever you wish.', () => cue('saturn', 'wander') + 1.2],
  ['l8b', 'Or simply be still, and breathe.', () => cue('enceladus', 'breathe') + 0.3],
  // said as the eyes lift from the ice to the sky
  ['l9a', 'There is no hurry.', () => cue('enceladus', 'rise') + 1.8],
  // one unbroken sentence (spoken alone, its first four words come out clipped); the name on the end card arrives in the middle of it
  ['l9b', 'Take the long way out, find peace in the vastness, and let your worries drift away.', () => at.end + 2.0],
];
const GAP = 0.35; // the least silence between two sentences

const ff = (a, o = {}) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...a], { maxBuffer: 1 << 30, ...o });
/** decode anything to 48 kHz float samples */
const pcm = (file, channels, filters) => {
  const b = ff(['-i', file, ...(filters ? ['-af', filters] : []), '-ac', String(channels), '-ar', String(RATE), '-f', 'f32le', '-']);
  return new Float32Array(b.buffer, b.byteOffset, b.length >> 2).slice();
};
const wavFile = (path, data, channels) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length * 4, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * channels * 4, 28);
  h.writeUInt16LE(channels * 4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(data.length * 4, 40);
  writeFileSync(path, Buffer.concat([h, Buffer.from(data.buffer, data.byteOffset, data.length * 4)]));
};
/** integrated loudness (LUFS) and true peak (dBFS) of a file */
const loudness = (file) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const tail = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(tail)?.[1]), peak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(tail)?.[1]) };
};
const db = (v) => Math.pow(10, v / 20);

// ---------------------------------------------------------------------------------- narration
// each sentence: rumble out, a little warmth and presence, gentle levelling; silence trimmed from the front
const VOICE = 'silenceremove=start_periods=1:start_threshold=-48dB,highpass=f=65,equalizer=f=170:t=q:w=0.9:g=1.5,equalizer=f=3800:t=q:w=1.2:g=1.2,acompressor=threshold=-24dB:ratio=2.2:attack=12:release=220:makeup=1.5';
const said = [];
let free = 0;
for (const [key, text, when, pause = GAP] of SCRIPT) {
  const file = join(voiceDir, key + '.wav');
  const samples = flag('plan') && !existsSync(file) ? new Float32Array(RATE * 3) : pcm(file, 1, VOICE);
  let n = samples.length;
  while (n > 0 && Math.abs(samples[n - 1]) < 0.003) n--; // and from the back,
  n = Math.min(samples.length, n + Math.round(0.08 * RATE)); // leaving the last breath of the word
  const seconds = n / RATE;
  const wanted = when ? when() : free + pause;
  const start = Math.max(wanted, free + GAP * (free > 0));
  said.push({ key, text, start, end: start + seconds, late: start - wanted, samples: samples.subarray(0, n) });
  free = start + seconds;
}

console.log(`film ${total.toFixed(2)} s`);
for (const n of ORDER) console.log(`  ${at[n].toFixed(2).padStart(6)}  ${n.padEnd(10)} ${scenes[n].seconds.toFixed(2)} s  ${JSON.stringify(scenes[n].cues)}`);
for (const s of said) console.log(`  ${s.start.toFixed(2).padStart(6)} - ${s.end.toFixed(2).padStart(6)}  ${s.key}  ${s.text}${s.late > 0.05 ? `   (pushed back ${s.late.toFixed(2)} s)` : ''}`);
if (free > total - 1.2) console.log('  !! the last sentence ends too close to the end of the film');
const music = [['earth', 0], ['moon', at.moon - 1.5], ['saturn', at.jupiter - 1.5], ['infinity', at.end - 3.5, 11]];
console.log(`music: --seconds=${Math.ceil(total + 2)} --plan=${music.map(([id, t, fade]) => `${id}@${t.toFixed(1)}${fade ? '/' + fade : ''}`).join(',')}`);
if (flag('plan')) process.exit(0);

const work = outFile.replace(/\.mp4$/, '');
const N = Math.ceil(total * RATE);
const voice = new Float32Array(N);
for (const s of said) voice.set(s.samples.subarray(0, Math.max(0, N - Math.round(s.start * RATE))), Math.round(s.start * RATE));
wavFile(work + '.voice.wav', voice, 1);
const v = loudness(work + '.voice.wav');
const voiceGain = db(-17.5 - v.lufs);

// ---------------------------------------------------------------------------------- music under it
// the music steps back a little just before each sentence and returns after it
const bed = pcm(musicFile, 2);
// Each soundscape has its own loudness and its own slow swell. Even those out gently (over five
// seconds, three quarters of the way) so that no change of scene arrives as a step in level.
{
  const B = RATE / 4, blocks = Math.ceil(bed.length / 2 / B), power = new Float64Array(blocks);
  for (let k = 0; k < blocks; k++) { let sum = 0, n = 0; for (let i = k * B * 2; i < (k + 1) * B * 2 && i < bed.length; i++) { sum += bed[i] * bed[i]; n++; } power[k] = sum / Math.max(1, n); }
  const level = new Float64Array(blocks);
  for (let k = 0; k < blocks; k++) { let sum = 0, n = 0; for (let j = Math.max(0, k - 10); j <= Math.min(blocks - 1, k + 10); j++) { sum += power[j]; n++; } level[k] = 10 * Math.log10(sum / n + 1e-12); }
  const mid = [...level.subarray(8)].sort((a, b) => a - b)[(blocks - 8) >> 1];
  const gain = Array.from(level, (l, k) => (k < 8 ? 0 : Math.max(-8, Math.min(5, 0.75 * (mid - l))))); // the opening fade is left alone
  for (let i = 0; i < bed.length / 2; i++) {
    const x = Math.max(0, i / B - 0.5), k = Math.min(blocks - 1, Math.floor(x)), k1 = Math.min(blocks - 1, k + 1), f = x - k;
    const g = db(gain[k] * (1 - f) + gain[k1] * f);
    bed[i * 2] *= g; bed[i * 2 + 1] *= g;
  }
}
wavFile(work + '.music.wav', bed.subarray(0, Math.min(bed.length, N * 2)), 2);
const m = loudness(work + '.music.wav');
const OPEN = db(-21.5 - m.lufs); // music alone
const env = new Float32Array(N).fill(1);
for (const s of said) {
  // under speech the music steps back 7 dB, or further where it is loud, so the voice always sits 14 dB clear of it
  let sum = 0, count = 0;
  for (let i = Math.round(s.start * RATE) * 2; i < Math.round(s.end * RATE) * 2 && i < bed.length; i++) { sum += bed[i] * bed[i]; count++; }
  const level = 10 * Math.log10(sum / Math.max(1, count) + 1e-12) + 20 * Math.log10(OPEN);
  const UNDER = db(Math.min(-7, -31.5 - level));
  const a = Math.round((s.start - 0.7) * RATE), b = Math.round(s.start * RATE), c = Math.round(s.end * RATE), d = Math.round((s.end + 1.3) * RATE);
  for (let i = Math.max(0, a); i < Math.min(N, d); i++) {
    const k = i < b ? (i - a) / (b - a) : i < c ? 1 : 1 - (i - c) / (d - c);
    const e = k * k * (3 - 2 * k);
    env[i] = Math.min(env[i], 1 + (UNDER - 1) * e);
  }
}
const mix = new Float32Array(N * 2);
const fadeIn = 1.2 * RATE, fadeOut = 3.2 * RATE;
for (let i = 0; i < N; i++) {
  const edge = Math.min(1, i / fadeIn) * Math.min(1, (N - i) / fadeOut);
  const g = OPEN * env[i] * edge * edge;
  const say = voice[i] * voiceGain * Math.min(1, (N - i) / (0.3 * RATE));
  mix[i * 2] = (bed[i * 2] ?? 0) * g + say;
  mix[i * 2 + 1] = (bed[i * 2 + 1] ?? 0) * g + say;
}
wavFile(work + '.mix.wav', mix, 2);
const x = loudness(work + '.mix.wav');
const lift = -16 - x.lufs;
console.log(`voice ${v.lufs} LUFS -> -17.5; music ${m.lufs} LUFS -> -21.5 alone, 7 dB or more lower under speech; mix ${x.lufs} LUFS, peak ${x.peak} dBFS -> ${lift.toFixed(1)} dB`);

// ---------------------------------------------------------------------------------- captions
const stamp = (t) => { const ms = Math.round(t * 1000); const p = (n, w = 2) => String(n).padStart(w, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
writeFileSync(work + '.srt', said.map((s, i) => `${i + 1}\n${stamp(s.start)} --> ${stamp(Math.min(s.end + 0.4, said[i + 1]?.start ?? total))}\n${s.text}\n`).join('\n'));

// ---------------------------------------------------------------------------------- picture
// the stills scaled to the film's size (2560x1440 to 1080p, which also smooths every edge), one scene dissolving into the next
const inputs = [], graph = [];

for (const [i, name] of ORDER.entries()) {
  inputs.push('-framerate', String(FPS), '-start_number', '0', '-i', join(capture, name, 'f%05d.jpg'));
  graph.push(`[${i}:v]scale=${SIZE}:flags=lanczos:in_color_matrix=bt601:out_color_matrix=bt709:in_range=full:out_range=tv,format=yuv420p,setsar=1,fps=${FPS}[s${i}]`);
}
let last = 's0';
for (let i = 1; i < ORDER.length; i++) {
  graph.push(`[${last}][s${i}]xfade=transition=fade:duration=${cross(ORDER[i])}:offset=${at[ORDER[i]].toFixed(4)}[x${i}]`);
  last = 'x' + i;
}
graph.push(`[${last}]fade=t=in:st=0:d=0.7,fade=t=out:st=${(total - 1.8).toFixed(3)}:d=1.8[v]`);
const sound = `volume=${lift.toFixed(2)}dB,alimiter=limit=0.84:attack=5:release=80:level=disabled`;
const AUDIO = ['-c:a', 'aac', '-b:a', '256k', '-ar', String(RATE), '-t', total.toFixed(3), '-movflags', '+faststart', outFile];
const picture = opt('video', '');
if (picture) {
  // same picture as a film already built, with this narration: only the sound is made again
  ff(['-y', '-i', picture, '-i', work + '.mix.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', sound, ...AUDIO], { stdio: ['ignore', 'inherit', 'inherit'] });
} else {
  ff([
    '-y', ...inputs, '-i', work + '.mix.wav',
    '-filter_complex', [...graph, `[${ORDER.length}:a]${sound}[a]`].join(';'), '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', opt('crf', '17'), '-pix_fmt', 'yuv420p', '-x264-params', 'aq-mode=3:deblock=-1,-1',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', ...AUDIO,
  ], { stdio: ['ignore', 'inherit', 'inherit'] });
}
const out = loudness(outFile);
console.log(`wrote ${outFile}: ${out.lufs} LUFS, peak ${out.peak} dBFS`);
