import { rng } from '../kit/rng';
import type { ItemType, SizeClass, ZouipWorld } from './catalog';
import { makeQuestion, wishCount, type Band, type Question } from './questions';

/**
 * Ziggy Zouip ! — the rules, without any drawing: saucers move, their beam
 * lifts what is small enough, they grow, Ziggy makes wishes, the giant goes
 * up and everything comes home. Deterministic for a seed and the same inputs.
 */

export const MAX_LEVEL = 7;
export const WORLD_RADIUS = 78;
/** Beam radius on the ground, by saucer level (1…7). */
export const BEAM = [0, 1.25, 1.9, 2.9, 4.4, 6.7, 10, 15];
/** Height of an object, by size class. */
export const SIZE = [0, 0.75, 1.15, 1.8, 2.8, 4.6, 7.6, 15];
/** What an object is worth, by class. */
export const POINTS = [0, 1, 2, 4, 8, 16, 32, 0];
/** How many objects of each class a world holds. */
export const COUNT = [0, 96, 84, 64, 40, 26, 14, 1];
/** Points to lift before growing from level n to n + 1. */
export const NEED = [0, 24, 66, 136, 210, 270, 300];
/** Objects are spread between these distances from the start, by class. */
const RING: [number, number][] = [[0, 0], [2.4, 27], [4, 36], [8, 50], [14, 64], [24, 71], [36, 72], [58, 58]];

/** How far a saucer may go, by level: a small one stays where the small things are. */
const ROAM = [0, 31, 41, 55, 67, 77, 77, 77];

export const LIFT_TIME = 0.55;
export const FINALE_TIME = 8.5;
export const MEGA_TIME = 4;
const COMBO_GAP = 1.3;
const HINT_AFTER = 5;

export type ItemState = 'idle' | 'lift' | 'gone';

export interface Item {
  id: number;
  type: ItemType;
  /** Index in `world.items`. */
  kind: number;
  size: number;
  /** Home (where it returns at the end) and current place. */
  hx: number;
  hz: number;
  x: number;
  z: number;
  rot: number;
  state: ItemState;
  /** Lifting progress 0–1. */
  t: number;
  /** Saucer that lifts it, and where it was picked. */
  by: number;
  px: number;
  pz: number;
  /** > 0: too big, it wobbles (seconds left). */
  wobble: number;
  /** 0–1: how strongly a beam is pulling it (it leans and stretches). */
  pull: number;
  /** Order in which it left (the fountain plays it back). */
  order: number;
}

export interface Saucer {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Squash after a lift, 0–1 (drawing). */
  bump: number;
  /** Place at the previous step (smooth drawing between two steps). */
  px: number;
  pz: number;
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

export type ZouipEvent =
  | { kind: 'zouip'; item: Item; combo: number; fresh: boolean }
  | { kind: 'toobig'; item: Item; first: boolean }
  | { kind: 'grow'; level: number }
  | { kind: 'wish'; wish: Wish; index: number }
  | { kind: 'wishstep'; wish: Wish }
  | { kind: 'question'; question: Question }
  | { kind: 'right'; question: Question; firstTry: boolean }
  | { kind: 'wrong'; question: Question; value: number; tries: number }
  | { kind: 'megaready' }
  | { kind: 'mega' }
  | { kind: 'giant'; item: Item }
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
  level: number;
  players: 1 | 2;
  /** Object ids already in the album (for the "new!" sparkle). */
  album?: ReadonlySet<string>;
}

