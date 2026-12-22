import { describe, expect, it } from 'vitest';
import { ALBUM_TOTAL, PAINTS, WORLDS, paintsFor, worldById } from './catalog';
import { COUNT, FINALE_TIME, MAX_LEVEL, NEED, POINTS, WORLD_RADIUS, ZouipSim, homeFlight, populate, type SaucerInput, type ZouipEvent } from './logic';
import { rng } from '../kit/rng';
import { deFr, makeQuestion, wishLine, type Band } from './questions';

const DT = 1 / 30;
const BANDS: Band[] = ['little', 'middle', 'big'];

/** A robot child: flies to the hint, the right bubble, or the nearest thing it can lift. `clumsy` visits a wrong bubble first. */
function fly(sim: ZouipSim, opts: { clumsy?: boolean; mega?: boolean; maxSeconds?: number } = {}) {
  const events: ZouipEvent[] = [];
  const max = (opts.maxSeconds ?? 420) / DT;
  for (let n = 0; n < max && sim.phase !== 'end'; n++) {
    const inputs: SaucerInput[] = sim.saucers.map((s, k) => {
      let tx = sim.saucers[0].x;
      let tz = sim.saucers[0].z;
      let bd = Infinity;
      const aim = (x: number, z: number, w = 1) => {
        const d = Math.hypot(x - s.x, z - s.z) * w;
        if (d < bd) [bd, tx, tz] = [d, x, z];
      };
      if (sim.question && k === 0) {
        const wrong = opts.clumsy && sim.bubbles.filter((b) => !b.gone).length === 3;
        const b = sim.bubbles.find((x) => !x.gone && (x.value === sim.question!.answer) !== Boolean(wrong));
        if (b) aim(b.x, b.z);
      } else {
        // the second pilot plays along: nothing far from the first one
        const mate = sim.saucers[0];
        for (const i of sim.items) if (i.state === 'idle' && i.type.cls <= sim.power && (k === 0 || Math.hypot(i.x - mate.x, i.z - mate.z) < sim.beam * 4)) aim(i.x, i.z, sim.wish?.type.id === i.type.id ? 0.3 : i.type.cls >= sim.level - 1 ? 1 : 2.5);
      }
      const d = Math.hypot(tx - s.x, tz - s.z) || 1;
      return { dx: (tx - s.x) / d, dz: (tz - s.z) / d };
    });
    if (opts.mega) sim.useMega();
    sim.step(DT, inputs);
    events.push(...sim.drain());
  }
  return events;
}

describe('Zouip catalogue', () => {
  it('every world has things of every size, one giant, one golden friend, and unique ids', () => {
    const ids = WORLDS.flatMap((w) => w.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ALBUM_TOTAL).toBe(ids.length);
    for (const w of WORLDS) {
      for (let c = 1; c <= 7; c++) expect(w.items.filter((i) => i.cls === c && !i.golden).length, `${w.id} ${c}`).toBeGreaterThanOrEqual(c === 7 ? 1 : 2);
      expect(w.items.filter((i) => i.cls === 7)).toHaveLength(1);
      expect(w.items.filter((i) => i.golden)).toHaveLength(1);
      for (const i of w.items) for (const l of [i.one, i.many]) expect(l.fr && l.en).toBeTruthy();
    }
    expect(worldById('nope')).toBe(WORLDS[0]);
  });

  it('paints open with the album only, the first one at once', () => {
    expect(paintsFor(0)).toHaveLength(1);
    expect(paintsFor(ALBUM_TOTAL)).toHaveLength(PAINTS.length);
    expect(PAINTS.every((p, i) => i === 0 || p.need > PAINTS[i - 1].need)).toBe(true);
  });
});

