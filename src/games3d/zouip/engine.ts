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
import { makeQuestion, type Band, type Question } from './questions';

type Glue = typeof import('./wasm/zouip_core.js');
type Raw = InstanceType<Glue['Zouip']>;

export const MAX_LEVEL = 7;
export const WORLD_RADIUS = 78;
export const FINALE_TIME = 8.5;
/** Beam radius on the ground, by saucer level (same table in rust/zouip-core/src/world.rs, checked by a test). */
export const BEAM = [0, 1.25, 1.9, 2.9, 4.4, 6.7, 10, 15];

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
/** One picture: what `ZouipSim.draw` needs. */
export interface ZouipView {
  t: number;
  motion: number;
  /** Things smaller than this are not drawn; smaller than `near`, drawn with the simple model. */
  tiny: number;
  near: number;
  margin: number;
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
  /** Matrices (16 numbers each) over the wasm memory; `first[k]`…`first[k + 1]` belong to kind k. */
  near!: Float32Array;
  far!: Float32Array;
  blobs!: Float32Array;
  nearN!: Uint32Array;
  farN!: Uint32Array;
  readonly first: number[];
  private raw: Raw;
  private io!: Float32Array;
  private s!: Float32Array;
  private ev!: Float32Array;
  private land!: Float32Array;
  private buffer: ArrayBufferLike | null = null;

  constructor(readonly world: ZouipWorld, private opts: ZouipOptions) {
    if (!glue) throw new Error('zouip: call loadZouipEngine() first');
    const kinds = new Float32Array(world.items.flatMap((t, i) => [t.cls, t.float ?? 0, opts.foot?.[i] ?? 0.9, t.alive ? 1 : 0, t.golden ? 1 : 0]));
    this.raw = new glue.Zouip(kinds, opts.seed >>> 0, BAND[opts.band], opts.level, opts.players);
    this.count = this.raw.item_count();
    this.first = Array.from({ length: world.items.length + 1 }, (_, k) => this.raw.first(k));
    this.album = new Set(opts.album ?? []);
    this.saucers = Array.from({ length: opts.players }, () => ({ x: 0, z: 0, vx: 0, vz: 0, px: 0, pz: 0, bump: 0 }));
    this.refresh();
    this.read();
  }

  /** The views over the wasm memory (made again if it ever grows). True when they changed. */
  refresh(): boolean {
    const b = memory!.buffer;
    if (b === this.buffer) return false;
    this.buffer = b;
    const r = this.raw;
    const f = (p: number, n: number) => new Float32Array(b, p, n);
    this.io = f(r.io_ptr(), 64);
    this.s = f(r.state_ptr(), 64);
    this.ev = f(r.events_ptr(), 5 * 512);
    this.land = f(r.landings_ptr(), 64 * 3);
    this.near = f(r.near_ptr(), this.count * 16);
    this.far = f(r.far_ptr(), this.count * 16);
    this.blobs = f(r.blobs_ptr(), this.count * 16);
    this.nearN = new Uint32Array(b, r.near_n_ptr(), this.world.items.length);
    this.farN = new Uint32Array(b, r.far_n_ptr(), this.world.items.length);
    return true;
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
        default:
          out.push({ kind: 'end' });
      }
    }
    return out;
  }

  /** Fills `near`, `far`, `blobs` with what the view shows. Returns the number of shadows. */
  draw(v: ZouipView): number {
    const io = this.io;
    io[0] = v.t;
    io[1] = v.motion;
    io[2] = v.tiny;
    io[3] = v.near;
    io[4] = v.margin;
    for (let i = 0; i < 2; i++) {
      const s = v.ships[i] ?? v.ships[0];
      io[5 + i * 3] = s.x;
      io[6 + i * 3] = s.z;
      io[7 + i * 3] = s.hatch;
    }
    for (let i = 0; i < 24; i++) io[16 + i] = v.planes[i];
    this.raw.draw();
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
