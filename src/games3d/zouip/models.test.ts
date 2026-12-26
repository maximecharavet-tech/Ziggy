import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PAINTS, WORLDS } from './catalog';
import { rng } from '../kit/rng';
import { lighten, loadZouipEngine } from './engine';
import { MAP, cratersOf, groundMap } from './ground';
import { itemGeometry, levelGeometry, makeGroundDecor, makeIsland, makeSaucer, makeTuft, soupOf } from './models';
import { addToAlbum, makeZouipStore } from './save';
import { MemoryStorage } from '../engine/save';

// The glow of a few objects paints a small canvas: a stand-in is enough here.
beforeAll(async () => {
  await loadZouipEngine();
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
});
afterAll(() => vi.unstubAllGlobals());

describe('Zouip models', () => {
  it('every object is one light coloured geometry, one unit tall at most, standing on the ground', () => {
    for (const t of WORLDS.flatMap((w) => w.items)) {
      const g = itemGeometry(t.model, t.golden);
      const b = g.boundingBox!;
      const tris = g.getAttribute('position').count / 3;
      expect(g.getAttribute('color'), t.id).toBeTruthy();
      expect(Math.abs(b.min.y), t.id).toBeLessThan(0.01);
      expect(b.max.y, t.id).toBeLessThanOrEqual(1.001);
      expect(tris, t.id).toBeLessThan(16000);
      // Four levels of detail: same look, then lighter and lighter.
      const light = lighten(soupOf(g));
      const [near, mid, far, mini] = [0, 1, 2, 3].map((l) => levelGeometry(light, l));
      light.free();
      const size = (x: typeof near) => x.index!.count / 3;
      expect(size(near), `${t.id} near`).toBeLessThanOrEqual(tris);
      expect(near.getAttribute('position').count, `${t.id} near`).toBeLessThan(6000);
      expect(size(mid), `${t.id} mid`).toBeLessThanOrEqual(size(near));
      expect(size(far), `${t.id} far`).toBeLessThan(1700);
      expect(size(mini), `${t.id} mini`).toBeLessThan(520);
      expect(size(mini), `${t.id} mini`).toBeGreaterThanOrEqual(20);
      // The outline stays the same (from very far, tiny parts such as snowflakes disappear).
      for (const [l, room] of [[near, 0.01], [mid, 0.02], [far, 0.05], [mini, 0.25]] as const) {
        l.computeBoundingBox();
        for (const a of ['x', 'y', 'z'] as const) {
          expect(Math.abs(l.boundingBox!.max[a] - b.max[a]), `${t.id} ${a}`).toBeLessThan(room);
          expect(Math.abs(l.boundingBox!.min[a] - b.min[a]), `${t.id} ${a}`).toBeLessThan(room);
        }
      }
    }
  }, 30_000); // every model of the game: slow when the machine is busy
  it('grounds, tufts and saucers build', () => {
    for (const w of WORLDS) {
      const d = makeGroundDecor(w, 78, rng(1));
      expect(d.group.children.length).toBeLessThanOrEqual(1);
      for (const q of d.ponds) expect(Math.hypot(q.x, q.z) + q.rx).toBeLessThan(78);
      const map = groundMap(w, d, rng(2));
      expect(map).toHaveLength(MAP * MAP * 4);
      // There is ground to see: flat somewhere, sloping elsewhere (except in town, which is flat).
      const slopes = map.filter((_, i) => i % 4 > 1);
      expect(slopes.some((v) => v === 128)).toBe(true);
      expect(slopes.some((v) => Math.abs(v - 128) > 8)).toBe(w.id !== 'ville');
      expect(makeIsland(w, 83, rng(1)).getAttribute('color')).toBeTruthy();
      expect(makeTuft(w.id).getAttribute('position').count).toBeGreaterThan(0);
    }
    for (const p of PAINTS) expect(makeSaucer(p).lights).toHaveLength(10);
  });
});

describe('Zouip craters', () => {
  it('are all on the island', () => {
    for (const [x, z, q] of cratersOf(rng(3))) expect(Math.hypot(x, z) + q).toBeLessThan(78);
  });
});

describe('Zouip save', () => {
  it('keeps the album on the device, and survives a broken save', () => {
    const storage = new MemoryStorage();
    const s = makeZouipStore(storage);
    s.save({ album: addToAlbum(['fraise'], ['chat', 'fraise', 'inconnu']), paint: 'menthe', flown: [] });
    expect(makeZouipStore(storage).load().album).toEqual(['fraise', 'chat']);
    storage.setItem(s.key, '{"v":1,"data":{"album":3}}');
    expect(makeZouipStore(storage).load().album).toEqual([]);
  });
});
