import { beforeAll, describe, expect, it } from 'vitest';
import { ALBUM_TOTAL, PAINTS, WORLDS, paintsFor, worldById } from './catalog';
import { BEAM, LEVELS, MAX_LEVEL, ZouipSim, loadZouipEngine, type ZouipEvent, type ZouipOptions } from './engine';
import { deFr, makeQuestion, wishLine, type Band } from './questions';

// The rules themselves are tested in Rust (rust/zouip-core/tests/flight.rs, `npm run zouip:wasm`);
// here: the committed WebAssembly, its bridge, the real worlds and the questions.
beforeAll(async () => {
  await loadZouipEngine();
});

const BANDS: Band[] = ['little', 'middle', 'big'];
const PLANES = Array.from({ length: 24 }, (_, i) => (i % 4 === 3 ? 1 : 0)); // sees everything

function fly(sim: ZouipSim, seconds = 1200): ZouipEvent[] {
  const out: ZouipEvent[] = [];
  for (let i = 0; i < seconds * 2 && sim.phase !== 'end'; i++) {
    sim.auto(30);
    out.push(...sim.drain());
  }
  return out;
}
const make = (w: number, o: Partial<ZouipOptions> = {}) => new ZouipSim(WORLDS[w], { seed: 11, band: 'middle', level: 3, players: 1, ...o });

