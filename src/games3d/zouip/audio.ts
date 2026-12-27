import type { SoundGate } from '../kit/sound-gate';
import type { WorldId } from './catalog';
import { TUNES, barsOf, under, type Bar, type Instrument, type Tune } from './sound/tunes';
import { blown, cry, drum, mallet, pad, pluck, type Cry, type Drum, type Tone } from './sound/waves';

/**
 * Sounds of the saucer, all synthesised (nothing to download): the "zouip"
 * climbs a happy scale as things go up one after the other, animals answer
 * with a voice of their own, and each world has its tune, whose band grows
 * with the saucer (`sound/`).
 */

const hz = (semi: number) => 261.626 * 2 ** (semi / 12); // 0 = middle C
const PENTA = [0, 2, 4, 7, 9];
const scale = (n: number) => PENTA[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5);

export type Mood = 'day' | 'night' | 'home';
export type Effect = 'sky' | 'toobig' | 'grow' | 'wish' | 'right' | 'wrong' | 'ready' | 'mega' | 'giant' | 'home' | 'land' | 'found' | 'gold';

/** Pitches (semitones from middle C) at which each instrument is worked out; the notes between are played faster or slower. */
const ROOTS: Record<Instrument, readonly number[]> = {
  pluck: [0, 6, 12],
  nylon: [-5, 1, 7],
  marimba: [2, 9, 16, 23],
  steel: [7, 14, 21, 28],
  glock: [14, 21, 28, 35],
  box: [9, 16, 23, 30],
  whistle: [9, 16, 23, 30],
  horn: [2, 9, 16],
  strings: [-3, 4, 11],
  bass: [-22, -15],
};

const tone = (i: Instrument, rate: number, f: number): Tone =>
  i === 'pluck' ? pluck(rate, f, 0.75) : i === 'nylon' ? pluck(rate, f, 0.3, 1.1) : i === 'whistle' ? blown(rate, f, 0.12, 1.8) : i === 'horn' ? blown(rate, f, 0.62) : i === 'strings' ? pad(rate, f) : mallet(i, rate, f);

/** Loudness of each instrument in the band, balanced on measures: the bass must be heard on a phone, the saucer above everything. */
const LEVEL: Record<Instrument, number> = { pluck: 0.2, nylon: 0.18, marimba: 0.4, steel: 0.3, glock: 0.2, box: 0.34, whistle: 0.24, horn: 0.2, strings: 0.12, bass: 0.3 };
const BEAT: Record<Drum, number> = { kick: 0.36, snare: 0.22, clap: 0.22, hat: 0.2, shaker: 0.2, jingle: 0.22, conga: 0.2, wood: 0.16, tom: 0.2 };
/** From which size of the saucer each drum joins in. */
const JOINS: Record<Drum, number> = { shaker: 2, hat: 2, jingle: 2, kick: 3, wood: 4, conga: 4, snare: 4, clap: 4, tom: 5 };

interface Desk {
  ctx: AudioContext;
  master: GainNode;
  fx: GainNode;
  music: GainNode;
  /** A bright little room. */
  room: GainNode;
}

export class ZouipAudio {
  private desk: Desk | null = null;
  private buffers = new Map<string, { buffer: AudioBuffer; root: number }>();
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;
  private musicOn = false;
  private next = 0;
  private step = 0;
  private last = 0;
  private lastCry = 0;
  private readonly tune: Tune;
  private readonly bars: Bar[];
  /** Saucer level: more players in the band. */
  layers = 1;
  mood: Mood = 'day';
  /** Someone is talking: the band steps back. */
  private ducked = false;

  constructor(private sound: SoundGate, world: WorldId) {
    this.tune = TUNES[world];
    this.bars = barsOf(this.tune);
  }

  /* ───────────── The desk ───────────── */

