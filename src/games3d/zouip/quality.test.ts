import { describe, expect, it } from 'vitest';
import { Pace, QUALITY } from './quality';

/** Runs a device for `seconds`: `fps(q)` = what it reaches at quality q. */
function run(fps: (q: number) => number, seconds = 12) {
  const pace = new Pace();
  let q = 0;
  let settled = 0;
  for (let t = 0; t < seconds; ) {
    const raw = 1 / fps(q);
    t += raw;
    const step = pace.tick(raw);
    if (!step) continue;
    q = Math.min(QUALITY.length - 1, Math.max(0, q + step));
    settled = t;
  }
  return { q, settled };
}

describe('quality of the picture', () => {
  it('the ladder only goes down', () => {
    QUALITY.forEach((q, i) => {
      if (!i) return;
      expect(q.ratio).toBeLessThan(QUALITY[i - 1].ratio);
      expect(q.lod).toBeGreaterThan(QUALITY[i - 1].lod);
      expect(q.effects).toBeLessThanOrEqual(QUALITY[i - 1].effects);
    });
  });
  it('a good device keeps everything, on 60 and 120 Hz screens', () => {
    expect(run(() => 60)).toEqual({ q: 0, settled: 0 });
    expect(run(() => 118).q).toBe(0);
    expect(run(() => 52).q).toBe(0);
  });
  it('a weak device settles in a few seconds', () => {
    const phone = run((q) => [24, 31, 41, 58, 60, 60][q]);
    expect(phone.q).toBe(3);
    expect(phone.settled).toBeLessThan(4.5);
    const old = run((q) => [8, 11, 15, 22, 34, 50][q]);
    expect(old.q).toBe(5);
    expect(old.settled).toBeLessThan(6);
  });
  it('a phone that saves its battery (30 images per second at most) stays beautiful', () => {
    expect(run(() => 30).q).toBe(0);
    expect(run((q) => (q < 1 ? 20 : 30)).q).toBeLessThanOrEqual(2);
  });
  it('a pause is not a slow image', () => {
    const pace = new Pace();
    for (let i = 0; i < 200; i++) expect(pace.tick(i % 20 === 19 ? 2 : 1 / 60)).toBe(0);
  });
});