/** Fill a world: small things around the start (often in rows and rings, fun to sweep), big ones further out. */
export function populate(world: ZouipWorld, seed: number): Item[] {
  const r = rng(seed);
  const items: Item[] = [];
  const free = (x: number, z: number, size: number) =>
    Math.hypot(x, z) < WORLD_RADIUS - size * 0.4 && items.every((o) => Math.hypot(o.hx - x, o.hz - z) > (o.size + size) * 0.42);
  const put = (type: ItemType, x: number, z: number) => {
    const size = SIZE[type.cls] * (type.cls === 7 ? 1 : 0.9 + r() * 0.2);
    if (type.cls < 7 && !free(x, z, size)) return false;
    items.push({ id: items.length, type, kind: world.items.indexOf(type), size, hx: x, hz: z, x, z, rot: r() * Math.PI * 2, state: 'idle', t: 0, by: 0, px: x, pz: z, wobble: 0, pull: 0, order: -1 });
    return true;
  };
  const spot = (cls: number): [number, number] => {
    const [a, b] = RING[cls];
    const ang = r() * Math.PI * 2;
    const d = Math.sqrt(a * a + r() * (b * b - a * a));
    return [Math.cos(ang) * d, Math.sin(ang) * d];
  };
  // Biggest first: the small ones fill the gaps.
  for (let cls = 7; cls >= 1; cls--) {
    const types = world.items.filter((t) => t.cls === cls && !t.golden);
    if (!types.length) continue;
    let left = COUNT[cls];
    for (let guard = 0; left > 0 && guard < 4000; guard++) {
      const type = types[Math.floor(r() * types.length)];
      const [x, z] = spot(cls);
      if (cls <= 3 && left >= 4) {
        // a little row or ring of the same thing
        const n = Math.min(left, 4 + Math.floor(r() * 3));
        const ring = r() < 0.4;
        const step = SIZE[cls] * 1.15;
        const dir = r() * Math.PI * 2;
        const rad = (n * step) / (Math.PI * 2);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const ok = ring ? put(type, x + Math.cos(a) * rad, z + Math.sin(a) * rad) : put(type, x + Math.cos(dir) * step * i, z + Math.sin(dir) * step * i);
          if (ok) left--;
        }
      } else if (put(type, x, z)) left--;
    }
  }
  // The first bites, right under the beam: something happens at once.
  const first = world.items.find((t) => t.cls === 1)!;
  for (let i = 0; i < 6; i++) put(first, Math.cos(i) * 0.6 * (i + 1) * 0.55 + 0.9, -1.2 - i * 0.8);
  // The golden friend, always there, a little hidden.
  const gold = world.items.find((t) => t.golden);
  for (let guard = 0; gold && guard < 500; guard++) {
    const a = r() * Math.PI * 2;
    if (put(gold, Math.cos(a) * 46, Math.sin(a) * 46)) break;
  }
  return items;
}

export class ZouipSim {
  readonly items: Item[];
  readonly saucers: Saucer[];
  readonly album: Set<string>;
  /** New album pages of this flight. */
  readonly found: string[] = [];
  level = 1;
  fill = 0;
  caught = 0;
  combo = 0;
  energy = 0;
  mega = 0;
  phase: 'fly' | 'finale' | 'end' = 'fly';
  finaleT = 0;
  time = 0;
  wish: Wish | null = null;
  wishIndex = 0;
  question: Question | null = null;
  bubbles: Bubble[] = [];
  readonly stats = { correct: 0, mistakes: 0, total: 0 };
  /** Nearest thing worth flying to, when the child seems lost. */
  hint: { x: number; z: number } | null = null;

  private events: ZouipEvent[] = [];
  private r: () => number;
  private lastLift = -9;
  private lastPick = 0;
  private wishAt = 5;
  private tries = 0;
  private askedAt = 0;
  private order = 0;
  private saidTooBig = false;
  private wished = new Set<string>();

  constructor(readonly world: ZouipWorld, private opts: ZouipOptions) {
    this.r = rng(opts.seed + 101);
    this.items = populate(world, opts.seed);
    this.album = new Set(opts.album ?? []);
    this.saucers = Array.from({ length: opts.players }, (_, i) => ({ x: opts.players === 2 ? (i ? 1.6 : -1.6) : 0, z: 1.5, vx: 0, vz: 0, bump: 0, px: opts.players === 2 ? (i ? 1.6 : -1.6) : 0, pz: 1.5 }));
  }

  /** Beam radius right now. */
  get beam(): number {
    return BEAM[this.level] * (this.mega > 0 ? 1.9 : 1);
  }
  /** Biggest class the beam can lift right now (the giant only at the last level). */
  get power(): number {
    const p = this.level + (this.mega > 0 ? 1 : 0);
    return this.level < MAX_LEVEL ? Math.min(p, MAX_LEVEL - 1) : MAX_LEVEL;
  }
  /** Progress to the next size, 0–1. */
  get progress(): number {
    return this.level >= MAX_LEVEL ? 1 : Math.min(1, this.fill / NEED[this.level]);
  }
  get speed(): number {
    // Calmer while a question is on the screen: time to look at the bubbles.
    return 4.6 * BEAM[this.level] ** 0.82 * (this.question ? 0.6 : this.mega > 0 ? 1.25 : 1);
  }
  get giant(): Item {
    return this.items.find((i) => i.type.cls === 7)!;
  }