  /** Null when nothing can be heard (muted, or the phone keeps the sound asleep): then nothing is played at all. */
  private open(): Desk | null {
    const ctx = this.sound.live();
    if (!ctx) return null;
    if (this.desk?.ctx === ctx) return this.desk;
    this.desk?.master.disconnect();
    const gain = (v: number, to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    // Many sounds at once stay soft: a gentle limiter at the end.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.knee.value = 10;
    limit.ratio.value = 8;
    limit.attack.value = 0.004;
    limit.release.value = 0.18;
    limit.connect(ctx.destination);
    const master = gain(0.62, limit);
    const echo = ctx.createConvolver();
    echo.buffer = this.roomShape(ctx);
    echo.connect(master);
    this.desk = { ctx, master, fx: gain(0.85, master), music: gain(this.ducked ? 0.2 : 0.52, master), room: gain(0.5, echo) };
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.desk;
  }

  /** How a small bright room answers: noise that dies in a second, darker and darker. */
  private roomShape(ctx: AudioContext): AudioBuffer {
    const n = Math.floor(ctx.sampleRate * 1.1);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const q = i / n;
        low += (Math.random() * 2 - 1 - low) * (0.75 - 0.6 * q);
        d[i] = i < ctx.sampleRate * 0.008 ? 0 : low * Math.exp(-6.5 * q) * 0.6;
      }
    }
    return b;
  }

  private keep(name: string, make: (rate: number) => Tone): { buffer: AudioBuffer; root: number } | null {
    const hit = this.buffers.get(name);
    if (hit) return hit;
    const ctx = this.desk?.ctx ?? this.sound.live();
    if (!ctx) return null;
    const { wave, root } = make(ctx.sampleRate);
    const buffer = ctx.createBuffer(1, wave.length, ctx.sampleRate);
    buffer.getChannelData(0).set(wave);
    const made = { buffer, root };
    this.buffers.set(name, made);
    return made;
  }

  /** Every wave this world needs, one by one: the page can breathe between two of them. */
  *prepare(cries: Iterable<Cry>): Generator<void> {
    const t = this.tune;
    for (const i of new Set<Instrument>([t.lead, t.night, t.comp, 'bass', 'strings', 'glock']))
      for (const r of ROOTS[i]) {
        this.keep(`${i}${r}`, (rate) => tone(i, rate, hz(r)));
        yield;
      }
    for (const d of Object.keys(t.drums) as Drum[]) {
      this.keep(d, (rate) => ({ wave: drum(d, rate), root: 1 }));
      yield;
    }
    for (const c of new Set(cries)) {
      this.keep(`cry-${c}`, (rate) => ({ wave: cry(c, rate), root: 1 }));
      yield;
    }
  }

  /* ───────────── Playing ───────────── */

  private play(name: string, make: (rate: number) => Tone, at: number, speed: number, vol: number, out: AudioNode, dur = 0, room = 0) {
    const w = this.keep(name, make);
    if (!w || !this.desk) return;
    const { ctx } = this.desk;
    const s = ctx.createBufferSource();
    s.buffer = w.buffer;
    s.playbackRate.value = speed;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    s.start(at);
    if (dur) {
      g.gain.setValueAtTime(vol, at + dur);
      g.gain.exponentialRampToValueAtTime(0.0006, at + dur + 0.14);
      s.stop(at + dur + 0.16);
    }
    s.connect(g).connect(out);
    if (room) {
      const send = ctx.createGain();
      send.gain.value = room;
      g.connect(send).connect(this.desk.room);
    }
  }

  private note(i: Instrument, semi: number, at: number, dur: number, vol: number, out: AudioNode, room = 0) {
    const r = ROOTS[i].reduce((a, b) => (Math.abs(b - semi) < Math.abs(a - semi) ? b : a));
    const w = this.keep(`${i}${r}`, (rate) => tone(i, rate, hz(r)));
    if (w) this.play(`${i}${r}`, () => ({ wave: new Float32Array(0), root: 1 }), at, hz(semi) / w.root, vol * LEVEL[i], out, dur, room);
  }

  /** A simple tone that can slide. */
  private beep(f: number, at: number, dur: number, type: OscillatorType, vol: number, to?: number, room = 0) {
    const { ctx, fx, room: r } = this.desk!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur * 0.85);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    o.connect(g).connect(fx);
    if (room) {
      const send = ctx.createGain();
      send.gain.value = room;
      g.connect(send).connect(r);
    }
    o.start(at);
    o.stop(at + dur + 0.03);
  }

  private hiss(at: number, dur: number, from: number, to: number, vol: number, room = 0.3) {
    const { ctx, fx, room: r } = this.desk!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + Math.min(0.06, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    s.connect(f).connect(g).connect(fx);
    const send = ctx.createGain();
    send.gain.value = room;
    g.connect(send).connect(r);
    s.start(at, Math.random() * 0.5);
    s.stop(at + dur + 0.02);
  }

  /** Little runs of notes in the key of the world, so that everything sounds together. */
  private run(i: Instrument, notes: readonly number[], at: number, gap: number, vol: number, room = 0.35) {
    const { fx } = this.desk!;
    notes.forEach((n, k) => this.note(i, this.key + n, at + k * gap, 0, vol, fx, room));
  }
  private get key() {
    return this.tune.key + (this.mood === 'home' ? 2 : 0);
  }

  /** The signature sound; `combo` climbs the scale, bigger things sound lower. */
  zouip(combo: number, cls: number) {
    const d = this.open();
    if (!d || d.ctx.currentTime - this.last < 0.035) return;
    const t = (this.last = d.ctx.currentTime);
    const n = hz(this.key + scale(Math.min(combo, 14)) + 12 - Math.min(12, (cls - 1) * 2));
    this.beep(n * 0.6, t, 0.17, 'sine', 0.42, n * 1.5);
    this.beep(n * 1.5, t + 0.09, 0.24, 'triangle', 0.26, undefined, 0.25);
  }

  /** The voice of a thing: bigger ones speak lower. */
  voice(v: Cry, cls = 3) {
    const d = this.open();
    if (!d || d.ctx.currentTime - this.lastCry < 0.09) return;
    this.lastCry = d.ctx.currentTime;
    const speed = (1.16 - Math.min(0.42, cls * 0.05)) * (0.94 + Math.random() * 0.12);
    this.play(`cry-${v}`, (rate) => ({ wave: cry(v, rate), root: 1 }), d.ctx.currentTime + 0.05, speed, 0.38, d.fx, 0, 0.18);
  }

  /** Rings climb a scale, one note each. */
  gate(left: number) {
    const d = this.open();
    if (!d) return;
    const t = d.ctx.currentTime;
    this.run('glock', [12 + scale(8 - left), 24 + scale(8 - left)], t, 0.05, 1.5);
    this.hiss(t, 0.35, 900, 4500, 0.08);
  }
  star(count: number) {
    const d = this.open();
    if (d) this.run('glock', [24 + scale(count % 10)], d.ctx.currentTime, 0, 1.3);
  }

  fx(k: Effect) {
    const d = this.open();
    if (!d) return;
    const t = d.ctx.currentTime;
    switch (k) {
      case 'sky':
        // A long, wide rise.
        this.run('glock', [12, 16, 19, 24, 28, 31, 36, 40], t, 0.16, 1.2, 0.8);
        this.run('strings', [0, 4, 7, 12], t, 0.12, 3, 0.8);
        this.beep(55, t, 2.6, 'sine', 0.24, 220);
        this.hiss(t, 2.4, 200, 6000, 0.13, 0.6);
        break;
      case 'toobig':
        this.beep(170, t, 0.3, 'triangle', 0.34, 255);
        break;
      case 'grow':
        this.run('marimba', [12, 16, 19, 24, 28], t, 0.07, 0.9);
        this.run('glock', [28, 31, 36], t + 0.3, 0.07, 0.9, 0.6);
        this.beep(80, t, 0.7, 'sine', 0.24, 260);
        this.hiss(t, 0.7, 300, 5000, 0.1);
        break;
      case 'wish':
        this.run('glock', [19, 24], t, 0.12, 1.2, 0.5);
        break;
      case 'right':
        this.run('marimba', [12, 16, 19, 24], t, 0.075, 0.9);
        this.run('glock', [24, 28, 31, 36], t + 0.2, 0.075, 1.1, 0.6);
        break;
      case 'wrong': // a soap bubble that pops, never a buzzer
        this.beep(900, t, 0.09, 'sine', 0.3, 1700);
        this.beep(420, t + 0.1, 0.22, 'sine', 0.2, 520, 0.3);
        break;
      case 'ready':
        this.run('glock', [24, 28, 31], t, 0.06, 0.8);
        break;
      case 'mega':
        this.hiss(t, 1.1, 200, 6000, 0.34, 0.5);
        this.beep(110, t, 1, 'sawtooth', 0.1, 880);
        this.beep(220, t, 1, 'triangle', 0.26, 1320, 0.4);
        this.run('glock', [12, 16, 19, 24, 28, 31, 36], t + 0.15, 0.09, 0.7, 0.5);
        break;
      case 'giant':
        this.beep(55, t, 2.4, 'sine', 0.3, 220);
        this.beep(110, t, 2.4, 'triangle', 0.12, 660, 0.4);
        this.hiss(t, 2.4, 150, 3000, 0.12, 0.6);
        break;
      case 'home':
        this.run('marimba', [12, 16, 19, 24, 19, 24, 28, 31, 36], t, 0.13, 0.9, 0.5);
        this.run('strings', [0, 4, 7, 12], t + 1, 0.02, 3.4, 0.6);
        break;
      case 'land':
        this.beep(500 + Math.random() * 700, t, 0.07, 'sine', 0.06, 300);
        break;
      case 'found':
        this.run('glock', [31, 36], t + 0.12, 0.09, 0.8, 0.5);
        break;
      case 'gold':
        this.run('glock', Array.from({ length: 10 }, (_, i) => 24 + scale(i)), t, 0.055, 1, 0.7);
        break;
    }
  }

  /* ───────────── Music ───────────── */

  startMusic() {
    this.musicOn = true;
    if (this.timer === null) this.timer = window.setInterval(this.pump, 90);
  }

  private pump = () => {
    if (!this.musicOn) return;
    const d = this.open();
    if (!d) return;
    const now = d.ctx.currentTime;
    if (this.next < now) this.next = now + 0.08;
    while (this.next < now + 0.32) {
      const eighth = 60 / (this.tune.bpm * (this.mood === 'night' ? 0.92 : 1)) / 2;
      this.sixteenth(d, this.step++, this.next, eighth);
      this.next += eighth / 2;
    }
  };

  /** One sixteenth of the tune. */
  private sixteenth(d: Desk, n: number, at0: number, e: number) {
    const { tune, bars, layers, mood } = this;
    const long = tune.bar * 2;
    const bar = Math.floor(n / long);
    const s = n % long;
    const { chords, notes } = bars[bar % bars.length];
    const chord = chords[s < long / 2 ? 0 : 1];
    const soon = bars[(bar + 1) % bars.length].chords[0][0];
    // The off-beats come a little late.
    const at = at0 + (s % 4 >= 2 ? tune.swing * e : 0);
    const { key } = this;
    const out = d.music;
    const night = mood === 'night';
    const full = mood === 'home' || layers >= 6;
    // Every other time round, the last part goes up an octave.
    const high = !night && full && bar % 64 >= 56 ? 12 : 0;
    if (s % 2 === 0) {
      const i = s / 2;
      const note = notes[i];
      if (note !== null) {
        const rest = notes.slice(i + 1).findIndex((x) => x !== null);
        const len = (rest < 0 ? tune.bar - i : rest + 1) * e;
        const lead = night || (layers < 2 && bar % 16 < 8) ? tune.night : tune.lead;
        // Bells sing an octave above; a whistle up there would be shrill.
        const up = lead === 'glock' ? 12 : 0;
        const loud = (s % 4 === 0 ? 1 : 0.86) * (night ? 0.85 : 1);
        this.note(lead, key + 12 + note + up + high, at, Math.min(len, e * 3), loud, out, night ? 0.5 : 0.22);
        if (full && !night) this.note(tune.lead, key + 12 + under(note, chord), at, Math.min(len, e * 3), loud * 0.5, out, 0.2);
      }
      const b = tune.bass.split(' ')[i];
      if (b !== '.' && (!night || i === 0)) {
        const root = chord[0];
        const semi = b === '1' ? root : b === '3' ? chord[1] : b === '5' ? chord[2] : b === '8' ? root + 12 : soon - 1;
        const low = key + semi - 24;
        this.note('bass', low > -13 ? low - 12 : low, at, e * (night ? 5 : 1.7), night ? 0.7 : 1, out);
      }
      if (tune.strum.split(' ')[i] === 'x' && !night)
        chord.forEach((c, k) => {
          const semi = key + (c > 7 ? c - 12 : c) + (tune.comp === 'marimba' ? 12 : 0);
          // A strum, not a block.
          this.note(tune.comp, semi, at + k * 0.012, e * 1.2, (i % 4 === 2 ? 1 : 0.8) * (tune.comp === 'marimba' ? 0.4 : 1), out, 0.12);
        });
      // Little bells run along the chord.
      if ((full && !night) || (night && layers >= 9)) this.note('glock', key + 24 + chord[[0, 2, 1, 2][i % 4]], at, 0, night ? 0.35 : 0.3, out, 0.5);
    }
    // Strings hold the chord at night, and in the last sizes.
    if ((night || layers >= 7) && (s === 0 || (s === long / 2 && chords[0] !== chords[1] && chords[0][0] !== chords[1][0])))
      chord.slice(0, 3).forEach((c) => this.note('strings', key + (c > 7 ? c - 12 : c), at, e * tune.bar * 0.96, night ? 1.25 : 0.8, out, 0.4));
    for (const [name, line] of Object.entries(tune.drums) as [Drum, string][]) {
      if (line[s] !== 'x' || layers < JOINS[name]) continue;
      if (night && name !== 'kick' && name !== 'jingle' && name !== 'shaker') continue;
      const accent = s % 8 === 0 ? 1 : s % 4 === 0 ? 0.85 : 0.65;
      this.play(name, (rate) => ({ wave: drum(name, rate), root: 1 }), at, 1, BEAT[name] * accent * (night ? 0.5 : 1), out, 0, name === 'kick' ? 0 : 0.1);
    }
    // A small roll to open each part.
    if (!night && layers >= 4 && bar % 8 === 7 && s >= long - 4) this.play('tom', (rate) => ({ wave: drum('tom', rate), root: 1 }), at, 1.3 - (s - long + 4) * 0.12, 0.16, out, 0, 0.15);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  duck(on: boolean) {
    this.ducked = on;
    if (this.desk) this.desk.music.gain.setTargetAtTime(on ? 0.2 : 0.52, this.desk.ctx.currentTime, 0.15);
  }

  setPaused(p: boolean) {
    this.sound.sleep(p);
  }

  dispose() {
    this.stopMusic();
    const d = this.desk;
    this.desk = null;
    if (!d) return;
    // A short fade, then silence: the context itself is kept for the next flight.
    try {
      d.master.gain.setTargetAtTime(0, d.ctx.currentTime, 0.05);
      window.setTimeout(() => d.master.disconnect(), 400);
    } catch {
      d.master.disconnect();
    }
  }
}
