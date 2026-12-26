import type { WorldId } from '../catalog';
import type { Drum, Mallet } from './waves';

/**
 * Five original tunes, one per world, written as text: chords and notes are
 * degrees of a major scale (1…7, `'` an octave up, `,` an octave down, `.`
 * nothing new). Each has two parts of eight bars, played A A B A. The band
 * grows with the saucer, gets quiet and dreamy at night, and plays everything
 * a tone higher when everybody goes home.
 */

export type Instrument = Mallet | 'pluck' | 'nylon' | 'whistle' | 'horn' | 'strings';

export interface Tune {
  bpm: number;
  /** Eighths in a bar: 8, or 6 for a waltz. */
  bar: 6 | 8;
  /** How late the second eighth of each beat comes, 0–0.34 of an eighth. */
  swing: number;
  /** Semitones above middle C. */
  key: number;
  chords: { a: string; b: string };
  /** One line per bar, one word per eighth. */
  tune: { a: string[]; b: string[] };
  lead: Instrument;
  /** The melody at night, one octave higher. */
  night: Instrument;
  comp: Instrument;
  /** Eighths on which the chord is struck. */
  strum: string;
  /** 1 root, 3 third, 5 fifth, 8 octave, a = the note just under the next root. */
  bass: string;
  /** Sixteenths. */
  drums: Partial<Record<Drum, string>>;
}

export const TUNES: Record<WorldId, Tune> = {
  // A stroll between the strawberries: ukulele and marimba.
  jardin: {
    bpm: 116,
    bar: 8,
    swing: 0.14,
    key: 0,
    chords: { a: '1 6m 4 5 1 6m 4/5 1', b: '4 1 2m 5 4 1 2m 5' },
    tune: {
      a: ["5 . 5 3 5 . 6 5", "3 . 3 1 3 . 5 3", "4 . 4 6 1' . 6 4", '5 4 3 2 5 . . .', "5 . 5 3 5 . 6 5", "3 . 5 6 1' . 7 6", "4 6 1' 6 7 . 2' 7", "1' . 5 . 1' . . ."],
      b: ["6 . . 4 6 . 1' .", '5 . . 3 5 . . .', '4 . . 2 4 . 6 .', '5 . 4 3 2 . . .', "6 . . 4 6 1' 2' 1'", "5 . 3 5 1' . . .", "2' . 1' 6 4 . 6 1'", "7 . 6 . 5 . 2' ."],
    },
    lead: 'marimba',
    night: 'glock',
    comp: 'pluck',
    strum: '. . x x . . x .',
    bass: '1 . . . 5 . . 5',
    drums: { kick: 'x.......x.......', clap: '....x.......x...', shaker: 'x.x.x.x.x.x.x.x.' },
  },
  // A swinging walk down the avenue: muted trumpet and walking bass.
  ville: {
    bpm: 126,
    bar: 8,
    swing: 0.32,
    key: 5,
    chords: { a: '1 67 2m7 57 1 67 2m7/57 1', b: '4 4 1 1 2m7 57 1/67 2m7/57' },
    tune: {
      a: ['3 . 5 . 3 5 . 6', '5 . 3 . 6, . . .', "4 . 6 . 4 6 . 1'", '7 . 5 . 4 . 2 .', '3 . 5 . 3 5 . 6', "5 . 6 . 3' . 6 .", '4 . 2 4 7, . 2 4', '3 . 1 . 1 . . .'],
      b: ["6 . . 6 1' . 6 4", '6 . . 4 . . . .', '5 . . 5 3 5 . 3', '5 . . 3 . . . .', "4 . 6 . 1' . 6 .", "7 . 5 . 2' . 7 .", "1' . 5 3 6 . 5 3", '2 . 4 6 5 . 7, .'],
    },
    lead: 'horn',
    night: 'whistle',
    comp: 'nylon',
    strum: '. . x . . . x x',
    bass: '1 . 3 . 5 . a .',
    drums: { kick: 'x.......x.......', snare: '....x.......x...', hat: 'x...x.x.x...x.x.' },
  },
  // Steel drums in the sun.
  plage: {
    bpm: 104,
    bar: 8,
    swing: 0,
    key: 7,
    chords: { a: '1 4 5 1 1 4 5 1', b: '6m 3m 4 5 6m 3m 4/5 1' },
    tune: {
      a: ['1 . 3 5 . 5 3 .', "4 . 6 1' . 1' 6 .", "5 . 7 2' . 2' 7 .", "1' . 7 6 5 . 3 .", '1 . 3 5 . 5 3 .', "4 . 6 1' . 1' 6 .", "2' . 1' 7 5 . 7 .", "1' . . 5 1' . . ."],
      b: ["3' . . 1' 6 . 1' .", '7 . . 5 3 . 5 .', "6 . . 4 1' . 6 .", "5 . 6 7 2' . . .", "3' . . 1' 6 . 1' .", "7 . . 5 7 . 2' .", "1' . 6 4 5 . 7 2'", "1' . . . 1' . . ."],
    },
    lead: 'steel',
    night: 'whistle',
    comp: 'nylon',
    strum: '. x . x . x . x',
    bass: '1 . . 5 . . 8 .',
    drums: { kick: 'x..x....x..x....', conga: '..x..x.x..x..x.x', shaker: 'x.xxx.xxx.xxx.xx' },
  },
  // A music box that waltzes in the snow.
  neige: {
    bpm: 144,
    bar: 6,
    swing: 0,
    key: 2,
    chords: { a: '1 5 6m 3m 4 1 5 1', b: '4 1 2m 5 4 1 5 1' },
    tune: {
      a: ["5 . 3' . 2' .", "2' . 7 . 5 .", "1' . 3 . 6 .", '7 . 5 . 3 .', "4 . 6 . 1' .", "3' . 1' . 5 .", "2' . 7 . 2' .", "1' . . . . ."],
      b: ["6 5 6 . 1' .", "5 3 5 . 1' .", '4 3 4 . 6 .', '5 4 5 . 7 .', "6 5 6 . 1' .", "3' . 1' . 5 .", "2' . 7 . 5 .", "1' . . . . ."],
    },
    lead: 'box',
    night: 'glock',
    comp: 'nylon',
    strum: '. . x . x .',
    bass: '1 . . . . .',
    drums: { kick: 'x...........', jingle: 'x...x...x...', wood: '......x.x...' },
  },
  // Floating between the planets.
  espace: {
    bpm: 108,
    bar: 8,
    swing: 0,
    key: 0,
    chords: { a: '4 5 3m 6m 4 5 1 1', b: '2m 3m 4 5 2m 3m 4 5' },
    tune: {
      a: ["1' . . . 6 . . .", "7 . . . 5 . 2' .", "3' . . 7 5 . . .", "1' . . . 6 . . .", "4' . 3' . 1' . 6 .", "2' . 1' . 7 . 5 .", "5 . . 3' . . 2' .", "1' . . . . . . ."],
      b: ['6 . 4 . 2 . 4 .', '7 . 5 . 3 . 5 .', "1' . 6 . 4 . 6 .", "2' . 7 . 5 . 7 .", "4' . . 2' 6 . . .", "3' . . 7 5 . . .", "1' . 2' . 4' . 3' .", "2' . . . 5' . . ."],
    },
    lead: 'whistle',
    night: 'glock',
    comp: 'marimba',
    strum: 'x . x . x . x .',
    bass: '1 . . 1 . . 8 .',
    drums: { kick: 'x.......x.......', hat: '..x...x...x...x.', tom: '..........x.x...' },
  },
};

