/**
 * The heart of Ziggy Zouip! runs in Rust (rust/zouip-core, built by
 * `npm run zouip:wasm` into ./wasm/): rules, crowd physics, culling and
 * instance matrices. This file loads it and gives it a friendly shape; names,
 * pictures and questions stay here in TypeScript.
 *
 * What changes at every image (matrices, saucers, counters) is read straight
 * from the wasm memory: nothing is copied, nothing is thrown away, so the
 * garbage collector never makes the saucer stutter.
 */
import type { ItemType, ZouipWorld } from './catalog';
import type { LevelsOfDetail } from './models';
import { makeQuestion, type Band, type Question } from './questions';

type Glue = typeof import('./wasm/zouip_core.js');
type Raw = InstanceType<Glue['Zouip']>;

/** Levels 1–7 on the island, 8–10 in the sky. */
export const MAX_LEVEL = 10;
export const WORLD_RADIUS = 78;
export const FINALE_TIME = 12;
/** Beam radius on the ground, by saucer level (same table in rust/zouip-core/src/world.rs, checked by a test). */
export const BEAM = [0, 1.25, 1.9, 2.9, 4.4, 6.7, 10, 15, 21, 29, 40];

export const NODE_WASM_PATH = 'src/games3d/zouip/wasm/zouip_core_bg.wasm';

let glue: Glue | null = null;
let memory: WebAssembly.Memory | null = null;
let loading: Promise<void> | null = null;

/** Loads the engine once (later calls return the same promise). */
export function loadZouipEngine(): Promise<void> {
  loading ??= (async () => {
    const g = (await import('./wasm/zouip_core.js')) as Glue;
    // `typeof window` is inlined by Next at compile time: the browser bundle keeps only its branch.
    if (typeof window === 'undefined' && typeof process !== 'undefined' && typeof process.versions?.node === 'string') {
      const fs = process.getBuiltinModule('node:fs');
      memory = g.initSync({ module: fs.readFileSync(`${process.cwd()}/${NODE_WASM_PATH}`) }).memory;
    } else {
      memory = (await g.default({ module_or_path: new URL('./wasm/zouip_core_bg.wasm', import.meta.url) })).memory;
    }
    glue = g;
  })();
  loading.catch(() => {
    loading = null; // allow a retry after a failed load (offline, …)
  });
  return loading;
}

export interface Saucer {
  x: number;
  z: number;
  vx: number;
  vz: number;
  px: number;
  pz: number;
  bump: number;
}
export interface Bubble {
  x: number;
  z: number;
  r: number;
  value: number;
  gone: boolean;
}
export interface Wish {
  type: ItemType;
  need: number;
  have: number;
}
/** A thing, as told in an event. */
export interface Thing {
  id: number;
  type: ItemType;
  size: number;
  x: number;
  z: number;
}

export type ZouipEvent =
  | { kind: 'zouip'; item: Thing; combo: number; by: number; fresh: boolean }
  | { kind: 'toobig'; item: Thing; first: boolean }
  | { kind: 'grow'; level: number }
  | { kind: 'wish'; wish: Wish; index: number }
  | { kind: 'wishstep'; wish: Wish }
  | { kind: 'question'; question: Question }
  | { kind: 'right'; question: Question; firstTry: boolean }
  | { kind: 'wrong'; question: Question; value: number; tries: number }
  | { kind: 'megaready' }
  | { kind: 'mega' }
  | { kind: 'giant'; item: Thing }
  /** The giant of the island is aboard: up into the sky. */
  | { kind: 'sky' }
  | { kind: 'race'; n: number }
  | { kind: 'gate'; left: number }
  | { kind: 'racewon' }
  | { kind: 'racegone' }
  | { kind: 'shower' }
  | { kind: 'star'; count: number }
  | { kind: 'showerend'; count: number }
  | { kind: 'home' }
  | { kind: 'end' };

