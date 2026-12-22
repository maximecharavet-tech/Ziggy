/**
 * Builds a guided call from the child's details: a list of steps the call
 * player runs (Santa speaks clips, listens for the child's answer on the
 * device, plays sound effects). Pure and deterministic for a given seed.
 */
import type { SantaChild, SantaSceneHandle } from './types';
import { giftById } from '@/data/santa/gifts';
import { proudById } from '@/data/santa/proud';

export type CallKind = 'liste' | 'nouvelles' | 'veille' | 'merci' | 'message';
export type Expression = Parameters<SantaSceneHandle['setExpression']>[0];

export type CallStep =
  | { t: 'say'; clips: string[]; expr?: Expression }
  | { t: 'listen'; ms: number }
  | { t: 'sfx'; id: 'bells' | 'reindeer' }
  | { t: 'ai' }
  | { t: 'end'; reason: 'done' | 'preview' };

export const CALL_KINDS: CallKind[] = ['liste', 'nouvelles', 'veille', 'merci'];

/** The video calls that make sense at a moment: no "I'm making your toys" once Christmas is over. */
export function callKindsAt(done: boolean): CallKind[] {
  return done ? ['merci'] : ['liste', 'nouvelles', 'veille'];
}

const line = (id: string) => `line:${id}`;
/** The clip that tells the child, before the live AI part, that Santa's live answers are made by an AI. */
export const LIVE_DISCLOSURE = 'live:ai.disclose';
const say = (ids: string[], expr?: Expression): CallStep => ({ t: 'say', clips: ids, expr });
const listen = (ms = 6000): CallStep => ({ t: 'listen', ms });

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A different generic reaction each time (no immediate repeat). */
function reactions(seed: number) {
  const next = rand(seed);
  const pool = [1, 2, 3, 4, 5, 6];
  let last = 0;
  return () => {
    let n = pool[Math.floor(next() * pool.length)];
    if (n === last) n = (n % pool.length) + 1;
    last = n;
    return line(`react.${n}`);
  };
}

function nameClip(child: SantaChild, variant: 'hello' | 'bye' | 'plain') {
  return `name:${variant}:${child.name}`;
}

/** The child's wishes Santa reads out (up to 3, known gifts only). */
export function spokenWishes(child: SantaChild, max = 3): string[] {
  return child.wishes.filter((id) => giftById(id)).slice(0, max);
}

