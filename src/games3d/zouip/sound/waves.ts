/**
 * The instruments and the animals of Ziggy Zouip!, worked out as short waves
 * when a world opens (nothing to download, nothing recorded): plucked strings,
 * mallets, bells, drums, and voices made like real ones, with a throat (pulses)
 * and a mouth that changes shape (resonances).
 */
export type Wave = Float32Array;
const TAU = Math.PI * 2;

/** A small repeatable noise, −1…1. */
export function noiseMaker(seed = 1): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 2147483648 - 1;
  };
}

const make = (rate: number, seconds: number): Wave => new Float32Array(Math.ceil(rate * seconds));

/** Adds one partial that dies away. */
function partial(out: Wave, rate: number, hz: number, amp: number, decay: number, attack = 0.002) {
  if (hz > rate * 0.45) return;
  const w = (TAU * hz) / rate;
  const [cw, sw] = [Math.cos(w), Math.sin(w)];
  const k = Math.exp(-1 / (decay * rate));
  const rise = Math.max(1, attack * rate);
  let c = 1;
  let s = 0;
  let e = amp;
  for (let i = 0; i < out.length; i++) {
    out[i] += s * e * (i < rise ? i / rise : 1);
    const t = c * cw - s * sw;
    s = s * cw + c * sw;
    c = t;
    e *= k;
  }
}