export interface SaucerInput {
  /** Wanted direction, length 0–1. */
  dx: number;
  dz: number;
}
export interface ZouipStats {
  correct: number;
  mistakes: number;
  total: number;
  durationMs: number;
}
export interface ZouipOptions {
  seed: number;
  band: Band;
  /** Difficulty 1–5 of the questions. */
  level: number;
  players: 1 | 2;
  /** Object ids already in the album (for the "new!" sparkle). */
  album?: ReadonlySet<string>;
  /** Shadow width of a one-unit-tall one, by index in `world.items`. */
  foot?: readonly number[];
}
/** How far a lighter model may be from the real one, in heights of the model: level 0 looks the same, the others are for small ones. */
export const DETAIL = [0.0015, 0.0055, 0.015, 0.04] as const;
export const LEVELS = DETAIL.length;

/** Lighter versions of a model, made by the engine (`mesh.rs`). Call `free()` once the levels are read. */
export function lighten(soup: Float32Array): LevelsOfDetail & { free(): void } {
  if (!glue) throw new Error('zouip: call loadZouipEngine() first');
  return new glue.Lods(soup, new Float32Array(DETAIL));
}

/** One picture: what `ZouipSim.draw` needs. */
export interface ZouipView {
  t: number;
  motion: number;
  /** Things smaller than this are not drawn. */
  tiny: number;
  cam: { x: number; y: number; z: number };
  /** A thing that looks smaller than `steps[i]` (size ÷ distance) is drawn with level i + 1 of its models. */
  steps: readonly [number, number, number];
  margin: number;
  /** Something under the sky catches shadows too (the sea). */
  floor?: boolean;
  ships: readonly { x: number; z: number; hatch: number }[];
  /** 24 numbers: the six planes of the view. */
  planes: ArrayLike<number>;
}

const BAND: Record<Band, number> = { little: 0, middle: 1, big: 2 };

export class ZouipSim {
  readonly album: Set<string>;
  /** New album pages of this flight. */
  readonly found: string[] = [];
  question: Question | null = null;
  readonly saucers: Saucer[];
  readonly count: number;
  /**
   * All the matrices (16 numbers each), straight from the wasm memory: `count` places for level 0, as many for
   * each other level, then the shadows. In each part, `first[k]`…`first[k + 1]` belong to kind k.
   */
  matrices!: Float32Array;
  /** How many matrices are used: kinds of level 0, then level 1… */
  counts!: Uint32Array;
  /** Changes each time the views are made again: whoever keeps one must take the new one. */
  version = 0;
  readonly first: number[];
  private raw: Raw;
  private io!: Float32Array;
  private s!: Float32Array;
  private ev!: Float32Array;
  private land!: Float32Array;
  private buffer: ArrayBufferLike | null = null;

  constructor(readonly world: ZouipWorld, private opts: ZouipOptions) {
    if (!glue) throw new Error('zouip: call loadZouipEngine() first');
    const kinds = new Float32Array(world.items.flatMap((t, i) => [t.cls, t.float ?? 0, opts.foot?.[i] ?? 0.9, t.alive ? 1 : 0, t.golden ? 1 : 0, t.turn ?? 0, t.road ?? 0]));
    this.raw = new glue.Zouip(kinds, opts.seed >>> 0, BAND[opts.band], opts.level, opts.players);
    this.count = this.raw.item_count();
    this.first = Array.from({ length: world.items.length + 1 }, (_, k) => this.raw.first(k));
    this.album = new Set(opts.album ?? []);
    this.saucers = Array.from({ length: opts.players }, () => ({ x: 0, z: 0, vx: 0, vz: 0, px: 0, pz: 0, bump: 0 }));
    this.refresh();
    this.read();
  }

  /** The views over the wasm memory, made again if it ever grows (`version` tells): another model or flight may have asked for room. */
  refresh() {
    const b = memory!.buffer;
    if (b === this.buffer) return;
    this.buffer = b;
    this.version++;
    const r = this.raw;
    const f = (p: number, n: number) => new Float32Array(b, p, n);
    this.io = f(r.io_ptr(), 64);
    this.s = f(r.state_ptr(), 288);
    this.ev = f(r.events_ptr(), 5 * 512);
    this.land = f(r.landings_ptr(), 64 * 3);
    this.matrices = f(r.matrices_ptr(), (LEVELS + 1) * this.count * 16);
    this.counts = new Uint32Array(b, r.counts_ptr(), LEVELS * this.world.items.length);
  }