const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/** Semitones above the key note. */
export function degree(word: string): number | null {
  const m = /^([1-7])([',]*)$/.exec(word);
  if (!m) return null;
  return MAJOR[Number(m[1]) - 1] + [...m[2]].reduce((n, c) => n + (c === "'" ? 12 : -12), 0);
}

/** A chord as semitones above the key note, root first. */
export function chord(word: string): number[] {
  const m = /^([1-7])(m?)(7?)$/.exec(word);
  if (!m) throw new Error(`chord ${word}`);
  const root = MAJOR[Number(m[1]) - 1];
  return [root, root + (m[2] ? 3 : 4), root + 7, ...(m[3] ? [root + 10] : [])];
}

/** The chord at each half bar. */
export const chordsOf = (line: string): [number[], number[]][] =>
  line.split(' ').map((w) => {
    const [a, b = a] = w.split('/');
    return [chord(a), chord(b)];
  });

export interface Bar {
  chords: [number[], number[]];
  /** Melody, one place per eighth: semitones above the key note, or null. */
  notes: (number | null)[];
}

/** The 32 bars of a tune: A A B A. */
export function barsOf(t: Tune): Bar[] {
  const part = (p: 'a' | 'b'): Bar[] => {
    const c = chordsOf(t.chords[p]);
    return t.tune[p].map((line, i) => ({ chords: c[i], notes: line.split(' ').map(degree) }));
  };
  const [a, b] = [part('a'), part('b')];
  return [...a, ...a, ...b, ...a];
}

/** A second voice under the melody: the nearest note of the chord, at least a third below. */
export function under(note: number, c: readonly number[]): number {
  for (let n = note - 3; n > note - 13; n--) if (c.some((x) => (((n - x) % 12) + 12) % 12 === 0)) return n;
  return note - 12;
}
