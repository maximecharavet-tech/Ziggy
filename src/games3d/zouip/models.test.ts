import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PAINTS, WORLDS } from './catalog';
import { rng } from '../kit/rng';
import { farGeometry, itemGeometry, makeGroundDecor, makeIsland, makeSaucer, makeTuft } from './models';
import { addToAlbum, makeZouipStore } from './save';
import { MemoryStorage } from '../engine/save';

// The glow of a few objects paints a small canvas: a stand-in is enough here.
beforeAll(() => {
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
      expect(tris, t.id).toBeLessThan(12000);
      const far = farGeometry(g).index!.count / 3;
      expect(far, `${t.id} far`).toBeGreaterThan(10);
      expect(far, `${t.id} far`).toBeLessThan(2600);
    }
  });
  it('grounds, tufts and saucers build', () => {
    for (const w of WORLDS) {
      expect(makeGroundDecor(w, 78, rng(1)).group.children).toHaveLength(1);
      expect(makeIsland(w, 83, rng(1)).getAttribute('color')).toBeTruthy();
      expect(makeTuft(w.id).getAttribute('position').count).toBeGreaterThan(0);
    }
    for (const p of PAINTS) expect(makeSaucer(p).lights).toHaveLength(10);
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
