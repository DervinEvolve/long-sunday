// The sound of the place. Like the drawing it is all code: no recordings, nothing to download.
//
// Three layers. A slow chord that belongs to the district he stands in, a few plucked notes picked
// from that district's scale, and the air: wind, birds by day, crickets at night. On top of that his
// footsteps and a couple of paper sounds for the interface.
//
// The score only ever plans a moment ahead (`plan(until)`), so it runs the same on a live
// AudioContext and on an OfflineAudioContext, which is how scripts/listen.mjs checks it.
import type { DistrictId, Hour } from '../types';
import { rng } from '../engine/util';

type Voice = 'glass' | 'wood' | 'bell' | 'wire' | 'reed';

interface Mood {
  /** Root of the scale, as a MIDI note. */
  root: number;
  scale: readonly number[];
  /** Chords as steps of the scale. One lasts eight beats. */
  chords: readonly (readonly number[])[];
  bpm: number;
  voice: Voice;
  /** Chance of a plucked note on a beat. */
  busy: number;
  /** How strong the wind is, 0 to 1. */
  wind: number;
  /** One sound that belongs here and nowhere else. */
  extra?: 'dial' | 'whale' | 'drip' | 'fire' | 'hand';
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const MIXO = [0, 2, 4, 5, 7, 9, 10];

export const MOODS: Record<DistrictId, Mood> = {
  trailhead: { root: 50, scale: MAJOR, chords: [[0, 2, 4, 6], [3, 5, 7, 9], [5, 7, 9, 11], [4, 6, 8, 10]], bpm: 66, voice: 'wood', busy: 0.42, wind: 0.35 },
  switchboard: { root: 53, scale: MIXO, chords: [[0, 2, 4, 6], [6, 8, 10, 12], [3, 5, 7, 9], [0, 2, 4, 8]], bpm: 84, voice: 'wire', busy: 0.55, wind: 0.2, extra: 'dial' },
  commons: { root: 48, scale: MAJOR, chords: [[0, 4, 6, 8], [5, 7, 9, 11], [3, 5, 7, 11], [4, 6, 8, 10]], bpm: 72, voice: 'wood', busy: 0.48, wind: 0.3 },
  terraces: { root: 52, scale: LYDIAN, chords: [[0, 2, 4, 6], [1, 3, 5, 8], [0, 4, 6, 8], [5, 7, 9, 11]], bpm: 58, voice: 'glass', busy: 0.36, wind: 0.65 },
  maskgarden: { root: 45, scale: DORIAN, chords: [[0, 2, 4, 6], [3, 5, 7, 9], [6, 8, 10, 12], [0, 4, 6, 9]], bpm: 88, voice: 'wood', busy: 0.6, wind: 0.2, extra: 'hand' },
  observatory: { root: 49, scale: LYDIAN, chords: [[0, 4, 6, 8], [5, 7, 9, 13], [2, 4, 6, 10], [1, 3, 8, 10]], bpm: 50, voice: 'bell', busy: 0.38, wind: 0.5 },
  studio: { root: 46, scale: MAJOR, chords: [[0, 2, 6, 8], [1, 3, 5, 7], [3, 5, 9, 11], [4, 6, 8, 12]], bpm: 76, voice: 'reed', busy: 0.45, wind: 0.2 },
  greenhouse: { root: 55, scale: LYDIAN, chords: [[0, 2, 4, 8], [4, 6, 8, 10], [1, 3, 5, 8], [0, 4, 6, 8]], bpm: 70, voice: 'glass', busy: 0.52, wind: 0.12, extra: 'drip' },
  skyharbor: { root: 44, scale: LYDIAN, chords: [[0, 4, 6, 8], [1, 5, 7, 8], [0, 2, 6, 11], [5, 7, 9, 11]], bpm: 54, voice: 'bell', busy: 0.3, wind: 0.8, extra: 'whale' },
  boneyard: { root: 47, scale: MINOR, chords: [[0, 2, 4, 6], [5, 7, 9, 11], [2, 4, 6, 8], [3, 5, 7, 9]], bpm: 52, voice: 'reed', busy: 0.24, wind: 0.6 },
  postcards: { root: 51, scale: MAJOR, chords: [[0, 2, 4, 6], [5, 7, 9, 11], [1, 3, 5, 7], [4, 6, 8, 10]], bpm: 80, voice: 'wood', busy: 0.55, wind: 0.25, extra: 'fire' },
};

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** A step of the scale, counted past the octave, as a MIDI note. */
export function step(mood: Mood, n: number): number {
  const len = mood.scale.length;
  return mood.root + mood.scale[((n % len) + len) % len] + 12 * Math.floor(n / len);
}

export interface Score {
  /** Work out everything that sounds before `until`, in the context's own seconds. */
  plan(until: number): void;
  /** Null out on the street keeps the last place. */
  setPlace(id: DistrictId | null): void;
  setHour(hour: Hour): void;
  footstep(run: boolean): void;
  /** A sheet of paper turning. */
  page(): void;
  /** A rubber stamp coming down. */
  stamp(): void;
  /** Whole mix, 0 to 1, with a fade. */
  setLevel(level: number, seconds: number): void;
}

export function createScore(ctx: BaseAudioContext, seed = 7): Score {
  const next = rng(seed);
  const between = (a: number, b: number): number => a + (b - a) * next();

  const out = ctx.createGain();
  out.gain.value = 0;
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -16;
  squash.ratio.value = 3;
  out.connect(squash).connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = next() * 2 - 1;

  // The room: three seconds of noise dying away, a little different in each ear.
  const room = ctx.createConvolver();
  const tail = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = tail.getChannelData(c);
    let soft = 0;
    for (let i = 0; i < d.length; i++) {
      soft += (next() * 2 - 1 - soft) * 0.35;
      d[i] = soft * (1 - i / d.length) ** 3.2;
    }
  }
  room.buffer = tail;
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  room.connect(wet).connect(out);