  drain(): ZouipEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  useMega(): boolean {
    if (this.phase !== 'fly' || this.energy < 1 || this.mega > 0) return false;
    this.energy = 0;
    this.mega = MEGA_TIME;
    this.events.push({ kind: 'mega' });
    return true;
  }

  step(dt: number, inputs: readonly SaucerInput[]) {
    this.time += dt;
    for (const s of this.saucers) [s.px, s.pz] = [s.x, s.z];
    if (this.phase === 'end') return;
    if (this.phase === 'finale') {
      this.finaleT += dt;
      this.moveLifting(dt);
      if (this.finaleT >= FINALE_TIME) {
        this.phase = 'end';
        this.events.push({ kind: 'end' });
      }
      return;
    }
    if (this.mega > 0) this.mega = Math.max(0, this.mega - dt);
    this.moveSaucers(dt, inputs);
    this.suck(dt);
    this.moveLifting(dt);
    this.wishes();
    this.popBubbles();
    this.findHint();
  }

  /* ───────────── Flying ───────────── */

  private moveSaucers(dt: number, inputs: readonly SaucerInput[]) {
    const v = this.speed;
    const k = 1 - Math.exp(-dt * 7);
    this.saucers.forEach((s, i) => {
      let dx = inputs[i]?.dx ?? 0;
      let dz = inputs[i]?.dz ?? 0;
      const l = Math.hypot(dx, dz);
      if (l > 1) {
        dx /= l;
        dz /= l;
      }
      s.vx += (dx * v - s.vx) * k;
      s.vz += (dz * v - s.vz) * k;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      const d = Math.hypot(s.x, s.z);
      const max = ROAM[this.level];
      if (d > max) {
        s.x *= max / d;
        s.z *= max / d;
      }
      s.bump = Math.max(0, s.bump - dt * 4);
    });
    // Two pilots stay on the same screen: a soft rubber band.
    if (this.saucers.length === 2) {
      const [a, b] = this.saucers;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      const max = BEAM[this.level] * 6;
      const min = BEAM[this.level] * 1.6;
      if (d < min) {
        // …and never hide each other.
        const ux = d > 0.01 ? dx / d : 1;
        const uz = d > 0.01 ? dz / d : 0;
        const push = ((min - d) / 2) * Math.min(1, dt * 8);
        a.x -= ux * push;
        a.z -= uz * push;
        b.x += ux * push;
        b.z += uz * push;
      }
      if (d > max) {
        const over = (d - max) / d / 2;
        a.x += dx * over;
        a.z += dz * over;
        b.x -= dx * over;
        b.z -= dz * over;
      }
    }
  }

  /* ───────────── The beam ───────────── */

  private suck(dt: number) {
    const R = this.beam;
    const power = this.power;
    // A little one who misses everything: the light reaches further and further, things come by themselves.
    const calm = Math.max(0, this.time - this.lastPick - (this.opts.band === 'little' ? 0.8 : 2));
    const reach = Math.min(this.opts.band === 'little' ? 9 : 6, (this.opts.band === 'little' ? 2 : 1.7) + calm * 1.2);
    const rush = Math.min(1.5, calm * 0.6) * this.speed;
    for (const it of this.items) {
      if (it.state !== 'idle') continue;
      if (it.pull > 0) it.pull = Math.max(0, it.pull - dt * 3);
      if (it.wobble > 0) it.wobble = Math.max(0, it.wobble - dt);
      for (let i = 0; i < this.saucers.length; i++) {
        const s = this.saucers[i];
        const dx = s.x - it.x;
        const dz = s.z - it.z;
        const d = Math.hypot(dx, dz);
        if (it.type.cls <= power) {
          if (d < R * 0.92 + it.size * 0.12) {
            this.lift(it, i);
            break;
          }
          // Just outside the light: it slides in.
          if (d < R * reach) {
            const pull = Math.min(d, Math.max((1 - (d - R) / (R * (reach - 1))) * R * 2.2, rush) * dt);
            it.pull = Math.min(1, it.pull + dt * 9);
            it.x += (dx / d) * pull;
            it.z += (dz / d) * pull;
          }
        } else if (d < R * 0.75 + it.size * 0.3 && it.wobble <= 0) {
          it.wobble = 1.1;
          this.events.push({ kind: 'toobig', item: it, first: !this.saidTooBig });
          this.saidTooBig = true;
        }
      }
    }
  }

