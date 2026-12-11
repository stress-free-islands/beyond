import type { EnvId } from '../content/types';
import { SCAPES, type Chord, type LeadKind, type PadLayer, type ScapeDef, type TextureKind } from './soundscapes';

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));
const LOOKAHEAD = 1.6;

interface Shared {
  ctx: AudioContext;
  dry: GainNode;
  send: GainNode;
  noise: AudioBuffer;
}

/** One playing soundscape. It schedules its own notes a little ahead of the audio clock. */
class Scape {
  readonly out: GainNode;
  private wet: GainNode;
  private nextChord: number;
  private chordIndex = -1;
  private chordFrom = 0;
  private prevChord = 0;
  private nextNote: number;
  private notesLeft = 0;
  private lastPool = -1;
  private live = new Set<AudioScheduledSourceNode>();
  stopped = false;

  constructor(private s: Shared, readonly def: ScapeDef, fadeIn: number) {
    const { ctx } = s;
    const now = ctx.currentTime;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0, now);
    this.out.gain.setTargetAtTime(def.level, now + 0.05, fadeIn / 4.5);
    this.wet = ctx.createGain();
    this.wet.gain.value = def.reverb;
    this.out.connect(s.dry);
    this.out.connect(this.wet).connect(s.send);
    this.nextChord = now + 0.15;
    this.nextNote = now + rand(3, 6);
    if (def.drone) this.startDrone(def.drone, now);
    if (def.texture) this.startTexture(def.texture.kind, def.texture.gain, now);
  }

  private track<T extends AudioScheduledSourceNode>(n: T): T {
    this.live.add(n);
    n.onended = () => this.live.delete(n);
    return n;
  }

  fadeOut(seconds: number) {
    if (this.stopped) return;
    this.stopped = true;
    const { ctx } = this.s;
    const now = ctx.currentTime;
    const g = this.out.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(0, now, seconds / 3.6);
    window.setTimeout(() => this.kill(), (seconds * 1.7 + 0.5) * 1000);
  }

  private kill() {
    for (const n of this.live) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
    this.live.clear();
    this.out.disconnect();
    this.wet.disconnect();
  }

  tick() {
    if (this.stopped) return;
    const now = this.s.ctx.currentTime;
    const horizon = now + LOOKAHEAD;
    // if the clock ran ahead of us (a suspended tab), do not try to catch up on missed notes
    if (this.nextChord < now - 1) this.nextChord = now + 0.1;
    if (this.nextNote < now - 1) this.nextNote = now + rand(1, 4);

    while (this.nextChord < horizon) {
      const n = this.def.chords.length;
      this.prevChord = this.chordIndex;
      // mostly step forward through the progression, sometimes linger or skip, so it never becomes a loop
      const r = Math.random();
      const step = this.chordIndex < 0 ? 1 : r < 0.72 ? 1 : r < 0.86 ? 2 : n - 1;
      this.chordIndex = (Math.max(this.chordIndex, -1) + step + n) % n;
      const len = rand(this.def.chordSeconds[0], this.def.chordSeconds[1]);
      this.chordFrom = this.nextChord;
      this.playChord(this.def.chords[this.chordIndex], this.nextChord, len);
      this.nextChord += len;
    }

    const lead = this.def.lead;
    if (lead) {
      while (this.nextNote < horizon) {
        if (this.notesLeft <= 0) this.notesLeft = randInt(lead.phrase[0], lead.phrase[1]);
        const chord = this.def.chords[this.nextNote >= this.chordFrom || this.prevChord < 0 ? this.chordIndex : this.prevChord];
        const first = this.lastPool < 0;
        this.playLead(lead.kind, chord, this.nextNote, lead.gain);
        if (first && lead.bass && chord.bass !== undefined && Math.random() < lead.bass) {
          this.note(lead.kind, chord.bass + 12, this.nextNote + rand(0, 0.05), lead.gain * 0.75, rand(-0.2, 0.2));
        }
        this.notesLeft--;
        if (this.notesLeft > 0) this.nextNote += rand(lead.gap[0], lead.gap[1]);
        else {
          this.nextNote += rand(lead.rest[0], lead.rest[1]);
          this.lastPool = -1;
        }
      }
    }
  }

  // ------------------------------------------------------------------ pads

  private playChord(chord: Chord, t: number, len: number) {
    for (const layer of this.def.pads) {
      let notes = chord.pad;
      if (layer.low) notes = notes.slice(0, layer.low);
      if (layer.high) notes = notes.slice(-layer.high);
      notes.forEach((n, i) => this.padNote(layer, n + (layer.shift ?? 0), t + i * rand(0.2, 0.9), len, notes.length));
    }
  }

  private padNote(layer: PadLayer, midi: number, t: number, len: number, count: number) {
    const { ctx, noise } = this.s;
    const f = mtof(midi);
    const end = t + len;
    const tail = end + layer.release * 1.6;
    const amp = ctx.createGain();
    // long overlapping swells: each chord is still fading while the next one arrives
    amp.gain.setValueAtTime(0, t);
    amp.gain.setTargetAtTime(layer.gain * rand(0.8, 1.1), t, layer.attack / 3);
    amp.gain.setTargetAtTime(0, end, layer.release / 3);
    const pan = ctx.createStereoPanner();
    pan.pan.value = count > 1 ? rand(-0.6, 0.6) : 0;
    amp.connect(pan).connect(this.out);

    const osc = (type: OscillatorType, freq: number, cents: number, level: number, dest: AudioNode) => {
      const o = this.track(ctx.createOscillator());
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = cents;
      if (level === 1) o.connect(dest);
      else {
        const g = ctx.createGain();
        g.gain.value = level;
        o.connect(g).connect(dest);
      }
      o.start(t);
      o.stop(tail);
      return o;
    };

    if (layer.kind === 'air') {
      // breath on a pitch: noise through a very narrow resonance
      const src = this.track(ctx.createBufferSource());
      src.buffer = noise;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = 38;
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.value = f * 2.001;
      bp2.Q.value = 50;
      const g2 = ctx.createGain();
      g2.gain.value = 0.35;
      src.connect(bp).connect(amp);
      src.connect(bp2).connect(g2).connect(amp);
      src.start(t, rand(0, noise.duration - 0.1));
      src.stop(tail);
      return;
    }

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.4;
    lp.connect(amp);
    // the filter opens and closes with the swell, the way a bowed note brightens
    const open = Math.min(layer.cutoff, Math.max(f * 7, 500));
    lp.frequency.setValueAtTime(open * 0.45, t);
    lp.frequency.setTargetAtTime(open, t, layer.attack / 2);
    lp.frequency.setTargetAtTime(open * 0.4, end, layer.release / 2.5);

    switch (layer.kind) {
      case 'strings':
        osc('sawtooth', f, rand(-9, -4), 0.5, lp);
        osc('sawtooth', f, rand(4, 9), 0.5, lp);
        osc('triangle', f, 0, 0.6, lp);
        break;
      case 'warm':
        osc('triangle', f, rand(-5, 5), 0.8, lp);
        osc('sine', f, rand(5, 9), 0.7, lp);
        break;
      case 'deep':
        osc('sine', f, 0, 1, lp);
        osc('triangle', f, rand(-6, 6), 0.45, lp);
        osc('sine', f / 2, 0, 0.6, lp);
        break;
      case 'glass':
        osc('sine', f, rand(-3, 3), 1, lp);
        osc('sine', f * 2, rand(-4, 4), 0.28, lp);
        osc('sine', f * 3, 0, 0.07, lp);
        break;
    }
  }

  // ------------------------------------------------------------------ melody

  private playLead(kind: LeadKind, chord: Chord, t: number, gain: number) {
    const pool = chord.pool;
    // a wandering line: small steps from the previous note, the occasional leap
    let i: number;
    if (this.lastPool < 0) i = randInt(Math.floor(pool.length / 3), pool.length - 1);
    else {
      const leap = Math.random() < 0.18;
      const d = (Math.random() < 0.5 ? -1 : 1) * (leap ? randInt(2, 3) : 1);
      i = this.lastPool + d;
      if (i < 0 || i >= pool.length) i = this.lastPool - d;
      i = Math.min(pool.length - 1, Math.max(0, i));
    }
    this.lastPool = i;
    this.note(kind, pool[i], t, gain * rand(0.55, 1), rand(-0.45, 0.45));
  }

  private note(kind: LeadKind, midi: number, t: number, gain: number, panTo: number) {
    const { ctx } = this.s;
    const f = mtof(midi);
    const pan = ctx.createStereoPanner();
    pan.pan.value = panTo;
    pan.connect(this.out);

    const partial = (freq: number, level: number, attack: number, decay: number, dest: AudioNode) => {
      if (freq > 15000) return;
      const o = this.track(ctx.createOscillator());
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + attack);
      g.gain.setTargetAtTime(0, t + attack, decay);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + attack + decay * 7);
    };

    if (kind === 'piano') {
      // a felt piano: a handful of slightly stretched partials, the high ones dying first
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900 + gain * 9000;
      lp.Q.value = 0.3;
      lp.connect(pan);
      const body = 3.4 * Math.pow(261.6 / f, 0.35);
      const amps = [1, 0.42, 0.2, 0.1, 0.05, 0.025];
      for (let n = 1; n <= 6; n++) {
        partial(n * f * Math.sqrt(1 + 0.00035 * n * n), gain * amps[n - 1], 0.014 + 0.004 * Math.random(), body / Math.pow(n, 0.75), lp);
      }
    } else if (kind === 'bell') {
      const ratios = [1, 2.0, 2.99, 4.21, 5.4];
      const amps = [1, 0.4, 0.22, 0.1, 0.05];
      const decays = [3.6, 2.4, 1.5, 0.9, 0.6];
      for (let n = 0; n < 5; n++) partial(f * ratios[n], gain * amps[n], 0.006, decays[n] * Math.pow(1200 / f, 0.3), pan);
    } else {
      // a soft tone that swells and fades without an attack
      const o = this.track(ctx.createOscillator());
      const o2 = this.track(ctx.createOscillator());
      o.frequency.value = f;
      o2.frequency.value = f * 2;
      o2.detune.value = rand(-6, 6);
      const g = ctx.createGain(), g2 = ctx.createGain();
      g2.gain.value = 0.12;
      g.gain.setValueAtTime(0, t);
      g.gain.setTargetAtTime(gain, t, 0.9);
      g.gain.setTargetAtTime(0, t + 3.2, 1.8);
      o.connect(g);
      o2.connect(g2).connect(g);
      g.connect(pan);
      o.start(t); o2.start(t);
      o.stop(t + 16); o2.stop(t + 16);
    }
  }

  // ------------------------------------------------------------------ beds

  private lfo(target: AudioParam, period: number, depth: number, t: number) {
    const { ctx } = this.s;
    const o = this.track(ctx.createOscillator());
    o.frequency.value = 1 / period;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start(t);
  }

  private startDrone(d: NonNullable<ScapeDef['drone']>, t: number) {
    const { ctx } = this.s;
    const partials = d.partials ?? 1;
    d.notes.forEach((midi, k) => {
      const f = mtof(midi);
      for (let n = 1; n <= partials; n++) {
        const level = (d.gain / (k + 1)) / Math.pow(n, 1.5);
        const pan = ctx.createStereoPanner();
        pan.pan.value = n === 1 ? 0 : rand(-0.7, 0.7);
        const g = ctx.createGain();
        g.gain.value = level * 0.55;
        // every partial breathes on its own slow, unrelated cycle, so the colour never settles
        this.lfo(g.gain, rand(19, 53), level * 0.45, t);
        g.connect(pan).connect(this.out);
        for (const cents of [-rand(2, 5), rand(2, 5)]) {
          const o = this.track(ctx.createOscillator());
          o.frequency.value = f * n;
          o.detune.value = cents;
          o.connect(g);
          o.start(t);
        }
      }
    });
  }

  private startTexture(kind: TextureKind, gain: number, t: number) {
    const { ctx, noise } = this.s;
    const layer = (type: BiquadFilterType, freq: number, q: number, level: number, period: number, depth: number, sweep = 0) => {
      const src = this.track(ctx.createBufferSource());
      src.buffer = noise;
      src.loop = true;
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = freq;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = level * (1 - depth / 2);
      this.lfo(g.gain, period, level * depth * 0.5, t);
      if (sweep) this.lfo(fl.frequency, period * 1.37, sweep, t);
      const pan = ctx.createStereoPanner();
      this.lfo(pan.pan, period * 2.3, 0.5, t);
      src.connect(fl).connect(g).connect(pan).connect(this.out);
      src.start(t, rand(0, noise.duration - 0.1));
    };
    switch (kind) {
      case 'air':
        layer('bandpass', 1700, 0.5, gain, 17, 0.6);
        break;
      case 'wind':
        layer('bandpass', 520, 1.4, gain, 23, 0.8, 260);
        layer('bandpass', 1300, 0.9, gain * 0.35, 31, 0.9, 400);
        break;
      case 'ocean':
        layer('lowpass', 480, 0.3, gain, 11.5, 0.85, 160);
        layer('lowpass', 900, 0.3, gain * 0.5, 16.3, 0.9, 300);
        layer('highpass', 3500, 0.3, gain * 0.05, 11.5, 1);
        break;
      case 'rumble':
        layer('lowpass', 85, 0.5, gain, 29, 0.5);
        break;
      case 'shimmer':
        layer('bandpass', 6200, 2.2, gain, 9, 0.9, 900);
        break;
    }
  }
}