  private read() {
    this.saucers.forEach((q, i) => {
      const o = 24 + i * 7;
      const s = this.s;
      q.x = s[o];
      q.z = s[o + 1];
      q.vx = s[o + 2];
      q.vz = s[o + 3];
      q.px = s[o + 4];
      q.pz = s[o + 5];
      q.bump = s[o + 6];
    });
  }

  get level() {
    return this.s[0];
  }
  get progress() {
    return this.s[1];
  }
  get energy() {
    return this.s[2];
  }
  /** Seconds of Mega-Zouip left. */
  get mega() {
    return this.s[3];
  }
  get phase(): 'fly' | 'finale' | 'end' {
    return this.s[4] === 0 ? 'fly' : this.s[4] === 1 ? 'finale' : 'end';
  }
  get finaleT() {
    return this.s[5];
  }
  get time() {
    return this.s[6];
  }
  get caught() {
    return this.s[7];
  }
  /** Beam radius right now. */
  get beam() {
    return this.s[8];
  }
  get speed() {
    return this.s[9];
  }
  get power() {
    return this.s[10];
  }
  get hint(): { x: number; z: number } | null {
    return this.s[11] ? { x: this.s[12], z: this.s[13] } : null;
  }
  get wish(): Wish | null {
    return this.s[14] < 0 ? null : { type: this.world.items[this.s[14]], need: this.s[15], have: this.s[16] };
  }
  get bubbles(): Bubble[] {
    return Array.from({ length: this.s[21] }, (_, i) => {
      const o = 40 + i * 5;
      return { x: this.s[o], z: this.s[o + 1], r: this.s[o + 2], value: this.s[o + 3], gone: this.s[o + 4] > 0 };
    });
  }

  /** Rings of the race still open. */
  get gates(): { x: number; z: number; done: boolean }[] {
    return Array.from({ length: this.s[64] }, (_, i) => ({ x: this.s[65 + i * 3], z: this.s[66 + i * 3], done: this.s[67 + i * 3] > 0 }));
  }
  /** Falling stars: numbers over the memory (x, z, height in beam radii, visible), `starN` of them. */
  get starN(): number {
    return this.s[96];
  }
  /** Stars caught in this shower. */
  get starCount(): number {
    return this.s[91];
  }
  star(i: number, out: { x: number; z: number; y: number; seen: boolean }) {
    const o = 97 + i * 4;
    out.x = this.s[o];
    out.z = this.s[o + 1];
    out.y = this.s[o + 2];
    out.seen = this.s[o + 3] > 0;
    return out;
  }

  /** `n` steps of 1/60 s. */
  step(n: number, inputs: readonly SaucerInput[]) {
    this.raw.step(n, inputs[0]?.dx ?? 0, inputs[0]?.dz ?? 0, inputs[1]?.dx ?? 0, inputs[1]?.dz ?? 0);
    this.refresh();
    this.read();
  }
  useMega(): boolean {
    return this.raw.use_mega();
  }

  thing(id: number): Thing {
    const v = this.raw.item(id);
    return { id, type: this.world.items[v[0]], size: v[2], x: v[3], z: v[4] };
  }