export function buildCall(kind: CallKind, child: SantaChild, opts: { preview?: boolean; ai?: boolean; seed?: number; scheduled?: boolean; done?: boolean } = {}): CallStep[] {
  const seed = opts.seed ?? 7;
  const react = reactions(seed);
  const giftReact = rand(seed + 1);
  const wishes = spokenWishes(child);
  const proud = proudById(child.proud);
  const steps: CallStep[] = [];

  if (kind === 'message') {
    steps.push(say([nameClip(child, 'hello'), line('msg.open')], 'wave'));
    if (opts.scheduled) steps.push(say([line('sched.open')], 'laugh'));
    if (opts.done) {
      // Christmas is over: Santa is back home (no more toys to make, no list to talk about).
      steps.push(say([line('after.open')], 'laugh'));
      steps.push(say([line(child.letterSentAt || child.thanksSentAt ? 'after.letter' : 'after.nap')]));
      steps.push(say([line('after.close'), line('close.hohoho')], 'wave'));
      steps.push({ t: 'end', reason: 'done' });
      return steps;
    }
    steps.push(say([line(child.letterSentAt ? 'msg.letter' : 'msg.noLetter')], 'laugh'));
    steps.push(say([line('msg.busy')]));
    steps.push(say([line('msg.close'), nameClip(child, 'bye')], 'wave'));
    steps.push({ t: 'end', reason: 'done' });
    return steps;
  }

  // Every call opens the same warm way.
  steps.push(say([line('open.hohoho'), nameClip(child, 'hello')], 'wave'));
  if (opts.scheduled) steps.push(say([line('sched.open')], 'laugh'));
  steps.push(say([line('open.hear')], 'listen'), listen(5000), say([line('open.hear.react')], 'laugh'));

  if (kind === 'liste') {
    steps.push(say([`age:${child.age}`]));
    if (opts.preview) {
      steps.push(say([line('list.letter')], 'write'));
      if (wishes[0]) steps.push(say([`gift:${wishes[0]}`, line(`gift.react.${1 + Math.floor(giftReact() * 4)}`)], 'write'));
      steps.push(say([line('preview.sleigh'), nameClip(child, 'bye')], 'wave'));
      steps.push({ t: 'end', reason: 'preview' });
      return steps;
    }
    if (wishes.length) {
      steps.push(say([line('list.letter'), line('list.read')], 'write'));
      for (const id of wishes) steps.push(say([`gift:${id}`, line(`gift.react.${1 + Math.floor(giftReact() * 4)}`)], 'write'));
      if (child.wishes.length > wishes.length) steps.push(say([line('list.more')], 'laugh'));
      steps.push(say([line('list.which')], 'listen'), listen(), say([line('list.which.react')], 'laugh'));
    } else {
      steps.push(say([line('list.noLetter')], 'listen'), listen(), say([line('list.noLetter.react')], 'write'));
    }
    steps.push(say([line('heart.ask')], 'listen'), listen(7000), say([line('heart.react')], 'laugh'));
    if (proud) steps.push(say([line('proud.intro'), `proud:${proud.id}`, line('proud.bravo')], 'wink'));
    steps.push(say([line('ziggy.hello')], 'wave'));
    steps.push(say([line('reindeer.ask')]), { t: 'sfx', id: 'reindeer' }, say([line('reindeer.after')], 'laugh'));
  }

  if (kind === 'nouvelles') {
    if (opts.preview) {
      steps.push(say([line('news.open'), line('news.snow')], 'laugh'));
      steps.push(say([line('preview.sleigh'), nameClip(child, 'bye')], 'wave'));
      steps.push({ t: 'end', reason: 'preview' });
      return steps;
    }
    steps.push(say([line('news.open'), line('news.snow')], 'laugh'));
    steps.push(say([line('news.color.ask')], 'listen'), listen(), say([line('news.color.react')], 'write'));
    steps.push(say([line('news.reindeer')], 'laugh'), { t: 'sfx', id: 'bells' });
    steps.push(say([line('news.cookie.ask')], 'listen'), listen(), say([line('news.cookie.react')], 'wink'));
    if (proud) steps.push(say([line('proud.intro'), `proud:${proud.id}`, line('proud.bravo')], 'wink'));
    steps.push(say([line('news.joke.ask')], 'listen'), listen(9000), say([line('news.joke.react')], 'laugh'));
    steps.push(say([react()], 'laugh'));
  }

  if (kind === 'veille') {
    if (opts.preview) {
      steps.push(say([line('eve.open')], 'laugh'));
      steps.push(say([line('preview.sleigh'), nameClip(child, 'bye')], 'wave'));
      steps.push({ t: 'end', reason: 'preview' });
      return steps;
    }
    steps.push(say([line('eve.open')], 'laugh'), { t: 'sfx', id: 'bells' });
    if (wishes.length) steps.push(say([line('eve.list'), ...wishes.slice(0, 2).map((id) => `gift:${id}`)], 'write'));
    steps.push(say([line('eve.carrot.ask')], 'listen'), listen(), say([line('eve.carrot.react')], 'laugh'));
    steps.push(say([line('eve.sleep')], 'listen'), listen(4000), say([line('eve.sleep.react')], 'wink'));
    steps.push(say([line('eve.close'), nameClip(child, 'bye')], 'wave'));
    steps.push({ t: 'end', reason: 'done' });
    return steps;
  }

  if (kind === 'merci') {
    steps.push(say([line('after.open')], 'laugh'), { t: 'sfx', id: 'bells' }, say([line('after.nap')], 'laugh'));
    if (opts.preview) {
      // not `preview.sleigh`: the sleigh is parked and the reindeer are asleep
      steps.push(say([line('after.close'), line('close.hohoho')], 'wave'));
      steps.push({ t: 'end', reason: 'preview' });
      return steps;
    }
    if (child.letterSentAt || child.thanksSentAt) steps.push(say([line('after.letter')], 'write'));
    steps.push(say([line('after.best.ask')], 'listen'), listen(8000), say([line('after.best.react')], 'laugh'));
    if (proud) steps.push(say([line('proud.intro'), `proud:${proud.id}`, line('proud.bravo')], 'wink'));
    steps.push(say([line('after.thanks.ask')], 'listen'), listen(7000), say([line('after.thanks.react')], 'laugh'));
    steps.push(say([line('ziggy.hello')], 'wave'));
    if (opts.ai) steps.push(say([LIVE_DISCLOSURE, line('ai.intro')], 'listen'), { t: 'ai' });
    steps.push(say([line('after.close'), line('close.hohoho')], 'wave'));
    steps.push({ t: 'end', reason: 'done' });
    return steps;
  }

  // The live part opens with Santa saying his live answers are made by an AI (EU AI Act art. 50).
  if (opts.ai) steps.push(say([LIVE_DISCLOSURE, line('ai.intro')], 'listen'), { t: 'ai' });
  steps.push(say([line('close.work'), line('close.keep')]));
  steps.push(say([nameClip(child, 'bye'), line('close.hohoho')], 'wave'));
  steps.push({ t: 'end', reason: 'done' });
  return steps;
}

/** Every clip a call needs, to fetch them all while the phone rings. */
export function callClips(steps: CallStep[]): string[] {
  return [...new Set(steps.flatMap((s) => (s.t === 'say' ? s.clips : [])))];
}

/** A stable seed from a scheduled call's id, so the clips stored in advance are exactly the ones the call plays. */
export function seedFromId(id: string): number {
  let h = 7;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return h;
}