/**
 * The music. Built entirely from oscillators and filtered noise in the browser:
 * no files to download or license, no loop points, and it can play for hours without repeating.
 */
export class AudioEngine {
  private shared: Shared | null = null;
  private master: GainNode | null = null;
  private scapes: Scape[] = [];
  private timer = 0;
  private want: EnvId | null = null;
  private volume = 0.7;
  private muted = false;
  private duck = 1;
  private held = false;
  private carrier: HTMLAudioElement | null = null;
  current: EnvId | null = null;

  get running() {
    return this.shared !== null;
  }

  /** Must be called from a user gesture (browser autoplay rules). */
  start() {
    if (this.shared) {
      void this.shared.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.claimSpeaker();
    const ctx = new Ctx({ latencyHint: 'playback' });
    const master = ctx.createGain();
    master.gain.value = 0;
    // a gentle safety net rather than an effect: nothing should ever jump out
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.knee.value = 14;
    comp.ratio.value = 4;
    comp.attack.value = 0.03;
    comp.release.value = 0.6;
    const dry = ctx.createGain();
    const send = ctx.createGain();
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(ctx, 7.5);
    const wet = ctx.createGain();
    wet.gain.value = 0.9;
    dry.connect(comp);
    send.connect(reverb).connect(wet).connect(comp);
    comp.connect(master).connect(ctx.destination);
    this.master = master;
    this.shared = { ctx, dry, send, noise: this.noise(ctx) };
    this.applyGain(2.5);
    this.timer = window.setInterval(() => this.tick(), 280);
    void ctx.resume();
    if (this.want) this.setScene(this.want);
    // Phones stop the sound when a call comes in, the screen locks or the browser is put away, and
    // do not always start it again by themselves: pick it back up on return and on the next touch.
    const revive = () => this.revive();
    for (const type of ['pointerdown', 'touchend', 'keydown'] as const) window.addEventListener(type, revive, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.revive();
    });
    ctx.addEventListener('statechange', () => {
      if (document.visibilityState === 'visible') this.revive();
    });
  }