/** Two-pole resonance; `set` can move it while it sounds. */
class Reson {
  private a1 = 0;
  private a2 = 0;
  private g = 0;
  private y1 = 0;
  private y2 = 0;
  constructor(private rate: number) {}
  set(hz: number, width: number) {
    const r = Math.exp((-Math.PI * width) / this.rate);
    this.a1 = 2 * r * Math.cos((TAU * hz) / this.rate);
    this.a2 = -r * r;
    this.g = 1 - r;
  }
  run(x: number): number {
    const y = this.g * x + this.a1 * this.y1 + this.a2 * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Same loudness for all: peak at 0.9, no offset, no click at either end. */
function finish(w: Wave, rate: number): Wave {
  let mean = 0;
  for (const v of w) mean += v;
  mean /= w.length || 1;
  let peak = 1e-6;
  for (let i = 0; i < w.length; i++) {
    w[i] -= mean;
    peak = Math.max(peak, Math.abs(w[i]));
  }
  const g = 0.9 / peak;
  for (let i = 0; i < w.length; i++) w[i] *= g;
  const [a, z] = [Math.min(w.length, 0.001 * rate), Math.min(w.length / 2, 0.012 * rate)];
  for (let i = 0; i < a; i++) w[i] *= i / a;
  for (let i = 0; i < z; i++) w[w.length - 1 - i] *= i / z;
  return w;
}

/* ───────────── Instruments ───────────── */

/** `root`: the pitch of the wave as it is. */
export interface Tone {
  wave: Wave;
  root: number;
}

/** A plucked nylon string (Karplus–Strong): a grain of noise that turns in a loop. */
export function pluck(rate: number, hz: number, bright = 0.5, seconds = 1.3): Tone {
  const n = Math.round(rate / hz - 0.5);
  const loop = new Float32Array(n);
  const rnd = noiseMaker(7);
  let low = 0;
  for (let i = 0; i < n; i++) loop[i] = low += (rnd() - low) * (0.25 + bright * 0.6);
  // Plucked at one fifth of the string: some partials are missing, like on a ukulele.
  const at = Math.floor(n / 5);
  const start = loop.slice();
  for (let i = 0; i < n; i++) loop[i] = start[i] - start[(i + at) % n] * 0.7;
  const out = make(rate, seconds);
  const keep = 0.9965 - 0.002 * (1 - bright);
  let last = loop[n - 1];
  for (let i = 0; i < out.length; i++) {
    const k = i % n;
    const v = loop[k];
    out[i] = v;
    loop[k] = (v * (0.5 + bright * 0.2) + last * (0.5 - bright * 0.2)) * keep;
    last = v;
  }
  return { wave: finish(out, rate), root: rate / (n + 0.5 - bright * 0.2) };
}

const MALLETS = {
  marimba: { seconds: 1, list: [[1, 1, 0.34], [3.93, 0.26, 0.09], [9.2, 0.1, 0.03]], knock: 0.25 },
  /** A steel drum: the octave blooms a moment after the stroke. */
  steel: { seconds: 1.5, list: [[1, 0.9, 0.42], [1.003, 0.35, 0.5], [2, 0.62, 0.36, 0.022], [3.01, 0.3, 0.2, 0.01], [4.1, 0.14, 0.12], [6.2, 0.05, 0.06]], knock: 0.12 },
  glock: { seconds: 1.8, list: [[1, 1, 0.62], [2.76, 0.3, 0.26], [5.4, 0.16, 0.12], [8.93, 0.06, 0.05]], knock: 0.06 },
  /** A music box: thin, with a small tooth click. */
  box: { seconds: 1.6, list: [[1, 1, 0.55], [2.01, 0.16, 0.4], [3.02, 0.22, 0.24], [5.1, 0.1, 0.1], [7.3, 0.05, 0.05]], knock: 0.1 },
  /** Rich in harmonics: a phone cannot play the lowest one, the ear puts it back. */
  bass: { seconds: 0.9, list: [[1, 0.8, 0.34], [2, 0.7, 0.26], [3, 0.42, 0.18], [4, 0.22, 0.12], [5, 0.1, 0.07]], knock: 0.08 },
} as const satisfies Record<string, { seconds: number; list: readonly (readonly [ratio: number, amp: number, decay: number, attack?: number])[]; knock: number }>;
export type Mallet = keyof typeof MALLETS;

export function mallet(kind: Mallet, rate: number, hz: number): Tone {
  const { seconds, list, knock } = MALLETS[kind];
  const out = make(rate, seconds);
  // High notes die faster, like the real ones.
  const k = Math.min(1.4, Math.max(0.5, (440 / hz) ** 0.35));
  for (const [ratio, amp, decay, attack] of list as readonly (readonly [number, number, number, number?])[]) partial(out, rate, hz * ratio, amp, decay * k, attack ?? 0.0015);
  const rnd = noiseMaker(3);
  let low = 0;
  for (let i = 0; i < rate * 0.012; i++) out[i] += (low += (rnd() - low) * 0.35) * knock * (1 - i / (rate * 0.012));
  return { wave: finish(out, rate), root: hz };
}

/** A soft blown or bowed note: harmonics that open, a little vibrato. `bright` 0 (whistle) … 1 (muted trumpet). */
export function blown(rate: number, hz: number, bright: number, seconds = 1.5): Tone {
  const out = make(rate, seconds);
  const count = Math.min(14, Math.floor((rate * 0.4) / hz));
  const amps = Array.from({ length: count }, (_, i) => (i ? bright ** (i * 0.55) / (i + 1) ** (1.9 - bright) : 1));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const vib = 1 + 0.006 * Math.sin(TAU * 5.3 * t) * Math.min(1, Math.max(0, (t - 0.18) / 0.25));
    phase += (hz * vib) / rate;
    const open = Math.min(1, 0.25 + t / 0.07) * (0.72 + 0.28 * Math.exp(-t * 4));
    let v = 0;
    let shut = 1;
    // sin(n·x) from the two before: one sine and one cosine for all the harmonics.
    const twice = 2 * Math.cos(TAU * phase);
    let before = 0;
    let now = Math.sin(TAU * phase);
    for (let k = 0; k < count; k++, shut *= open) {
      v += amps[k] * shut * now;
      const next = twice * now - before;
      before = now;
      now = next;
    }
    out[i] = v * Math.min(1, t / 0.022) * Math.exp(-t * 0.5);
  }
  return { wave: finish(out, rate), root: hz };
}

/** Warm strings from far away: three slightly different voices that swell. */
export function pad(rate: number, hz: number, seconds = 3.2): Tone {
  const out = make(rate, seconds);
  for (const [d, amp] of [[1, 1], [1.0045, 0.8], [0.9958, 0.8]])
    for (let k = 1; k <= 5; k++) {
      // A sine that turns by itself: no call to Math.sin for each sample.
      const w = (TAU * hz * d * k) / rate;
      const [cw, sw] = [Math.cos(w), Math.sin(w)];
      let c = Math.cos(k * 1.3 + d * 40) * (amp / k ** 1.7);
      let s = Math.sin(k * 1.3 + d * 40) * (amp / k ** 1.7);
      for (let i = 0; i < out.length; i++) {
        out[i] += s;
        const t = c * cw - s * sw;
        s = s * cw + c * sw;
        c = t;
      }
    }
  const [rise, fall] = [0.5 * rate, 1.1 * rate];
  for (let i = 0; i < rise; i++) out[i] *= (i / rise) ** 1.3;
  for (let i = 0; i < fall; i++) out[out.length - 1 - i] *= i / fall;
  return { wave: finish(out, rate), root: hz };
}

/* ───────────── Drums ───────────── */

export type Drum = 'kick' | 'snare' | 'clap' | 'hat' | 'shaker' | 'jingle' | 'conga' | 'wood' | 'tom';

export function drum(kind: Drum, rate: number): Wave {
  const rnd = noiseMaker(kind.length * 31 + kind.charCodeAt(0));
  const sweep = (seconds: number, from: number, to: number, fall: number, die: number, click = 0) => {
    const out = make(rate, seconds);
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      phase += (to + (from - to) * Math.exp(-t / fall)) / rate;
      out[i] = Math.sin(TAU * phase) * Math.exp(-t / die) + click * rnd() * Math.exp(-t / 0.003);
    }
    return out;
  };
  /** Noise between two pitches. */
  const hiss = (seconds: number, center: number, width: number, shape: (t: number) => number) => {
    const out = make(rate, seconds);
    const f = [new Reson(rate), new Reson(rate)];
    f.forEach((r) => r.set(center, width));
    for (let i = 0; i < out.length; i++) out[i] = f[1].run(f[0].run(rnd())) * shape(i / rate);
    return finish(out, rate);
  };
  switch (kind) {
    case 'kick':
      return finish(sweep(0.34, 150, 50, 0.035, 0.11, 0.12), rate);
    case 'tom':
      return finish(sweep(0.42, 190, 96, 0.06, 0.14, 0.05), rate);
    case 'conga':
      return finish(sweep(0.26, 300, 205, 0.02, 0.08, 0.16), rate);
    case 'wood':
      return finish(sweep(0.09, 1150, 880, 0.01, 0.018, 0.1), rate);
    case 'snare': {
      const out = sweep(0.2, 240, 185, 0.02, 0.05);
      hiss(0.2, 3600, 4200, (t) => Math.exp(-t / 0.055)).forEach((v, i) => (out[i] = out[i] * 0.6 + v * 0.75));
      return finish(out, rate);
    }
    case 'clap':
      return hiss(0.2, 1500, 1300, (t) => [0, 0.011, 0.023].reduce((n, d) => n + (t > d ? Math.exp(-(t - d) / 0.005) : 0), 0) * 0.7 + (t > 0.03 ? Math.exp(-(t - 0.03) / 0.05) : 0));
    case 'hat':
      return hiss(0.07, 9000, 5000, (t) => Math.exp(-t / 0.014));
    case 'shaker':
      return hiss(0.11, 6800, 3600, (t) => Math.min(1, t / 0.024) * Math.exp(-Math.max(0, t - 0.024) / 0.022));
    case 'jingle': {
      // Little bells that touch each other.
      const out = make(rate, 0.3);
      for (let k = 0; k < 14; k++) {
        const at = Math.floor(((k % 5) * 0.011 + Math.abs(rnd()) * 0.02) * rate);
        const one = make(rate, 0.3);
        partial(one, rate, 4100 + ((k * 977) % 4300), 0.5 + 0.5 * Math.abs(rnd()), 0.05);
        for (let i = at; i < out.length; i++) out[i] += one[i - at];
      }
      return finish(out, rate);
    }
  }
}