  const bus = (level: number, send: number): GainNode => {
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(out);
    const s = ctx.createGain();
    s.gain.value = send;
    g.connect(s).connect(room);
    return g;
  };
  const pads = bus(0.17, 0.7);
  const notes = bus(0.3, 0.8);
  const air = bus(0.5, 0.15);
  const steps = bus(0.42, 0.12);

  // The wind never stops, it only leans.
  const wind = ctx.createBufferSource();
  wind.buffer = noise;
  wind.loop = true;
  const windTone = ctx.createBiquadFilter();
  windTone.type = 'bandpass';
  windTone.frequency.value = 420;
  windTone.Q.value = 0.6;
  const windLevel = ctx.createGain();
  windLevel.gain.value = 0;
  wind.connect(windTone).connect(windLevel).connect(air);
  wind.start();

  let place: DistrictId = 'trailhead';
  let mood = MOODS[place];
  let hour: Hour = 'day';
  let beat = 0;
  let nextBeat = ctx.currentTime + 0.1;
  let nextAir = ctx.currentTime + 1.5;
  let last = 4;

  function tone(to: AudioNode, type: OscillatorType, freq: number, at: number, level: number, attack: number, length: number): OscillatorNode {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(length, attack + 0.02));
    o.connect(g).connect(to);
    o.start(at);
    o.stop(at + Math.max(length, attack + 0.02) + 0.05);
    return o;
  }

  function hiss(to: AudioNode, at: number, level: number, length: number, type: BiquadFilterType, freq: number, q: number): void {
    const n = ctx.createBufferSource();
    n.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    n.connect(f).connect(g).connect(to);
    n.start(at, next() * 1.5, length + 0.05);
  }

  function panned(to: AudioNode, where: number): AudioNode {
    const p = ctx.createStereoPanner();
    p.pan.value = where;
    p.connect(to);
    return p;
  }

  function chord(at: number, length: number, degrees: readonly number[]): void {
    const dark = hour === 'night' ? 520 : hour === 'dusk' ? 760 : 980;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(dark * 0.6, at);
    f.frequency.linearRampToValueAtTime(dark, at + length * 0.5);
    f.frequency.linearRampToValueAtTime(dark * 0.55, at + length + 2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(1, at + 2.2);
    g.gain.setValueAtTime(1, at + Math.max(2.3, length - 0.5));
    g.gain.linearRampToValueAtTime(0, at + length + 2.4);
    f.connect(g).connect(pads);
    degrees.forEach((d, i) => {
      for (const [type, cents, level] of [['triangle', -5, 0.2], ['sawtooth', 6, 0.07]] as const) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = hz(step(mood, d));
        o.detune.value = cents + i;
        const l = ctx.createGain();
        l.gain.value = level;
        o.connect(l).connect(f);
        o.start(at);
        o.stop(at + length + 2.5);
      }
    });
    tone(pads, 'sine', hz(step(mood, degrees[0]) - 12), at, 0.42, 1.6, length + 2);
  }

  function pluck(at: number, midi: number, level: number): void {
    const f = hz(midi);
    const to = panned(notes, between(-0.6, 0.6));
    switch (mood.voice) {
      case 'wood':
        tone(to, 'sine', f, at, level, 0.004, 0.9);
        tone(to, 'sine', f * 3.93, at, level * 0.22, 0.002, 0.13);
        break;
      case 'glass':
        tone(to, 'sine', f * 2, at, level * 0.62, 0.006, 1.9);
        tone(to, 'sine', f * 5.4, at, level * 0.1, 0.003, 0.5);
        break;
      case 'bell':
        tone(to, 'sine', f, at, level * 0.7, 0.005, 3.4);
        tone(to, 'sine', f * 2.76, at, level * 0.26, 0.004, 2);
        tone(to, 'sine', f * 5.4, at, level * 0.09, 0.003, 0.8);
        break;
      case 'wire':
        tone(to, 'triangle', f, at, level * 0.8, 0.003, 0.5);
        tone(to, 'square', f * 2, at, level * 0.06, 0.002, 0.16);
        break;
      case 'reed':
        tone(to, 'triangle', f, at, level * 0.7, 0.07, 1.5);
        tone(to, 'sine', f * 2, at, level * 0.16, 0.09, 1.1);
        break;
    }
  }

  function extra(at: number): void {
    const to = panned(air, between(-0.8, 0.8));
    switch (mood.extra) {
      case 'dial': {
        // An old dial running back, a click a pulse, then the line rings once.
        const pulses = 3 + Math.floor(next() * 7);
        for (let i = 0; i < pulses; i++) hiss(to, at + i * 0.1, 0.12, 0.025, 'bandpass', 2300, 6);
        for (const f of [440, 480]) tone(to, 'sine', f, at + pulses * 0.1 + 0.5, 0.03, 0.02, 0.9);
        break;
      }
      case 'whale': {
        const o = tone(to, 'sine', 138, at, 0.2, 0.9, 5);
        o.frequency.linearRampToValueAtTime(between(190, 240), at + 1.7);
        o.frequency.exponentialRampToValueAtTime(between(82, 100), at + 4.8);
        break;
      }
      case 'drip': {
        const o = tone(to, 'sine', between(700, 1100), at, 0.14, 0.002, 0.14);
        o.frequency.exponentialRampToValueAtTime(1900, at + 0.08);
        break;
      }
      case 'fire':
        for (let i = 0; i < 9; i++) hiss(to, at + next() * 1.8, between(0.03, 0.14), between(0.01, 0.04), 'bandpass', between(900, 3200), 3);
        break;
      default:
        break;
    }
  }

  function weather(at: number): void {
    if (mood.extra && mood.extra !== 'hand' && next() < 0.4) {
      extra(at);
      return;
    }
    const to = panned(air, between(-0.9, 0.9));
    if (hour === 'night') {
      // One cricket: a few quick trills on one high note.
      const f = between(3900, 4600);
      for (let c = 0; c < 3; c++) for (let i = 0; i < 4; i++) tone(to, 'sine', f, at + c * 0.32 + i * 0.045, 0.022, 0.008, 0.035);
      return;
    }
    const sings = hour === 'dusk' ? 2 : 3 + Math.floor(next() * 3);
    let t = at;
    for (let i = 0; i < sings; i++) {
      const f = between(2100, 3400);
      const o = tone(to, 'sine', f, t, 0.035, 0.012, 0.13);
      o.frequency.exponentialRampToValueAtTime(f * between(0.75, 1.35), t + 0.11);
      t += between(0.13, 0.3);
    }
  }

  function plan(until: number): void {
    // Asleep for a while (a hidden tab): start again from now, never play the backlog.
    if (nextBeat < ctx.currentTime - 0.5) nextBeat = ctx.currentTime + 0.1;
    if (nextAir < ctx.currentTime - 0.5) nextAir = ctx.currentTime + 1;
    while (nextBeat < until) {
      const long = 60 / mood.bpm;
      const bar = Math.floor(beat / 8) % mood.chords.length;
      const now = mood.chords[bar];
      if (beat % 8 === 0) chord(nextBeat, long * 8, now);
      const busy = mood.busy * (hour === 'night' ? 0.6 : 1);
      if (next() < busy) {
        // Mostly chord notes, close to the last one, so it wanders and does not jump about.
        const pool = next() < 0.72 ? now : [0, 1, 2, 4, 5, 7, 8, 9];
        let best = pool[Math.floor(next() * pool.length)];
        const other = pool[Math.floor(next() * pool.length)];
        if (Math.abs(other - last) < Math.abs(best - last)) best = other;
        last = best;
        const late = next() < 0.25 ? long / 2 : 0;
        pluck(nextBeat + late + between(0, 0.02), step(mood, best) + 12, between(0.22, 0.5));
      }
      if (mood.extra === 'hand' && hour !== 'night') {
        const b = beat % 8;
        if (b === 0 || b === 3 || b === 6) {
          const o = tone(notes, 'sine', b === 0 ? 118 : 172, nextBeat, 0.4, 0.004, 0.24);
          o.frequency.exponentialRampToValueAtTime(b === 0 ? 74 : 128, nextBeat + 0.12);
        }
      }
      beat++;
      nextBeat += long;
    }
    while (nextAir < until) {
      weather(nextAir);
      nextAir += hour === 'night' ? between(1.4, 4) : between(3.5, 9);
    }
  }

  function lean(): void {
    const t = ctx.currentTime;
    windLevel.gain.setTargetAtTime(mood.wind * (hour === 'night' ? 0.1 : 0.15), t, 2);
    windTone.frequency.setTargetAtTime(280 + mood.wind * 420, t, 2.5);
  }
  lean();

  return {
    plan,
    setPlace(id) {
      if (!id || id === place) return;
      place = id;
      mood = MOODS[id];
      // The new place comes in on its own first chord, at the next beat.
      beat = 0;
      lean();
    },
    setHour(h) {
      hour = h;
      lean();
    },
    footstep(run) {
      const at = ctx.currentTime + 0.005;
      hiss(steps, at, run ? 0.34 : 0.22, 0.07, 'lowpass', between(420, 700), 0.7);
      hiss(steps, at + 0.012, run ? 0.09 : 0.05, 0.045, 'highpass', between(2300, 3300), 0.7);
    },
    page() {
      const at = ctx.currentTime + 0.005;
      hiss(steps, at, 0.12, 0.16, 'bandpass', 2600, 0.8);
      hiss(steps, at + 0.06, 0.16, 0.12, 'bandpass', 4200, 1.1);
    },
    stamp() {
      const at = ctx.currentTime + 0.005;
      const o = tone(steps, 'sine', 150, at, 0.7, 0.003, 0.18);
      o.frequency.exponentialRampToValueAtTime(58, at + 0.12);
      hiss(steps, at, 0.4, 0.06, 'lowpass', 1500, 0.7);
      [0, 4, 9].forEach((n, i) => pluck(at + 0.16 + i * 0.09, step(mood, n) + 12, 0.35));
    },
    setLevel(level, seconds) {
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(level, t + Math.max(0.02, seconds));
    },
  };
}