  private lift(it: Item, by: number) {
    it.state = 'lift';
    it.t = 0;
    it.by = by;
    it.px = it.x;
    it.pz = it.z;
    it.wobble = 0;
    this.lastPick = this.time;
    if (it.type.cls === 7) this.events.push({ kind: 'giant', item: it });
  }

  private moveLifting(dt: number) {
    for (const it of this.items) {
      if (it.state !== 'lift') continue;
      it.t += dt / (it.type.cls === 7 ? 2.6 : LIFT_TIME + it.type.cls * 0.05);
      if (it.t >= 1) this.swallow(it);
    }
  }

  private swallow(it: Item) {
    it.state = 'gone';
    it.t = 1;
    it.order = this.order++;
    this.caught++;
    this.saucers[it.by].bump = 1;
    this.combo = this.time - this.lastLift < COMBO_GAP ? this.combo + 1 : 0;
    this.lastLift = this.time;
    const fresh = !this.album.has(it.type.id);
    if (fresh) {
      this.album.add(it.type.id);
      this.found.push(it.type.id);
    }
    this.events.push({ kind: 'zouip', item: it, combo: this.combo, fresh });
    if (it.type.cls === 7) {
      this.phase = 'finale';
      this.finaleT = 0;
      this.wish = null;
      this.question = null;
      this.bubbles = [];
      this.hint = null;
      this.events.push({ kind: 'home' });
      return;
    }
    if (this.phase !== 'fly') return;
    if (this.mega <= 0 && this.energy < 1) {
      this.energy = Math.min(1, this.energy + 0.045);
      if (this.energy >= 1) this.events.push({ kind: 'megaready' });
    }
    if (this.wish && this.wish.type.id === it.type.id && this.wish.have < this.wish.need) {
      this.wish.have++;
      this.events.push({ kind: 'wishstep', wish: { ...this.wish } });
      if (this.wish.have >= this.wish.need) this.ask();
    }
    this.fill += POINTS[it.type.cls];
    while (this.level < MAX_LEVEL && this.fill >= NEED[this.level]) {
      this.fill -= NEED[this.level];
      this.level++;
      this.events.push({ kind: 'grow', level: this.level });
      // A wish not started yet for something now tiny: Ziggy will wish for something else.
      if (this.wish && this.wish.have === 0 && this.wish.type.cls < this.level - 1) {
        this.wish = null;
        this.wishAt = this.time + 1.5;
      }
    }
  }

  /* ───────────── Wishes and questions ───────────── */

  /** Three wishes per flight, one for each stage of growth. */
  private wishes() {
    if (this.wish || this.question || this.wishIndex >= 3 || this.time < this.wishAt || this.level >= MAX_LEVEL) return;
    if (this.level < 1 + this.wishIndex * 2) return;
    const left = new Map<ItemType, number>();
    for (const i of this.items) if (i.state === 'idle' && !i.type.golden) left.set(i.type, (left.get(i.type) ?? 0) + 1);
    const pool = [...left].filter(([t, n]) => t.cls <= this.level && t.cls >= this.level - 1 && n >= 4 && !this.wished.has(t.id));
    if (!pool.length) return;
    const [type, n] = pool[Math.floor(this.r() * pool.length)];
    this.wished.add(type.id);
    this.wish = { type, need: wishCount(this.opts.band, this.opts.level, n - 1, this.r), have: 0 };
    this.events.push({ kind: 'wish', wish: { ...this.wish }, index: this.wishIndex });
  }

  private ask() {
    const w = this.wish!;
    this.question = makeQuestion(this.opts.band, this.opts.level, w.type, w.need, this.opts.seed + 7 * (this.wishIndex + 1));
    this.wish = null;
    this.tries = 0;
    this.askedAt = this.time;
    this.stats.total++;
    this.bubbles = this.question.options.map((value) => ({ x: 0, z: 0, r: 0, value, gone: false }));
    this.placeBubbles();
    this.events.push({ kind: 'question', question: this.question });
  }

