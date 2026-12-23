import { isMuted } from '@/lib/sound';
import type { Voice } from './catalog';

/**
 * Sounds of the saucer, all synthesised (nothing to download): the "zouip"
 * climbs a happy scale as things go up one after the other, animals answer,
 * and an original hopping tune gets a new instrument each time the saucer grows.
 */

const hz = (semi: number) => 440 * 2 ** ((semi - 9) / 12); // 0 = middle C
const PENTA = [0, 2, 4, 7, 9];
const scale = (n: number) => PENTA[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5);

// Four bars, original: chords as roots, a hopping melody in scale degrees (null = rest).
const ROOTS = [0, 9, 5, 7];
const TUNE: (number | null)[] = [4, null, 5, 7, null, 5, 4, null, 3, null, 4, 5, null, 2, 3, null, 5, null, 7, 8, null, 7, 5, 4, 6, 5, 3, null, 2, null, 3, null];

export class ZouipAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;
  private musicOn = false;
  private next = 0;
  private stepN = 0;
  private last = 0;
  /** Saucer level: more layers in the tune. */
  layers = 1;
  /** Someone is talking: the tune steps back. */
  private ducked = false;

  private ensure(): AudioContext | null {
    if (isMuted()) return null;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;
      // Many sounds at once stay soft: a gentle limiter at the end.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = 0.3;
      this.master.connect(comp);
      this.music = ctx.createGain();
      this.music.gain.value = 0.55;
      this.music.connect(this.master);
      const len = ctx.sampleRate;
      this.noise = ctx.createBuffer(1, len, len);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.ctx;
  }

  private tone(f: number, at: number, dur: number, type: OscillatorType, vol: number, to?: number, out: GainNode = this.master!) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur * 0.85);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.03);
  }

  private hiss(at: number, dur: number, from: number, to: number, vol: number, out: GainNode = this.master!) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + Math.min(0.02, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 0.5);
    s.stop(at + dur + 0.02);
  }

  /** The signature sound; `combo` climbs the scale, bigger things sound lower. */
  zouip(combo: number, cls: number) {
    const ctx = this.ensure();
    if (!ctx || ctx.currentTime - this.last < 0.035) return;
    const t = (this.last = ctx.currentTime);
    const n = hz(scale(Math.min(combo, 14)) + 12 - (cls - 1) * 2);
    this.tone(n * 0.6, t, 0.16, 'sine', 0.2, n * 1.5);
    this.tone(n * 1.5, t + 0.09, 0.22, 'triangle', 0.12);
  }

  voice(v: Voice) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + 0.05;
    const f = 1 + (Math.random() - 0.5) * 0.12;
    switch (v) {
      case 'moo':
        this.tone(150 * f, t, 0.75, 'sawtooth', 0.05, 112 * f);
        this.tone(300 * f, t, 0.7, 'triangle', 0.08, 220 * f);
        break;
      case 'quack':
        [0, 0.13].forEach((d) => this.tone(520 * f, t + d, 0.1, 'sawtooth', 0.05, 330 * f));
        break;
      case 'meow':
        this.tone(560 * f, t, 0.22, 'triangle', 0.12, 900 * f);
        this.tone(880 * f, t + 0.18, 0.3, 'triangle', 0.1, 480 * f);
        break;
      case 'woof':
        [0, 0.16].forEach((d) => this.tone(330 * f, t + d, 0.11, 'square', 0.05, 170 * f));
        break;
      case 'baa':
        for (let i = 0; i < 5; i++) this.tone((i % 2 ? 400 : 440) * f, t + i * 0.07, 0.09, 'sawtooth', 0.035);
        break;
      case 'ribbit':
        [0, 0.1].forEach((d, i) => this.tone((180 + i * 90) * f, t + d, 0.1, 'square', 0.05, (300 + i * 90) * f));
        break;
      case 'tweet':
        [0, 0.08, 0.16].forEach((d, i) => this.tone((1700 + i * 260) * f, t + d, 0.07, 'sine', 0.07, 2400 * f));
        break;
      case 'ding':
        this.tone(1318 * f, t, 0.6, 'sine', 0.1);
        this.tone(2637 * f, t, 0.35, 'sine', 0.04);
        break;
      case 'honk':
        [0, 0.17].forEach((d) => {
          this.tone(392 * f, t + d, 0.13, 'square', 0.04);
          this.tone(494 * f, t + d, 0.13, 'square', 0.04);
        });
        break;
      case 'boing':
        this.tone(170 * f, t, 0.3, 'sine', 0.16, 420 * f);
        break;
      case 'bubble':
        [0, 0.07, 0.14].forEach((d, i) => this.tone((420 + i * 160) * f, t + d, 0.08, 'sine', 0.1, (800 + i * 200) * f));
        break;
      case 'roar':
        this.tone(90 * f, t, 0.8, 'sawtooth', 0.06, 60 * f);
        this.hiss(t, 0.8, 200, 500, 0.1);
        break;
      case 'beep':
        [0, 4, 7].forEach((n, i) => this.tone(hz(24 + n) * f, t + i * 0.07, 0.07, 'square', 0.03));
        break;
      default:
        this.tone(760 * f, t, 0.07, 'sine', 0.08, 1300 * f);
    }
  }

  /** Rings climb a scale, one note each. */
  gate(left: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = 8 - left;
    this.tone(hz(12 + scale(n)), t, 0.4, 'triangle', 0.16);
    this.tone(hz(24 + scale(n)), t + 0.05, 0.5, 'sine', 0.09);
    this.hiss(t, 0.35, 900, 4500, 0.08);
  }
  star(count: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(hz(24 + scale(count % 10)), t, 0.45, 'sine', 0.12);
    this.tone(hz(36 + scale(count % 10)), t + 0.03, 0.3, 'sine', 0.04);
  }

  fx(k: 'sky' | 'toobig' | 'grow' | 'wish' | 'right' | 'wrong' | 'ready' | 'mega' | 'giant' | 'home' | 'land' | 'found' | 'gold') {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    switch (k) {
      case 'sky':
        // A long, wide rise.
        [0, 7, 12, 16, 19, 24, 28, 31].forEach((n, i) => this.tone(hz(n), t + i * 0.16, 1.6, 'triangle', 0.09));
        this.tone(55, t, 2.6, 'sine', 0.24, 220);
        this.hiss(t, 2.4, 200, 6000, 0.13);
        break;
      case 'toobig':
        this.tone(140, t, 0.28, 'sine', 0.14, 210);
        break;
      case 'grow':
        [0, 4, 7, 12, 16].forEach((n, i) => this.tone(hz(12 + n), t + i * 0.07, 0.45, 'triangle', 0.13));
        this.tone(80, t, 0.7, 'sine', 0.24, 260);
        this.hiss(t, 0.7, 300, 5000, 0.1);
        break;
      case 'wish':
        [7, 12].forEach((n, i) => this.tone(hz(12 + n), t + i * 0.12, 0.4, 'sine', 0.12));
        break;
      case 'right':
        [0, 4, 7, 12, 19, 24].forEach((n, i) => this.tone(hz(12 + n), t + i * 0.075, 0.6, 'triangle', 0.13));
        break;
      case 'wrong': // a soap bubble that pops, never a buzzer
        this.tone(900, t, 0.08, 'sine', 0.14, 1700);
        this.tone(420, t + 0.1, 0.2, 'sine', 0.08, 520);
        break;
      case 'ready':
        [12, 16, 19].forEach((n, i) => this.tone(hz(12 + n), t + i * 0.06, 0.3, 'square', 0.025));
        break;
      case 'mega':
        this.hiss(t, 1.1, 200, 6000, 0.2);
        this.tone(110, t, 1, 'sawtooth', 0.05, 880);
        this.tone(220, t, 1, 'triangle', 0.12, 1320);
        break;
      case 'giant':
        this.tone(55, t, 2.4, 'sine', 0.3, 220);
        this.tone(110, t, 2.4, 'triangle', 0.12, 660);
        this.hiss(t, 2.4, 150, 3000, 0.12);
        break;
      case 'home':
        [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((n, i) => this.tone(hz(n + 12), t + i * 0.13, 0.7, 'triangle', 0.12));
        [0, 4, 7].forEach((n) => this.tone(hz(n), t + 1.2, 2, 'triangle', 0.08));
        break;
      case 'land':
        this.tone(500 + Math.random() * 700, t, 0.07, 'sine', 0.06, 300);
        break;
      case 'found':
        [19, 24].forEach((n, i) => this.tone(hz(12 + n), t + 0.12 + i * 0.09, 0.35, 'sine', 0.07));
        break;
      case 'gold':
        for (let i = 0; i < 10; i++) this.tone(hz(24 + scale(i)), t + i * 0.055, 0.5, 'sine', 0.09);
        break;
    }
  }

  /* ───────────── Music ───────────── */

  startMusic() {
    this.musicOn = true;
    const ctx = this.ensure();
    if (!ctx || this.timer !== null) return;
    void ctx.resume();
    this.next = ctx.currentTime + 0.1;
    this.timer = window.setInterval(this.pump, 90);
  }

  private pump = () => {
    const ctx = this.ctx;
    if (!ctx || !this.musicOn || ctx.state !== 'running') return;
    if (isMuted()) return this.stopMusic();
    const eighth = 60 / 126 / 2;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.3) {
      this.tick(this.stepN++, this.next, eighth);
      this.next += eighth;
    }
  };

  private tick(n: number, at: number, e: number) {
    const m = this.music!;
    const root = ROOTS[Math.floor(n / 8) % 4];
    const i = n % 8;
    if (i % 4 === 0 || i === 3) this.tone(hz(root - 24), at, e * 1.6, 'triangle', 0.2, undefined, m);
    if (i % 2 === 1) [0, root === 9 ? 3 : 4, 7].forEach((c) => this.tone(hz(root + c), at, e * 0.7, 'triangle', 0.035, undefined, m));
    const d = TUNE[n % TUNE.length];
    if (d !== null && (this.layers >= 2 || n % 64 < 32)) this.tone(hz(12 + scale(d)), at, e * 1.5, 'sine', 0.1, undefined, m);
    if (this.layers >= 3) this.hiss(at, 0.04, 8000, 9000, i % 2 ? 0.05 : 0.025, m);
    if (this.layers >= 4 && i % 4 === 0) this.tone(130, at, 0.14, 'sine', 0.3, 48, m);
    if (this.layers >= 5 && i % 4 === 2) this.hiss(at, 0.12, 1800, 2200, 0.1, m);
    if (this.layers >= 6 && d !== null) this.tone(hz(24 + scale(d + 2)), at + e / 2, e * 0.5, 'square', 0.012, undefined, m);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  duck(on: boolean) {
    if (!this.ctx || !this.music || on === this.ducked) return;
    this.ducked = on;
    this.music.gain.setTargetAtTime(on ? 0.2 : 0.55, this.ctx.currentTime, 0.15);
  }

  setPaused(p: boolean) {
    if (p) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  dispose() {
    this.stopMusic();
    void this.ctx?.close();
    this.ctx = null;
  }
}
