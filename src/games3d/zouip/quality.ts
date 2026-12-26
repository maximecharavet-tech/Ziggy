/**
 * What the picture may cost, from the best to the lightest. A device that
 * cannot follow goes down within two seconds, and the next flight starts one
 * step above the level it settled on.
 */
export interface Quality {
  /** Pixels of the picture per pixel of the page, at most. */
  ratio: number;
  /** How soon the lighter models are used (1 = when nobody can tell). */
  lod: number;
  /** Shadows are drawn again every n-th image; 0 = none. */
  shadows: 0 | 1 | 2;
  /** See `Look.effects`. */
  effects: 0 | 1 | 2;
}

export const QUALITY: readonly Quality[] = [
  { ratio: 2, lod: 1, shadows: 1, effects: 2 },
  { ratio: 1.6, lod: 1.35, shadows: 1, effects: 2 },
  { ratio: 1.35, lod: 1.7, shadows: 2, effects: 1 },
  { ratio: 1.1, lod: 2.2, shadows: 2, effects: 0 },
  { ratio: 0.9, lod: 2.6, shadows: 0, effects: 0 },
  { ratio: 0.66, lod: 3.2, shadows: 0, effects: 0 },
];

/** Images per second under which the picture gets lighter. */
const SLOW = 46;
/** Phones that save their battery show 30 images per second whatever we do. */
const near30 = (fps: number) => Math.abs(fps - 30) < 2.5;

/** Watches the pace of the images: quickly down when it is slow, never up during a flight. */
export class Pace {
  private images = 0;
  private time = 0;
  private wait = 0.6;
  private before = 0;
  private useless = 0;
  private taken = 0;
  private slow = SLOW;

  /** `raw`: seconds since the last image. Returns how many steps to go down (negative: go back up, it changed nothing). */
  tick(raw: number): number {
    // The page was hidden, or something else froze the device: not a measure.
    if (raw > 0.3) {
      this.images = this.time = 0;
      return 0;
    }
    if (this.wait > 0) {
      this.wait -= raw;
      return 0;
    }
    this.images++;
    this.time += raw;
    if (this.time < 0.8) return 0;
    const fps = this.images / this.time;
    this.images = this.time = 0;
    this.useless = this.before && near30(this.before) && near30(fps) ? this.useless + 1 : 0;
    this.before = 0;
    if (this.useless >= 2) {
      const back = this.taken;
      this.useless = this.taken = 0;
      this.slow = 25;
      this.wait = 0.6;
      return -back;
    }
    if (fps >= this.slow) {
      this.taken = 0;
      return 0;
    }
    const step = fps < this.slow * 0.6 ? 2 : 1;
    this.before = fps;
    this.taken += step;
    this.wait = 0.5;
    return step;
  }
}

const KEY = 'ziggy:zouip:quality';
const last = QUALITY.length - 1;

/** Where a flight starts: what this device managed last time, one step better. */
export function firstQuality(kind: string, rich: boolean): number {
  const best = rich ? 0 : 2;
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { kind?: string; q?: number } | null;
    if (v?.kind === kind && Number.isInteger(v.q)) return Math.min(last, Math.max(best, v.q! - 1));
  } catch {
    /* no storage: start from the best */
  }
  return best;
}

export function keepQuality(kind: string, q: number): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ kind, q }));
  } catch {
    /* ignore */
  }
}