  /** The three bubbles in a row in front of the first saucer (never under a beam). */
  private placeBubbles() {
    const R = BEAM[this.level];
    const n = this.saucers.length;
    const cx = this.saucers.reduce((v, s) => v + s.x, 0) / n;
    // All three within reach: `out` is how far the furthest one would be past the edge.
    const edge = ROAM[this.level];
    const out = (x: number, z: number) => Math.hypot(Math.abs(x) + R * 2, z) - edge;
    // In front of the saucer (up the screen), or behind it near the edge of the world.
    const front = Math.min(...this.saucers.map((s) => s.z)) - R * 4.6;
    const back = Math.max(...this.saucers.map((s) => s.z)) + R * 3.6;
    let x0 = cx;
    let z0 = out(cx, front) <= 0 || out(cx, front) <= out(cx, back) ? front : back;
    for (let i = 0; i < 60 && out(x0, z0) > 0; i++) {
      x0 *= 0.92;
      if (i > 20) z0 *= 0.96;
    }
    this.bubbles.forEach((b, i) => {
      b.x = x0 + (i - 1) * R * 2;
      b.z = z0;
      b.r = R * 0.72;
    });
  }

  private popBubbles() {
    const q = this.question;
    if (!q) return;
    const R = BEAM[this.level];
    const near = Math.min(...this.saucers.map((s) => Math.min(...this.bubbles.map((b) => Math.hypot(b.x - s.x, b.z - s.z)))));
    if (near > R * 8) this.placeBubbles();
    // A moment to see them first: nothing pops by accident.
    if (this.time - this.askedAt < 0.7) return;
    for (const b of this.bubbles) {
      if (b.gone || !this.saucers.some((s) => Math.hypot(b.x - s.x, b.z - s.z) < R * 0.6 + b.r * 0.5)) continue;
      if (b.value === q.answer) {
        const firstTry = this.tries === 0;
        this.stats.correct++;
        this.question = null;
        this.bubbles = [];
        this.wishIndex++;
        this.wishAt = this.time + 6;
        this.energy = 1;
        this.events.push({ kind: 'right', question: q, firstTry }, { kind: 'megaready' });
        return;
      }
      b.gone = true;
      this.tries++;
      this.stats.mistakes++;
      this.events.push({ kind: 'wrong', question: q, value: b.value, tries: this.tries });
    }
  }

  /* ───────────── A little help ───────────── */

  /** Where to go when nothing was lifted for a while: the bubble, the wish, else the nearest thing. */
  private findHint() {
    this.hint = null;
    const s = this.saucers[0];
    if (this.question) {
      if (this.tries >= 1) {
        const b = this.bubbles.find((x) => x.value === this.question!.answer);
        if (b) this.hint = { x: b.x, z: b.z };
      }
      return;
    }
    if (this.level < MAX_LEVEL && this.time - this.lastLift < HINT_AFTER && !this.wish) return;
    const near = (ok: (i: Item) => boolean) => {
      let best: Item | null = null;
      let bd = Infinity;
      for (const i of this.items) {
        if (i.state !== 'idle' || !ok(i)) continue;
        const d = Math.hypot(i.x - s.x, i.z - s.z);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      return best;
    };
    const w = this.wish;
    const target = this.level >= MAX_LEVEL ? this.giant : ((w && near((i) => i.type.id === w.type.id)) ?? near((i) => i.type.cls <= this.level && i.type.cls >= this.level - 1) ?? near((i) => i.type.cls <= this.level));
    if (target && target.state === 'idle') this.hint = { x: target.x, z: target.z };
  }

  result(): ZouipStats {
    // Curious pilots who skip the wishes still flew a whole world: that round counts as done.
    const asked = this.stats.correct;
    return { correct: Math.max(1, asked), mistakes: this.stats.mistakes, total: Math.max(1, asked), durationMs: Math.round(this.time * 1000) };
  }
}

/** Seconds after which an object comes out of the fountain, and its flight 0–1 (drawing and tests). */
export function homeFlight(order: number, count: number, finaleT: number): number {
  const start = 1.2 + (1 - order / Math.max(1, count - 1)) * (FINALE_TIME - 4.2);
  return Math.max(0, Math.min(1, (finaleT - start) / 1.9));
}

export const isClass = (n: number): n is SizeClass => Number.isInteger(n) && n >= 1 && n <= 7;