describe('Zouip catalogue', () => {
  it('every world has things of every size, one giant, one golden friend, and unique ids', () => {
    const ids = WORLDS.flatMap((w) => w.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ALBUM_TOTAL).toBe(ids.length);
    for (const w of WORLDS) {
      expect(w.items.length).toBeLessThanOrEqual(64);
      for (let c = 1; c <= 10; c++) expect(w.items.filter((i) => i.cls === c && !i.golden).length, `${w.id} ${c}`).toBeGreaterThanOrEqual(c === 7 || c === 10 ? 1 : 2);
      for (const giant of [7, 10]) expect(w.items.filter((i) => i.cls === giant)).toHaveLength(1);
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

describe('Zouip engine (WebAssembly)', () => {
  it('has the same beam sizes as the page', () => {
    const sim = make(0);
    for (let l = 1; l <= MAX_LEVEL; l++) {
      sim.jump(l);
      expect(sim.beam).toBeCloseTo(BEAM[l], 4);
    }
    sim.dispose();
  });

  it.each(WORLDS.map((w, i) => [w.id, i] as const))('%s can be flown to the end at every age, wishes included', (_, w) => {
    for (const band of BANDS) {
      const sim = make(w, { band });
      if (band === 'middle') sim.robot(1, true);
      const ev = fly(sim);
      const n = (k: ZouipEvent['kind']) => ev.filter((e) => e.kind === k).length;
      expect(sim.phase, `${band} at ${sim.time.toFixed(0)} s, level ${sim.level}`).toBe('end');
      expect(n('grow')).toBe(MAX_LEVEL - 1);
      expect(n('question')).toBeGreaterThanOrEqual(5);
      expect(n('right')).toBe(n('question'));
      expect(n('giant')).toBe(2);
      expect(n('sky')).toBe(1);
      expect(n('race')).toBe(2);
      expect(n('racewon')).toBeGreaterThanOrEqual(1);
      expect(n('shower')).toBe(3);
      expect(n('star')).toBeGreaterThan(10);
      expect(n('zouip')).toBe(sim.caught);
      const r = sim.result();
      expect(r.total).toBe(n('right'));
      expect(r.mistakes > 0).toBe(band === 'middle');
      expect(sim.album.has(WORLDS[w].items.find((i) => i.cls === 10)!.id)).toBe(true);
      sim.dispose();
    }
  });

  it('two pilots finish together, and the album only grows', () => {
    const known = new Set([WORLDS[0].items[0].id]);
    const sim = make(0, { players: 2, album: known });
    sim.robot(1, false, true);
    const ev = fly(sim);
    expect(sim.phase).toBe('end');
    expect(ev.some((e) => e.kind === 'mega')).toBe(true);
    expect(sim.found).not.toContain(WORLDS[0].items[0].id);
    expect(known.size).toBe(1);
    sim.dispose();
  });

  it('skipping every wish is fine: the flight still counts', () => {
    const sim = make(2);
    sim.step(600, [{ dx: 0, dz: 0 }]);
    expect(sim.result()).toMatchObject({ correct: 1, mistakes: 0, total: 1 });
    sim.dispose();
  });

  it('gives one matrix per visible thing, in the place of its kind', () => {
    const sim = make(1);
    const blobs = sim.draw({ t: 1, motion: 1, tiny: 0, cam: { x: 0, y: 2, z: 0 }, steps: [0.12, 0.05, 0.03], margin: 1, ships: [{ x: 0, z: 0, hatch: 2 }], planes: PLANES });
    const sum = (a: Uint32Array) => a.reduce((n, v) => n + v, 0);
    expect(sum(sim.counts)).toBe(sim.count);
    expect(blobs).toBeGreaterThan(sim.count * 0.8);
    expect(sim.first.at(-1)).toBe(sim.count);
    expect(sim.matrices.length).toBe((LEVELS + 1) * sim.count * 16);
    const kinds = WORLDS[1].items.length;
    const look = (level: number, k: number) => {
      const m = sim.matrices.subarray((level * sim.count + sim.first[k]) * 16);
      expect(m[15]).toBe(1);
      return Math.hypot(m[4], m[5], m[6]) / Math.hypot(m[12], m[13] - 2, m[14]);
    };
    // Full models for what looks big from the camera, simple ones for the rest.
    expect(look(0, sim.counts.findIndex((n) => n > 0))).toBeGreaterThan(0.1);
    expect(look(LEVELS - 1, sim.counts.subarray((LEVELS - 1) * kinds).findIndex((n) => n > 0))).toBeLessThan(0.034);
    // A view that sees nothing draws nothing.
    sim.draw({ t: 1, motion: 1, tiny: 0, cam: { x: 0, y: 2, z: 0 }, steps: [0.12, 0.05, 0.02], margin: 1, ships: [{ x: 0, z: 0, hatch: 2 }], planes: PLANES.map((v) => -v * 1000) });
    expect(sum(sim.counts)).toBe(0);
    sim.dispose();
  });

  it('keeps its views when the memory of the engine grows', () => {
    const sim = make(0);
    const before = sim.version;
    // Other flights fill the memory: it has to grow.
    const others = Array.from({ length: 24 }, (_, i) => make(i % 5, { seed: i }));
    sim.step(1, [{ dx: 1, dz: 0 }]);
    expect(sim.version).toBeGreaterThan(before);
    expect(sim.matrices.length).toBe((LEVELS + 1) * sim.count * 16);
    expect(sim.level).toBe(1);
    [sim, ...others].forEach((s) => s.dispose());
  });

  it('never moves its memory during a flight: the graphics chip keeps reading the same place', () => {
    const sim = make(1, { players: 2 });
    const before = sim.version;
    sim.robot(0.7);
    for (let i = 0; i < 400 && sim.phase !== 'end'; i++) {
      sim.auto(60);
      sim.drain();
    }
    expect(sim.version).toBe(before);
    sim.dispose();
  });

  it('one step and one picture take a tiny part of an image', () => {
    const sim = make(0, { players: 2 });
    const view = { t: 1, motion: 1, tiny: 0, cam: { x: 0, y: 2, z: 0 }, steps: [0.12, 0.05, 0.02] as const, margin: 1, ships: [{ x: 0, z: 0, hatch: 2 }], planes: PLANES };
    for (let i = 0; i < 300; i++) sim.step(1, [{ dx: 1, dz: 0 }]);
    const t0 = performance.now();
    for (let i = 0; i < 600; i++) {
      sim.step(1, [{ dx: Math.cos(i / 40), dz: Math.sin(i / 40) }]);
      sim.draw(view);
    }
    const ms = (performance.now() - t0) / 600;
    if (process.env.ZOUIP_LOG) console.log(`step + draw: ${ms.toFixed(3)} ms for ${sim.count} things`);
    expect(ms).toBeLessThan(4);
    sim.dispose();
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
          if (band === 'big') expect(q.answer % n).toBe(0);
        }
  });
  it('speaks good French', () => {
    expect(deFr('escargots')).toBe('d’escargots');
    expect(deFr('étoiles')).toBe('d’étoiles');
    expect(deFr('grenouilles')).toBe('de grenouilles');
    expect(wishLine(WORLDS[0].items[0], 3).fr).toBe('J’ai envie de 3 fraises ! Tu m’en attrapes ?');
  });
});
