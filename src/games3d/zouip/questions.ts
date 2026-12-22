import { rng } from '../kit/rng';
import type { LearningSkill } from '@/lib/learning/skills';
import type { L } from '@/lib/i18n-text';
import type { ItemType } from './catalog';

/** Ziggy's wishes: "catch 3 frogs", then a question answered by flying over a bubble. */

export type Band = 'little' | 'middle' | 'big';
export type Locale = 'fr' | 'en';

export const SKILL_BY_BAND: Record<Band, LearningSkill> = { little: 'counting', middle: 'addition', big: 'multiplication' };

export interface Question {
  /** Shown above the bubbles. */
  label: string;
  say: L;
  hint: L;
  answer: number;
  options: [number, number, number];
}

const VOWEL = /^[aeiouyàâéèêëîïôöùûüœæ]/i;
/** « de grenouilles », « d’escargots ». */
export const deFr = (noun: string) => (VOWEL.test(noun) ? `d’${noun}` : `de ${noun}`);

/** How many of an object Ziggy asks for (at least 2; the caller checks that enough are left). */
export function wishCount(band: Band, level: number, left: number, r: () => number): number {
  const [lo, hi] = band === 'little' ? [2, level >= 2 ? 5 : 3] : band === 'middle' ? [3, 6] : [4, 7];
  return Math.max(2, Math.min(left, lo + Math.floor(r() * (hi - lo + 1))));
}

export const wishLine = (t: ItemType, n: number): L => ({
  fr: `J’ai envie de ${n} ${t.many.fr} ! Tu m’en attrapes ?`,
  en: `I would love ${n} ${t.many.en}! Can you catch them for me?`,
});

function threeOptions(answer: number, r: () => number, near: number[]): [number, number, number] {
  const set = new Set<number>([answer]);
  for (const d of near) if (set.size < 3 && answer + d > 0) set.add(answer + d);
  for (let k = 1; set.size < 3; k++) set.add(answer + k);
  const out = [...set];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out as [number, number, number];
}

/** The question about what was just caught (`n` objects of type `t`). */
export function makeQuestion(band: Band, level: number, t: ItemType, n: number, seed: number): Question {
  const r = rng(seed);
  const side = r() < 0.5 ? 1 : -1;
  if (band === 'little') {
    return {
      label: `${t.emoji} ?`,
      say: { fr: `Miam ! Ça fait combien ${deFr(t.many.fr)} pour moi ?`, en: `Yum! How many ${t.many.en} did you catch for me?` },
      hint: { fr: `Comptons ensemble : ${Array.from({ length: n }, (_, i) => i + 1).join(', ')}.`, en: `Let’s count together: ${Array.from({ length: n }, (_, i) => i + 1).join(', ')}.` },
      answer: n,
      options: threeOptions(n, r, [side, -side, 2]),
    };
  }
  if (band === 'middle') {
    const max = level >= 3 ? 9 : 5;
    const minus = level >= 2 && r() < 0.45 && n >= 3;
    const b = minus ? 1 + Math.floor(r() * (n - 1)) : 1 + Math.floor(r() * max);
    const answer = minus ? n - b : n + b;
    return {
      label: `${n} ${minus ? '−' : '+'} ${b} = ?`,
      say: minus
        ? { fr: `J’ai ${n} ${t.many.fr}. Si j’en rends ${b}, combien m’en reste-t-il ?`, en: `I have ${n} ${t.many.en}. If I give ${b} back, how many are left?` }
        : { fr: `J’ai ${n} ${t.many.fr}. Et si j’en attrape encore ${b} ? Combien en tout ?`, en: `I have ${n} ${t.many.en}. What if I catch ${b} more? How many altogether?` },
      hint: minus
        ? { fr: `Pars de ${n} et recule de ${b}.`, en: `Start at ${n} and step back ${b}.` }
        : { fr: `Pars de ${Math.max(n, b)} et avance de ${Math.min(n, b)}.`, en: `Start at ${Math.max(n, b)} and step forward ${Math.min(n, b)}.` },
      answer,
      options: threeOptions(answer, r, [side, side * 2, -side]),
    };
  }
  const top = level >= 4 ? 9 : level >= 2 ? 6 : 5;
  const b = 2 + Math.floor(r() * (top - 1));
  const answer = n * b;
  return {
    label: `${n} × ${b} = ?`,
    say: { fr: `Imagine ${b} soucoupes avec ${n} ${t.many.fr} chacune. Combien en tout ?`, en: `Imagine ${b} saucers with ${n} ${t.many.en} each. How many altogether?` },
    hint: { fr: `${n} fois ${b}, c’est ${n} fois ${b - 1}, qui fait ${n * (b - 1)}, plus encore ${n}.`, en: `${n} times ${b} is ${n} times ${b - 1}, which makes ${n * (b - 1)}, plus ${n} more.` },
    answer,
    options: threeOptions(answer, r, [side * n, -side * n, side * b]),
  };
}