/* ───────────── Voices ───────────── */

type Curve = readonly (readonly [at: number, value: number])[];
/** Value of a broken line at `q` 0–1, with soft corners. */
function curve(c: Curve, q: number): number {
  let i = 0;
  while (i < c.length - 2 && q > c[i + 1][0]) i++;
  const [[a, va], [b, vb]] = [c[i], c[Math.min(c.length - 1, i + 1)]];
  const f = Math.min(1, Math.max(0, (q - a) / (b - a || 1)));
  return va + (vb - va) * f * f * (3 - 2 * f);
}

interface Throat {
  seconds: number;
  pitch: Curve;
  /** Shape of the mouth: three resonances, each a pitch over time. */
  mouth: [Curve, Curve, Curve];
  loud: Curve;
  /** 0 = clear, 1 = whispered. */
  breath?: number;
  /** Shaking of the voice: times per second, how much. */
  shake?: [number, number];
  /** Nothing below this pitch (a small animal has no deep chest). */
  above?: number;
}

function sing(rate: number, v: Throat): Wave {
  const out = make(rate, v.seconds);
  const f = [new Reson(rate), new Reson(rate), new Reson(rate)];
  const rnd = noiseMaker(Math.round(v.seconds * 1000));
  const gains = [1, 0.62, 0.3];
  let phase = 0;
  let smooth = 0;
  // Two gentle filters that take the rumble away.
  const cut = 1 - Math.exp((-TAU * (v.above ?? 90)) / rate);
  const deep = [0, 0];
  for (let i = 0; i < out.length; i++) {
    const q = i / out.length;
    const t = i / rate;
    if (i % 32 === 0) f.forEach((r, k) => r.set(curve(v.mouth[k], q), 80 + k * 60 + curve(v.mouth[k], q) * 0.05));
    const wave = v.shake ? Math.sin(TAU * v.shake[0] * t) * v.shake[1] : 0;
    phase = (phase + (curve(v.pitch, q) * (1 + wave * 0.12)) / rate) % 1;
    // A soft pulse, like vocal cords closing.
    const pulse = phase < 0.6 ? Math.sin((Math.PI * phase) / 0.6) ** 2 : -0.45 * Math.sin((Math.PI * (phase - 0.6)) / 0.4);
    smooth += (pulse - smooth) * 0.6;
    const src = (pulse - smooth * 0.55) * (1 - (v.breath ?? 0.06)) + rnd() * (v.breath ?? 0.06);
    let y = 0;
    f.forEach((r, k) => (y += r.run(src) * gains[k]));
    for (let k = 0; k < 2; k++) y -= deep[k] += (y - deep[k]) * cut;
    out[i] = y * curve(v.loud, q) * (1 + wave * 0.8);
  }
  return finish(out, rate);
}