  /** What happened since the last call. A granted wish gets its question here. */
  drain(): ZouipEvent[] {
    const n = this.raw.take_events();
    this.refresh();
    if (!n) return [];
    const out: ZouipEvent[] = [];
    const v = Array.from(this.ev.subarray(0, n * 5)); // a copy: writing a question touches the memory
    for (let i = 0; i < n; i++) {
      const [code, a, b, c, d] = v.slice(i * 5, i * 5 + 5);
      const wish = () => ({ type: this.world.items[a], need: b, have: c });
      switch (code) {
        case 0: {
          const item = this.thing(a);
          const fresh = !this.album.has(item.type.id);
          if (fresh) {
            this.album.add(item.type.id);
            this.found.push(item.type.id);
          }
          out.push({ kind: 'zouip', item, combo: b, by: c, fresh });
          break;
        }
        case 1:
          out.push({ kind: 'toobig', item: this.thing(a), first: b > 0 });
          break;
        case 2:
          out.push({ kind: 'grow', level: a });
          break;
        case 3:
          out.push({ kind: 'wish', wish: wish(), index: d });
          break;
        case 4:
          out.push({ kind: 'wishstep', wish: wish() });
          break;
        case 5: {
          const q = makeQuestion(this.opts.band, this.opts.level, this.world.items[a], b, this.opts.seed + 7 * (c + 1));
          this.raw.set_question(q.answer, ...q.options);
          // The giant may have gone up meanwhile: then there is no question.
          if (!this.s[21]) break;
          this.question = q;
          out.push({ kind: 'question', question: q });
          break;
        }
        case 6:
          if (this.question) out.push({ kind: 'right', question: this.question, firstTry: a > 0 });
          this.question = null;
          break;
        case 7:
          if (this.question) out.push({ kind: 'wrong', question: this.question, value: a, tries: b });
          break;
        case 8:
          out.push({ kind: 'megaready' });
          break;
        case 9:
          out.push({ kind: 'mega' });
          break;
        case 10:
          out.push({ kind: 'giant', item: this.thing(a) });
          break;
        case 11:
          this.question = null;
          out.push({ kind: 'home' });
          break;
        case 13:
          out.push({ kind: 'sky' });
          break;
        case 14:
          out.push({ kind: 'race', n: a });
          break;
        case 15:
          out.push({ kind: 'gate', left: a });
          break;
        case 16:
          out.push({ kind: 'racewon' });
          break;
        case 17:
          out.push({ kind: 'racegone' });
          break;
        case 18:
          out.push({ kind: 'shower' });
          break;
        case 19:
          out.push({ kind: 'star', count: a });
          break;
        case 20:
          out.push({ kind: 'showerend', count: a });
          break;
        default:
          out.push({ kind: 'end' });
      }
    }
    return out;
  }

  /** Fills `matrices` and `counts` with what the view shows. Returns the number of shadows. */
  draw(v: ZouipView): number {
    this.refresh(); // never write in a memory that has moved
    const io = this.io;
    io[0] = v.t;
    io[1] = v.motion;
    io[2] = v.tiny;
    io[4] = v.margin;
    for (let i = 0; i < 2; i++) {
      const s = v.ships[i] ?? v.ships[0];
      io[5 + i * 3] = s.x;
      io[6 + i * 3] = s.z;
      io[7 + i * 3] = s.hatch;
    }
    io[11] = v.floor ? 1 : 0;
    for (let i = 0; i < 3; i++) io[40 + i] = v.steps[i];
    io[13] = v.cam.x;
    io[14] = v.cam.y;
    io[15] = v.cam.z;
    for (let i = 0; i < 24; i++) io[16 + i] = v.planes[i];
    this.raw.draw();
    this.refresh();
    return this.raw.blob_n();
  }
  /** Things that touched the ground during the last `draw`, on their way home. */
  landings(): { x: number; z: number; size: number }[] {
    return Array.from({ length: this.raw.landing_n() }, (_, i) => ({ x: this.land[i * 3], z: this.land[i * 3 + 1], size: this.land[i * 3 + 2] }));
  }

  result(): ZouipStats {
    // Curious pilots who skip the wishes still flew a whole world: that round counts as done.
    const correct = Math.max(1, this.s[17]);
    return { correct, mistakes: this.s[18], total: correct, durationMs: Math.round(this.time * 1000) };
  }

  /** Tests and demonstrations: the built-in pilot plays `n` steps. */
  auto(n: number) {
    this.raw.auto(n);
    this.refresh();
    this.read();
  }
  robot(skill: number, clumsy = false, mega = false) {
    this.raw.robot(skill, clumsy, mega);
  }
  /** Tests and pictures: jump to a size. */
  jump(level: number) {
    this.raw.jump(level);
  }

  dispose() {
    this.raw.free();
  }
}
