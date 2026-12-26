import { describe, expect, it } from 'vitest';
import { WORLDS } from '../catalog';
import { TUNES, barsOf, chord, degree, under } from './tunes';
import { blown, cry, drum, mallet, pad, pluck, type Cry, type Drum, type Wave } from './waves';

const RATE = 44100;
const rms = (w: Wave) => Math.sqrt(w.reduce((n, v) => n + v * v, 0) / w.length);

/** Pitch of a wave, from the distance at which it looks most like itself. */
function pitch(w: Wave, low: number, high: number): number {
  const from = Math.floor(RATE * 0.05);
  const n = Math.min(4096, w.length - from - Math.ceil(RATE / low));
  const like = (lag: number) => {
    let a = 0;
    let b = 1e-9;
    let c = 1e-9;
    for (let i = from; i < from + n; i++) {
      a += w[i] * w[i + lag];
      b += w[i] ** 2;
      c += w[i + lag] ** 2;
    }
    return a / Math.sqrt(b * c);
  };
  let best = 0;
  let top = -1;
  for (let lag = Math.floor(RATE / high); lag <= Math.ceil(RATE / low); lag++) {
    const v = like(lag);
    if (v > top + 0.002) [top, best] = [v, lag];
  }
  // Between two samples: the top of a parabola.
  const [a, b, c] = [like(best - 1), top, like(best + 1)];
  return RATE / (best + (a - c) / (2 * (a - 2 * b + c)));
}

describe('instruments and animals', () => {
  it('every wave is clean: finite, not clipped, no offset, no click at its ends', () => {
    const all: [string, Wave][] = [
      ...(['marimba', 'steel', 'glock', 'box', 'bass'] as const).map((k): [string, Wave] => [k, mallet(k, RATE, k === 'bass' ? 80 : 440).wave]),
      ['pluck', pluck(RATE, 262).wave],
      ['whistle', blown(RATE, 440, 0.12).wave],
      ['horn', blown(RATE, 330, 0.62).wave],
      ['strings', pad(RATE, 262).wave],
      ...(['kick', 'snare', 'clap', 'hat', 'shaker', 'jingle', 'conga', 'wood', 'tom'] as Drum[]).map((d): [string, Wave] => [d, drum(d, RATE)]),
      ...[...new Set(WORLDS.flatMap((w) => w.items.map((i) => i.voice)))].map((c): [string, Wave] => [c, cry(c as Cry, RATE)]),
    ];
    for (const [name, w] of all) {
      const peak = w.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(w.every(Number.isFinite), name).toBe(true);
      expect(peak, name).toBeGreaterThan(0.5);
      expect(peak, name).toBeLessThanOrEqual(1);
      expect(Math.abs(w.reduce((n, v) => n + v, 0) / w.length), name).toBeLessThan(0.02);
      expect(rms(w), name).toBeGreaterThan(0.01);
      expect(Math.abs(w[0]), name).toBeLessThan(0.05);
      expect(Math.abs(w[w.length - 1]), name).toBeLessThan(0.02);
      expect(w.length / RATE, name).toBeLessThan(4);
    }
  });
  it('the instruments are in tune (less than a twelfth of a semitone off)', () => {
    const cents = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b));
    for (const f of [262, 370, 523]) {
      for (const [name, t] of [['pluck', pluck(RATE, f, 0.75)], ['nylon', pluck(RATE, f, 0.3)], ['marimba', mallet('marimba', RATE, f)], ['box', mallet('box', RATE, f)], ['horn', blown(RATE, f, 0.62)]] as const)
        expect(cents(pitch(t.wave, f * 0.75, f * 1.4), t.root), `${name} ${f}`).toBeLessThan(8);
    }
  });
});

describe('the five tunes', () => {
  it.each(WORLDS.map((w) => w.id))('%s: bars are full, and strong beats belong to the chord', (id) => {
    const t = TUNES[id];
    const bars = barsOf(t);
    expect(bars).toHaveLength(32);
    let strong = 0;
    let good = 0;
    for (const { chords, notes } of bars) {
      expect(notes).toHaveLength(t.bar);
      for (const [i, half] of [[0, 0], [t.bar === 8 ? 4 : 0, 1]] as const) {
        const n = notes[i];
        if (n === null || (i === 0 && half === 1)) continue;
        strong++;
        if (chords[half].some((c) => (((n - c) % 12) + 12) % 12 === 0)) good++;
      }
      for (const n of notes) if (n !== null) expect(n > -13 && n < 25, `${id}: ${n}`).toBe(true);
    }
    expect(good / strong, `${good} of ${strong}`).toBe(1);
    expect(t.bass.split(' ')).toHaveLength(t.bar);
    expect(t.strum.split(' ')).toHaveLength(t.bar);
    for (const line of Object.values(t.drums)) expect(line).toHaveLength(t.bar * 2);
    // It ends at home.
    expect(((bars[31].notes.find((n) => n !== null)! % 12) + 12) % 12).toBe(id === 'ville' ? 4 : 0);
  });
  it('reads chords and notes', () => {
    expect(chord('6m')).toEqual([9, 12, 16]);
    expect(chord('57')).toEqual([7, 11, 14, 17]);
    expect([degree('1'), degree("3'"), degree('6,'), degree('.')]).toEqual([0, 16, -3, null]);
    expect(under(12, [0, 4, 7])).toBe(7);
  });
});