/** Several short sounds one after the other. */
function chain(rate: number, parts: { wave: Wave; at: number; gain?: number }[]): Wave {
  const out = new Float32Array(Math.max(...parts.map((p) => Math.floor(p.at * rate) + p.wave.length)));
  for (const { wave, at, gain = 1 } of parts) for (let i = 0, o = Math.floor(at * rate); i < wave.length; i++) out[o + i] += wave[i] * gain;
  return finish(out, rate);
}

function slide(rate: number, seconds: number, pitch: Curve, loud: Curve, second = 0): Wave {
  const out = make(rate, seconds);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const q = i / out.length;
    phase += curve(pitch, q) / rate;
    out[i] = (Math.sin(TAU * phase) + second * Math.sin(TAU * phase * 2)) * curve(loud, q);
  }
  return finish(out, rate);
}

const PLOP: Curve = [[0, 0], [0.08, 1], [1, 0]];
const still = (v: number): Curve => [[0, v], [1, v]];

export type Cry = 'pop' | 'moo' | 'quack' | 'meow' | 'woof' | 'baa' | 'ribbit' | 'tweet' | 'ding' | 'honk' | 'boing' | 'bubble' | 'roar' | 'beep';

export function cry(kind: Cry, rate: number): Wave {
  switch (kind) {
    case 'moo':
      return sing(rate, { seconds: 1, pitch: [[0, 128], [0.35, 158], [1, 112]], mouth: [[[0, 240], [0.25, 380], [1, 300]], [[0, 900], [0.3, 760], [1, 640]], still(2300)], loud: [[0, 0], [0.1, 0.55], [0.35, 1], [0.7, 0.8], [1, 0]], breath: 0.04, above: 170 });
    case 'baa':
      return sing(rate, { seconds: 0.72, pitch: [[0, 270], [0.2, 300], [1, 245]], mouth: [[[0, 420], [0.2, 780], [1, 700]], [[0, 1300], [0.2, 1700], [1, 1550]], still(2600)], loud: [[0, 0], [0.08, 0.7], [0.3, 1], [0.8, 0.7], [1, 0]], shake: [9.5, 0.55] });
    case 'meow':
      return sing(rate, { seconds: 0.62, pitch: [[0, 430], [0.4, 700], [1, 470]], mouth: [[[0, 300], [0.4, 860], [1, 390]], [[0, 2300], [0.45, 1500], [1, 850]], still(3000)], loud: [[0, 0], [0.12, 0.5], [0.4, 1], [0.8, 0.6], [1, 0]] });
    case 'woof': {
      const one = sing(rate, { seconds: 0.17, pitch: [[0, 230], [0.25, 330], [1, 165]], mouth: [[[0, 420], [0.3, 760], [1, 480]], [[0, 900], [0.3, 1250], [1, 900]], still(2500)], loud: [[0, 0], [0.12, 1], [0.5, 0.7], [1, 0]], breath: 0.22 });
      return chain(rate, [{ wave: one, at: 0 }, { wave: one, at: 0.23, gain: 0.85 }]);
    }
    case 'quack': {
      const one = sing(rate, { seconds: 0.16, pitch: [[0, 235], [0.3, 250], [1, 190]], mouth: [[[0, 520], [0.3, 760], [1, 600]], [[0, 1250], [0.3, 1650], [1, 1400]], still(2850)], loud: [[0, 0], [0.1, 1], [0.6, 0.8], [1, 0]], breath: 0.12 });
      return chain(rate, [{ wave: one, at: 0 }, { wave: one, at: 0.2, gain: 0.8 }]);
    }
    case 'ribbit': {
      const croak = (seconds: number, from: number, to: number, beat: number) =>
        sing(rate, { seconds, pitch: still(beat), mouth: [[[0, from], [1, to]], [[0, from * 1.9], [1, to * 1.9]], still(2600)], loud: [[0, 0], [0.15, 0.9], [0.7, 1], [1, 0]], above: 480 });
      return chain(rate, [{ wave: croak(0.15, 520, 700, 58), at: 0, gain: 0.8 }, { wave: croak(0.17, 700, 1050, 74), at: 0.18 }]);
    }
    case 'roar':
      return sing(rate, { seconds: 0.85, pitch: [[0, 84], [0.3, 112], [1, 70]], mouth: [[[0, 320], [0.35, 620], [1, 380]], [[0, 800], [0.35, 1150], [1, 820]], still(2300)], loud: [[0, 0], [0.2, 0.9], [0.5, 1], [1, 0]], breath: 0.3, shake: [24, 0.18], above: 210 });
    case 'honk': {
      const horn = (hz: number) => sing(rate, { seconds: 0.15, pitch: still(hz), mouth: [still(620), still(1450), still(2600)], loud: [[0, 0], [0.08, 1], [0.8, 0.9], [1, 0]], breath: 0.02 });
      return chain(rate, [0, 0.2].flatMap((at) => [{ wave: horn(392), at }, { wave: horn(494), at, gain: 0.8 }]));
    }
    case 'tweet':
      return chain(rate, [0, 0.09, 0.17, 0.3].map((at, i) => ({ wave: slide(rate, 0.075 + (i === 3 ? 0.06 : 0), [[0, 2100 + i * 190], [0.4, 3300 + i * 120], [1, 2500 + i * 90]], PLOP, 0.08), at, gain: 0.75 + 0.08 * i })));
    case 'boing': {
      const out = make(rate, 0.55);
      let phase = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / rate;
        phase += (190 + 170 * Math.exp(-t * 3) * Math.sin(TAU * (7 + t * 14) * t) + 120 * t) / rate;
        out[i] = (Math.sin(TAU * phase) + 0.35 * Math.sin(TAU * phase * 2) + 0.12 * Math.sin(TAU * phase * 3)) * Math.exp(-t * 5.5);
      }
      return finish(out, rate);
    }
    case 'bubble':
      return chain(rate, [0, 0.08, 0.15].map((at, i) => ({ wave: slide(rate, 0.09, [[0, 380 + i * 170], [1, 900 + i * 260]], PLOP), at })));
    case 'beep':
      return chain(rate, [0, 4, 7, 12].map((n, i) => ({ wave: sing(rate, { seconds: 0.075, pitch: still(440 * 2 ** (n / 12)), mouth: [still(900 + i * 250), still(1900 + i * 200), still(3000)], loud: [[0, 0], [0.1, 1], [0.8, 0.8], [1, 0]], breath: 0 }), at: i * 0.085 })));
    case 'ding': {
      return finish(mallet('glock', rate, 1318).wave.slice(0, Math.floor(rate * 0.9)), rate);
    }
    default:
      return slide(rate, 0.09, [[0, 520], [0.6, 1250], [1, 1400]], [[0, 0], [0.1, 1], [0.5, 0.6], [1, 0]], 0.1);
  }
}