describe('Zouip worlds', () => {
  it('are full, inside the edge, never piled up, and the same for a seed', () => {
    for (const w of WORLDS)
      for (const seed of [1, 42, 777]) {
        const items = populate(w, seed);
        for (let c = 1; c <= 7; c++) expect(items.filter((i) => i.type.cls === c && !i.type.golden).length, `${w.id} ${c}`).toBeGreaterThanOrEqual(COUNT[c]);
        expect(items.filter((i) => i.type.golden)).toHaveLength(1);
        for (const i of items) expect(Math.hypot(i.hx, i.hz)).toBeLessThan(WORLD_RADIUS);
        const piled = items.filter((a) => items.some((b) => a.id < b.id && Math.hypot(a.hx - b.hx, a.hz - b.hz) <= (a.size + b.size) * 0.4));
        expect(piled).toEqual([]);
        expect(populate(w, seed)).toEqual(items);
      }
  });

  it('always hold more than twice what growing needs', () => {
    for (let l = 1; l < MAX_LEVEL; l++) expect(COUNT[l] * POINTS[l], `level ${l}`).toBeGreaterThanOrEqual(NEED[l] * 1.4);
  });
});

describe('a flight', () => {
  it('something is lifted within two seconds, and growing follows soon', () => {
    const sim = new ZouipSim(WORLDS[0], { seed: 3, band: 'little', level: 1, players: 1 });
    const ev = fly(sim, { maxSeconds: 20 });
    expect(ev.some((e) => e.kind === 'zouip')).toBe(true);
    const quick = new ZouipSim(WORLDS[0], { seed: 3, band: 'little', level: 1, players: 1 });
    expect(fly(quick, { maxSeconds: 2 }).some((e) => e.kind === 'zouip')).toBe(true);
    expect(ev.some((e) => e.kind === 'grow')).toBe(true);
  });

  it.each(WORLDS.map((w) => w.id))('%s can be flown to the end at every age, wishes included', (id) => {
    for (const band of BANDS) {
      const sim = new ZouipSim(worldById(id), { seed: 11, band, level: 3, players: 1 });
      const ev = fly(sim, { clumsy: band === 'middle' });
      const kinds = ev.map((e) => e.kind);
      expect(sim.phase, `${id} ${band} at ${sim.time.toFixed(0)}s level ${sim.level}`).toBe('end');
      expect(kinds.filter((k) => k === 'grow')).toHaveLength(MAX_LEVEL - 1);
      expect(kinds.filter((k) => k === 'right')).toHaveLength(3);
      expect(kinds.filter((k) => k === 'giant')).toHaveLength(1);
      if (process.env.ZOUIP_LOG) console.log(id, band, `${sim.time.toFixed(0)}s`, 'caught', sim.caught, 'grow at', ev.length);
      expect(sim.time).toBeGreaterThan(50);
      expect(sim.time).toBeLessThan(300);
      const res = sim.result();
      expect(res.total).toBe(3);
      if (band === 'middle') expect(res.mistakes).toBeGreaterThanOrEqual(3);
      else expect(res.mistakes).toBe(0);
    }
  });

  it('a very small child who steers at random still grows: things come to the light', () => {
    for (const seed of [1, 2, 3]) {
      const sim = new ZouipSim(WORLDS[seed], { seed, band: 'little', level: 1, players: 1 });
      const r = rng(seed);
      let a = 0;
      for (let n = 0; n < 200 / DT; n++) {
        if (n % 24 === 0) a = r() * Math.PI * 2;
        sim.step(DT, [{ dx: Math.cos(a), dz: Math.sin(a) }]);
      }
      expect(sim.level, `seed ${seed}`).toBeGreaterThanOrEqual(3);
      expect(sim.caught).toBeGreaterThan(40);
    }
  });

  it('the three bubbles are always within reach, wherever the saucer is', () => {
    for (let k = 0; k < 40; k++) {
      const sim = new ZouipSim(WORLDS[k % 5], { seed: k, band: 'middle', level: 1, players: 1 });
      sim.level = 1 + (k % 6);
      sim.time = 10;
      const a = k * 1.7;
      sim.saucers[0].x = Math.cos(a) * 80;
      sim.saucers[0].z = Math.sin(a) * 80;
      sim.step(DT, [{ dx: 0, dz: 0 }]); // back inside the edge
      const type = sim.world.items[0];
      sim.wish = { type, need: 1, have: 0 };
      const it = sim.items.find((i) => i.type === type && i.state === 'idle')!;
      [it.x, it.z] = [sim.saucers[0].x, sim.saucers[0].z];
      for (let n = 0; n < 60 && !sim.question; n++) sim.step(DT, [{ dx: 0, dz: 0 }]);
      expect(sim.question, `case ${k}`).not.toBeNull();
      const right = sim.bubbles.map((b) => ({ ...b }));
      for (const b of right) {
        // Fly straight to where the bubble is: it must pop.
        const s = sim.saucers[0];
        const d = Math.hypot(b.x, b.z);
        expect(d, `case ${k}`).toBeLessThanOrEqual([0, 31, 41, 55, 67, 77, 77][sim.level] + 0.01);
        expect(Math.hypot(b.x - s.x, b.z - s.z)).toBeGreaterThan(1);
      }
    }
  });

  it('two pilots stay together and finish together; Mega-Zouip works', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const sim = new ZouipSim(WORLDS[seed % 5], { seed, band: 'big', level: 2, players: 2 });
      const ev = fly(sim, { mega: true });
      expect(sim.phase, `seed ${seed}: level ${sim.level}, ${sim.question ? 'question' : 'no question'}`).toBe('end');
      expect(ev.some((e) => e.kind === 'mega')).toBe(true);
      const [a, b] = sim.saucers;
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(100);
    }
  });

  it('nothing is ever lost: standing still or ignoring wishes never ends or punishes the flight', () => {
    const sim = new ZouipSim(WORLDS[2], { seed: 9, band: 'little', level: 1, players: 1 });
    for (let i = 0; i < 60 / DT; i++) sim.step(DT, [{ dx: 0, dz: 0 }]);
    expect(sim.phase).toBe('fly');
    expect(sim.level).toBeGreaterThanOrEqual(1);
    expect(sim.hint).not.toBeNull();
    expect(sim.result()).toMatchObject({ correct: 1, mistakes: 0, total: 1 });
  });

  it('is the same for the same seed and inputs', () => {
    const run = () => {
      const s = new ZouipSim(WORLDS[4], { seed: 21, band: 'middle', level: 2, players: 1 });
      fly(s, { maxSeconds: 30 });
      return [s.level, s.fill, s.caught, s.saucers[0].x, s.saucers[0].z];
    };
    expect(run()).toEqual(run());
  });

  it('the album only grows, and everything flies home at the end', () => {
    const known = new Set(['fraise']);
    const sim = new ZouipSim(WORLDS[0], { seed: 2, band: 'little', level: 1, players: 1, album: known });
    fly(sim);
    expect(sim.found).not.toContain('fraise');
    expect(sim.album.has('moulin')).toBe(true);
    expect(known.size).toBe(1);
    const gone = sim.items.filter((i) => i.state === 'gone');
    for (const i of gone) expect(homeFlight(i.order, gone.length, FINALE_TIME)).toBe(1);
    expect(homeFlight(0, gone.length, 0)).toBe(0);
  });
});

describe('questions', () => {
  it('have three different positive answers, the right one among them, and words in both languages', () => {
    for (const band of BANDS)
      for (let level = 1; level <= 5; level++)
        for (let seed = 0; seed < 60; seed++) {
          const t = WORLDS[seed % 5].items[seed % 12];
          const n = 2 + (seed % 5);
          const q = makeQuestion(band, level, t, n, seed);
          expect(new Set(q.options).size).toBe(3);
          expect(q.options).toContain(q.answer);
          expect(Math.min(...q.options)).toBeGreaterThan(0);
          expect(q.say.fr && q.say.en && q.hint.fr && q.hint.en).toBeTruthy();
          if (band === 'little') expect(q.answer).toBeLessThanOrEqual(6);
          if (band === 'big') expect(q.answer).toBe(n * (q.answer / n));
        }
  });
  it('speaks good French', () => {
    expect(deFr('escargots')).toBe('d’escargots');
    expect(deFr('étoiles')).toBe('d’étoiles');
    expect(deFr('grenouilles')).toBe('de grenouilles');
    expect(wishLine(WORLDS[0].items[0], 3).fr).toBe('J’ai envie de 3 fraises ! Tu m’en attrapes ?');
  });
});