  /**
   * On an iPhone or iPad, sound made in the page (rather than played from a file) counts as an
   * alert, like a keyboard click, and the ring/silent switch mutes it. Music should play like
   * music: say so where the browser lets a page say it, and elsewhere keep a silent track looping
   * in an ordinary player, which moves the whole page onto the media channel.
   */
  private claimSpeaker() {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) {
      try {
        session.type = 'playback';
      } catch {
        /* an older or stricter browser: the silent track below still does it */
      }
    }
    const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!apple || this.carrier) return;
    // one second of silence, written out as a WAV file
    const rate = 8000, bytes = new Uint8Array(44 + rate * 2), view = new DataView(bytes.buffer);
    const tag = (at: number, text: string) => [...text].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
    tag(0, 'RIFF'); view.setUint32(4, 36 + rate * 2, true); tag(8, 'WAVEfmt '); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); tag(36, 'data'); view.setUint32(40, rate * 2, true);
    const el = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
    el.loop = true;
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.setAttribute('x-webkit-airplay', 'deny');
    void el.play().catch(() => undefined);
    this.carrier = el;
  }

  /** Start the sound again if the device stopped it and nobody asked for quiet. */
  private revive() {
    if (!this.shared || this.held) return;
    if (this.shared.ctx.state !== 'running') void this.shared.ctx.resume().catch(() => undefined);
    if (this.carrier?.paused) void this.carrier.play().catch(() => undefined);
  }

  private tick() {
    this.scapes = this.scapes.filter((s) => !s.stopped);
    for (const s of this.scapes) s.tick();
  }

  /** Cross-fade to another soundscape. */
  setScene(id: EnvId, seconds = 8) {
    this.want = id;
    if (!this.shared || this.current === id) return;
    this.current = id;
    for (const s of this.scapes) s.fadeOut(seconds * 1.15);
    const scape = new Scape(this.shared, SCAPES[id], seconds);
    this.scapes.push(scape);
    scape.tick();
  }

  setVolume(v: number) {
    this.volume = v;
    this.applyGain(0.25);
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyGain(0.6);
  }

  /** 0..1 multiplier used by the sleep timer to let the music drift away. */
  setDuck(d: number, seconds = 1) {
    this.duck = d;
    this.applyGain(seconds);
  }

  private applyGain(seconds: number) {
    if (!this.master || !this.shared) return;
    const now = this.shared.ctx.currentTime;
    // Decibel taper: every step of the slider is the same change in loudness, 40 dB from
    // one end to the other, so the quiet half is as usable as the loud half.
    const v = this.volume;
    const taper = Math.pow(10, (v - 1) * 2) * Math.min(1, v / 0.05);
    const g = this.muted ? 0 : taper * this.duck * 1.4;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(g, now, Math.max(seconds / 3, 0.02));
  }

  suspend() {
    this.held = true;
    void this.shared?.ctx.suspend();
    this.carrier?.pause();
  }

  resume() {
    this.held = false;
    void this.shared?.ctx.resume();
    if (this.carrier?.paused) void this.carrier.play().catch(() => undefined);
  }

  /** A long, dark, diffuse hall: decaying noise whose top end fades faster than its body. */
  private impulse(ctx: AudioContext, seconds: number) {
    const rate = ctx.sampleRate, n = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, n, rate);
    const pre = Math.floor(rate * 0.025);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = pre; i < n; i++) {
        const t = (i - pre) / rate;
        const white = Math.random() * 2 - 1;
        const a = Math.max(0.035, 0.5 * Math.exp(-t * 0.75)); // one-pole coefficient: closes over time
        lp += (white - lp) * a;
        const build = 1 - Math.exp(-t * 28);
        d[i] = lp * build * Math.exp(-t * 0.92) / Math.sqrt(a);
      }
    }
    return buf;
  }

  /** Pink-ish noise, shared by every airy voice. */
  private noise(ctx: AudioContext) {
    const rate = ctx.sampleRate, n = Math.floor(rate * 7);
    const buf = ctx.createBuffer(1, n, rate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    }
    // cross-fade the ends so the loop point is inaudible
    const x = Math.floor(rate * 0.5);
    for (let i = 0; i < x; i++) {
      const k = i / x;
      d[i] = d[i] * k + d[n - x + i] * (1 - k);
    }
    const out = ctx.createBuffer(1, n - x, rate);
    out.getChannelData(0).set(d.subarray(0, n - x));
    return out;
  }
}
