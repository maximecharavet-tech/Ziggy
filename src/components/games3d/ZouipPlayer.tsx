'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useLocale } from 'next-intl';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from '@/i18n/navigation';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { useBackLayer } from '@/lib/back-layer';
import type { Flight, ZouipGame, ZouipState } from '@/games3d/zouip/ZouipGame';
import { SoundGate } from '@/games3d/kit/sound-gate';
import type { ZouipEvent } from '@/games3d/zouip/engine';
import { ALBUM_TOTAL, PAINTS, WORLDS, paintsFor, type ZouipWorld } from '@/games3d/zouip/catalog';
import { SKILL_BY_BAND, wishLine, type Band, type Question } from '@/games3d/zouip/questions';
import { addToAlbum, makeZouipStore, type ZouipSave } from '@/games3d/zouip/save';
import { getMemory, useHydrated } from '@/lib/world/store';
import { maxDifficulty, readAloudOn } from '@/lib/world/memory';
import { finishExtraGame } from '@/lib/world/play';
import type { RoundOutcome } from '@/lib/world/engine';
import { speakSequence, stopSpeaking, unlockAudio } from '@/lib/voice';
import { tr, type L } from '@/lib/i18n-text';
import { SayButton } from '@/components/arcade/read-aloud';
import { MagicMoments, MomentChips } from '@/components/world/MagicMoments';
import { MascotCutout } from '@/components/ziggy/Mascot';
import { Ziggy3D } from '@/components/ziggy3d/Ziggy3D';
import { isTv, useTvStepFocus } from './tv-step-focus';
import { ZouipLoading } from './ZouipLoading';
import { ZouipGesture, type Pointer } from './ZouipGesture';
import styles from './zouip.module.css';

const T = {
  title: { fr: 'Ziggy Zouip !', en: 'Ziggy Zouip!' },
  teaser: {
    fr: 'Pilote la soucoupe de Ziggy et soulève tout ! Plus tu attrapes, plus elle grandit : d’abord les fraises, puis les vaches, puis les maisons…',
    en: 'Fly Ziggy’s saucer and lift everything! The more you catch, the bigger it grows: first strawberries, then cows, then houses…',
  },
  how: { fr: 'Glisse ton doigt : la soucoupe le suit. À la fin, tout le monde rentre à la maison.', en: 'Slide your finger: the saucer follows it. At the end, everyone goes back home.' },
  howFinger: { fr: 'Glisse ton doigt : la soucoupe le suit.', en: 'Slide your finger: the saucer follows it.' },
  howMouse: { fr: 'Bouge la souris : la soucoupe la suit.', en: 'Move the mouse: the saucer follows it.' },
  howRemote: { fr: 'Pilote la soucoupe avec les flèches !', en: 'Fly the saucer with the arrows!' },
  pick: { fr: 'Choisis un monde', en: 'Pick a world' },
  one: { fr: 'Je joue tout seul', en: 'One pilot' },
  two: { fr: 'On joue à deux', en: 'Two pilots' },
  twoHow: { fr: 'À deux : un doigt chacun, ou les flèches et les touches Z Q S D.', en: 'Two pilots: one finger each, or the arrows and the W A S D keys.' },
  loading: { fr: 'La soucoupe décolle…', en: 'The saucer is taking off…' },
  back: { fr: 'Retour', en: 'Back' },
  pause: { fr: 'Pause', en: 'Pause' },
  resume: { fr: 'On repart !', en: 'Let’s go again!' },
  paused: { fr: 'La soucoupe t’attend…', en: 'The saucer is waiting for you…' },
  music: { fr: 'Musique', en: 'Music' },
  mega: { fr: 'Méga-Zouip', en: 'Mega Zouip' },
  size: { fr: 'Taille de la soucoupe', en: 'Saucer size' },
  end: { fr: 'Tout le monde est rentré à la maison !', en: 'Everyone is back home!' },
  caught: { fr: 'choses soulevées', en: 'things lifted' },
  fresh: { fr: 'Nouveau dans ton album', en: 'New in your album' },
  again: { fr: 'Encore un vol', en: 'Fly again' },
  worlds: { fr: 'Un autre monde', en: 'Another world' },
  album: { fr: 'Mon album', en: 'My album' },
  close: { fr: 'Fermer', en: 'Close' },
  paint: { fr: 'Ma soucoupe', en: 'My saucer' },
  unknown: { fr: 'À découvrir', en: 'To discover' },
  noWebgl: { fr: 'Ce jeu en 3D a besoin de WebGL, qui n’est pas disponible sur cet appareil.', en: 'This 3D game needs WebGL, which this device does not support.' },
  trouble: { fr: 'Oups, la soucoupe a calé ! On réessaie ?', en: 'Oops, the saucer stalled! Shall we try again?' },
  retry: { fr: 'On réessaie !', en: 'Try again!' },
  bubble: { fr: 'Vole vers la bonne bulle !', en: 'Fly to the right bubble!' },
  tooBig: { fr: 'Trop gros pour l’instant ! Attrape d’abord des choses plus petites.', en: 'Too big for now! Catch smaller things first.' },
  ready: { fr: 'Le Méga-Zouip est prêt ! Appuie sur l’éclair !', en: 'The Mega Zouip is ready! Press the lightning!' },
  giant: { fr: 'On est immenses ! Suis la flèche jaune : il reste un géant à soulever !', en: 'We are huge! Follow the yellow arrow: there is one giant left to lift!' },
  race: { fr: 'Une course ! Passe dans tous les anneaux !', en: 'A race! Fly through all the rings!' },
  raceWon: { fr: 'Tous les anneaux ! Quel pilote !', en: 'All the rings! What a pilot!' },
  shower: { fr: 'Une pluie d’étoiles ! Attrape-les !', en: 'A star shower! Catch them!' },
  skyGiant: { fr: 'On est gigantesques ! Suis la flèche : le géant du ciel nous attend !', en: 'We are gigantic! Follow the arrow: the giant of the sky is waiting!' },
  next: { fr: 'Monde suivant', en: 'Next world' },
  gold: { fr: 'Oh ! Un ami doré ! Quelle trouvaille !', en: 'Oh! A golden friend! What a find!' },
} satisfies Record<string, L>;

const GROW: L[] = [
  { fr: 'On grandit !', en: 'We are growing!' },
  { fr: 'Encore plus grand !', en: 'Even bigger!' },
  { fr: 'Ouah, regarde-nous !', en: 'Wow, look at us!' },
  { fr: 'Zouip ! On est énormes !', en: 'Zouip! We are enormous!' },
  { fr: 'Même les maisons, maintenant !', en: 'Even houses now!' },
];
const YES: L[] = [
  { fr: 'Oui ! Bravo !', en: 'Yes! Well done!' },
  { fr: 'Super, c’est ça !', en: 'Great, that’s it!' },
  { fr: 'Génial, tu as trouvé !', en: 'Brilliant, you got it!' },
];
const HOPLA: L = { fr: 'Pop ! Essaie une autre bulle.', en: 'Pop! Try another bubble.' };
const BANDS: Band[] = ['little', 'middle', 'big'];

function webglOk() {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

async function canvasFont(): Promise<string> {
  const fam = getComputedStyle(document.documentElement).getPropertyValue('--font-fredoka').trim();
  const font = fam ? `${fam}, ui-rounded, system-ui, sans-serif` : 'ui-rounded, system-ui, sans-serif';
  try {
    await Promise.race([document.fonts.load(`bold 64px ${font}`), new Promise((r) => setTimeout(r, 1500))]);
  } catch {
    /* the system font will do */
  }
  return font;
}

/** How this child steers: it decides what is shown and said at the start. */
function pointerNow(): Pointer {
  if (isTv()) return 'remote';
  return window.matchMedia?.('(pointer: coarse)').matches ? 'finger' : 'mouse';
}
const HOW: Record<Pointer, L> = { finger: T.howFinger, mouse: T.howMouse, remote: T.howRemote };

const itemOf = (id: string) => WORLDS.flatMap((w) => w.items).find((i) => i.id === id);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const questionLines = (q: Question, locale: string) => [tr(q.say, locale), tr(T.bubble, locale)];

export function ZouipPlayer() {
  const locale = useLocale() === 'fr' ? 'fr' : 'en';
  const hydrated = useHydrated();
  const reduce = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<ZouipGame | null>(null);
  const store = useRef<ReturnType<typeof makeZouipStore> | null>(null);
  const [save, setSave] = useState<ZouipSave>({ album: [], paint: PAINTS[0].id, flown: [] });
  const saveRef = useRef(save);
  const [phase, setPhase] = useState<'intro' | 'loading' | 'play' | 'result' | 'trouble'>('intro');
  const [world, setWorld] = useState<ZouipWorld>(WORLDS[0]);
  const [players, setPlayers] = useState<1 | 2>(1);
  const [state, setState] = useState<ZouipState | null>(null);
  const [toast, setToast] = useState<{ text: string; id: number; big?: boolean } | null>(null);
  const [combo, setCombo] = useState<{ n: number; id: number } | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<RoundOutcome | null>(null);
  const [music, setMusic] = useState(true);
  const [album, setAlbum] = useState(false);
  const [supported, setSupported] = useState(true);
  const [flights, setFlights] = useState(0);
  const talk = useRef({ busy: 0, n: 0 });
  const gone = useRef(false);
  /** Each flight has its own canvas: a graphics chip that gave up never spoils the next one. */
  const [stage, setStage] = useState(0);
  const [done, setDone] = useState(0);
  const [pointer, setPointer] = useState<Pointer>('finger');
  const sound = useRef<SoundGate | null>(null);
  /** The flight being prepared: a newer one, or leaving, cancels it. */
  const ticket = useRef(0);
  /** WebGPU disappointed on this device: WebGL for the rest of the visit. */
  const plain = useRef(false);
  const musicRef = useRef(true);

  useEffect(() => {
    setSupported(webglOk());
    store.current = makeZouipStore();
    const s = store.current.load();
    saveRef.current = s;
    setSave(s);
  }, []);

  const keep = useCallback((patch: Partial<ZouipSave>) => {
    saveRef.current = { ...saveRef.current, ...patch };
    setSave(saveRef.current);
    store.current?.save(saveRef.current);
  }, []);

  /** `now`: cuts what is being said. Otherwise said only if Ziggy is silent (small talk). */
  const say = useCallback(
    (lines: string[], now = true, always = false) => {
      if (!always && !readAloudOn(getMemory())) return;
      if (!now && talk.current.busy) return;
      const id = ++talk.current.n;
      talk.current.busy = id;
      game.current?.duck(true);
      void speakSequence('zouip', lines, locale).finally(() => {
        if (talk.current.busy !== id) return;
        talk.current.busy = 0;
        game.current?.duck(false);
      });
    },
    [locale]
  );
  const pop = useCallback((text: string, big = false) => setToast({ text, id: Date.now() + Math.random(), big }), []);

  const onEvent = useCallback(
    (w: ZouipWorld, e: ZouipEvent) => {
      switch (e.kind) {
        case 'zouip': {
          const { type } = e.item;
          if (e.fresh) {
            // A page of the album is kept at once: stopping now loses nothing.
            keep({ album: addToAlbum(saveRef.current.album, [type.id]) });
            if (type.golden) {
              pop(`${type.emoji} ${tr(T.gold, locale)}`, true);
              say([tr(T.gold, locale)]);
            } else {
              pop(`${type.emoji} ${cap(tr(type.one, locale))}`);
              say([`${cap(tr(type.one, locale))}${locale === 'fr' ? ' ' : ''}!`], false);
            }
          } else if (e.combo > 0 && e.combo % 10 === 0) setCombo({ n: e.combo, id: Date.now() });
          break;
        }
        case 'toobig':
          if (e.first) say([tr(T.tooBig, locale)], false);
          break;
        case 'grow': {
          if (e.level === 8) break; // the sky opens: said with it
          const line = e.level === 7 ? T.giant : e.level === 10 ? T.skyGiant : GROW[(e.level - 2) % GROW.length];
          pop(tr(line, locale), true);
          say([tr(line, locale)], e.level === 7 || e.level === 10);
          break;
        }
        case 'wish':
          say([tr(wishLine(e.wish.type, e.wish.need), locale)], true, true);
          break;
        case 'wishstep':
          if (e.wish.have < e.wish.need) say([String(e.wish.have)], false);
          break;
        case 'question':
          say(questionLines(e.question, locale), true, true);
          break;
        case 'right': {
          const line = tr(YES[e.question.answer % YES.length], locale);
          pop(`${line} ${e.question.answer} ⭐`, true);
          say([line, tr(T.ready, locale)]);
          break;
        }
        case 'wrong':
          pop(tr(HOPLA, locale));
          say([tr(HOPLA, locale), tr(e.question.hint, locale)], true, true);
          break;
        case 'giant':
          pop(`${e.item.type.emoji} ZOUIIIP\u00a0!`, true);
          break;
        case 'sky':
          pop(tr(w.bravo, locale), true);
          say([tr(w.bravo, locale)]);
          break;
        case 'race':
          pop(`⭕ ${tr(T.race, locale)}`, true);
          say([tr(T.race, locale)], true, true);
          break;
        case 'racewon':
          pop(`⭕ ${tr(T.raceWon, locale)}`, true);
          say([tr(T.raceWon, locale)]);
          break;
        case 'shower':
          pop(`🌠 ${tr(T.shower, locale)}`, true);
          say([tr(T.shower, locale)], false);
          break;
        case 'home':
          pop(tr(w.hooray, locale), true);
          say([tr(w.hooray, locale), tr(T.end, locale)]);
          break;
      }
    },
    [keep, locale, pop, say]
  );

  /**
   * Builds the world on a new canvas and flies. `flight`: goes on with it (the graphics chip gave up).
   * Nothing here asks the child to understand a computer: WebGPU, then WebGL, then a friendly "shall we try again?".
   */
  const launch = async (w: ZouipWorld, flight: Flight | null = null, tries = 0): Promise<void> => {
    const mine = ++ticket.current;
    const late = () => gone.current || ticket.current !== mine;
    game.current?.dispose();
    game.current = null;
    flushSync(() => {
      setStage((n) => n + 1);
      setDone(0);
      setPhase('loading');
    });
    const m = getMemory();
    const band = (BANDS.includes(m.age as Band) ? m.age : 'middle') as Band;
    const skill = SKILL_BY_BAND[band];
    const reduceMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const query = new URLSearchParams(window.location.search).get('gpu');
    try {
      const [{ ZouipGame }, font] = await Promise.all([import('@/games3d/zouip/ZouipGame'), canvasFont()]);
      const el = canvas.current;
      if (late() || !el) return flight?.sim.dispose();
      const made = await ZouipGame.create(
        el,
        {
          world: w,
          band,
          level: Math.min(m.skills[skill]?.difficulty ?? 1, maxDifficulty(m)),
          players,
          album: new Set(saveRef.current.album),
          paint: PAINTS.find((p) => p.id === saveRef.current.paint) ?? PAINTS[0],
          font,
          reduceMotion,
          seed: Math.floor(Math.random() * 1e6),
          sound: (sound.current ??= new SoundGate()),
          onProgress: (d) => !late() && setDone(d),
          flight: flight ?? undefined,
          // `?gpu=1` / `?gpu=0`: to compare both graphics on a device.
          graphics: plain.current || query === '0' ? 'webgl' : query === '1' ? 'webgpu' : 'auto',
          onGraphicsLost: (f) => {
            if (gone.current) return f.sim.dispose();
            // Same flight, new canvas, simpler graphics. When the page is hidden, wait for the child to come back.
            plain.current = true;
            game.current = null;
            const again = () => {
              if (document.hidden) return document.addEventListener('visibilitychange', again, { once: true });
              if (gone.current) f.sim.dispose();
              else void launch(w, f, 1);
            };
            setTimeout(again, 250);
          },
        },
        {
          onState: setState,
          onEvent: (e) => onEvent(w, e),
          onFinish: (stats, ids) => {
            setFound(ids);
            keep({ flown: [...new Set([...saveRef.current.flown, w.id])] });
            setOutcome(finishExtraGame('zouip', skill, stats, stats.durationMs));
            setFlights((n) => n + 1);
            setPhase('result');
          },
        }
      );
      if (late()) return made.dispose();
      game.current = made;
      made.setMusic(musicRef.current);
      if (flight?.paused) made.setPaused(true);
      // Lets the end-to-end test drive the saucer; never in production.
      if (process.env.NODE_ENV !== 'production') (window as unknown as { __zouip?: ZouipGame }).__zouip = made;
      setPhase(made.sim.phase === 'end' ? 'result' : 'play');
      if (!flight) say([tr(w.hello, locale), tr(HOW[pointerNow()], locale)]);
    } catch (e) {
      if (late()) return flight?.sim.dispose();
      const graphics = e instanceof Error && e.name === 'GraphicsTrouble';
      if (graphics && tries < 2) {
        plain.current = true;
        await new Promise((r) => setTimeout(r, 300 + tries * 900));
        if (late()) return flight?.sim.dispose();
        return launch(w, flight, tries + 1);
      }
      flight?.sim.dispose();
      setPhase('trouble');
      say([tr(T.trouble, locale)], true, true);
    }
  };

  /** A tap on a world. The sound is opened inside the tap: an iPhone allows it nowhere else. */
  const start = (w: ZouipWorld) => {
    if (phase === 'loading') return;
    sound.current ??= new SoundGate();
    sound.current.open();
    unlockAudio();
    stopSpeaking();
    setPointer(pointerNow());
    setWorld(w);
    setAlbum(false);
    setOutcome(null);
    setState(null);
    setToast(null);
    setCombo(null);
    void launch(w);
  };

  useEffect(() => {
    gone.current = false;
    // The game is fetched while the child looks at the worlds: the saucer takes off sooner.
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const early = window.setTimeout(() => {
      if (!saver) void Promise.all([import('@/games3d/zouip/ZouipGame'), import('@/games3d/zouip/engine').then((e) => e.loadZouipEngine())]).catch(() => {});
    }, 1200);
    return () => {
      window.clearTimeout(early);
      gone.current = true;
      game.current?.dispose();
      game.current = null;
      sound.current?.close();
      sound.current = null;
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.big ? 2600 : 1500);
    return () => clearTimeout(t);
  }, [toast]);

  // TV remote: each step puts the focus on its main button.
  useTvStepFocus(album ? 'album' : `${phase}-${Boolean(state?.paused)}`, root);

  useEffect(() => {
    if (!combo) return;
    const t = setTimeout(() => setCombo(null), 1100);
    return () => clearTimeout(t);
  }, [combo]);

  const setPaused = (p: boolean) => {
    game.current?.setPaused(p);
    if (p) stopSpeaking();
  };
  const toWorlds = () => {
    ticket.current++;
    stopSpeaking();
    game.current?.dispose();
    game.current = null;
    setPhase('intro');
  };
  // The phone's Back button never throws a flight away: it pauses, then goes on.
  useBackLayer(phase === 'play' && state?.phase === 'fly' && !state.paused, () => setPaused(true));

  const flying = phase === 'play' && state?.phase === 'fly';
  const wish = state?.wish ?? null;
  const question = state?.question ?? null;
  const open = paintsFor(save.album.length);
  const after = WORLDS[(WORLDS.indexOf(world) + 1) % WORLDS.length];
  const ladder = world.items.filter((i) => !i.golden);

  return (
    <div ref={root} className="fixed inset-0 z-[60] overflow-hidden bg-[#8fd3ff] text-[#2b2150]">
      <canvas key={stage} ref={canvas} className="absolute inset-0 h-full w-full touch-none select-none" aria-label={tr(T.title, locale)} />

      {phase === 'play' && state ? (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center gap-2 p-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:p-4">
            <div className="pointer-events-auto flex w-full max-w-2xl items-center gap-2 rounded-[1.6rem] bg-white/85 p-1.5 shadow-[0_8px_30px_rgba(40,40,120,.2)] ring-1 ring-white">
              {/* A small finger lands here by mistake: it only pauses, and leaving is a second, big button. */}
              <button type="button" onClick={() => (flying ? setPaused(true) : toWorlds())} aria-label={tr(T.back, locale)} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#eaf4ff] text-lg font-bold text-[#355a9c]">
                ✕
              </button>
              {/* The saucer's growth: what it can lift now, then the next size. */}
              <div className="flex min-w-0 flex-1 items-center gap-2" role="progressbar" aria-label={tr(T.size, locale)} aria-valuemin={1} aria-valuemax={10} aria-valuenow={state.level}>
                <span className="text-2xl sm:text-3xl" aria-hidden="true">
                  {ladder.find((i) => i.cls === state.level)?.emoji}
                </span>
                <span className="relative h-6 min-w-0 flex-1 overflow-hidden rounded-full bg-[#dfe9f7] shadow-inner">
                  <span
                    className="absolute inset-0 origin-left rounded-full bg-gradient-to-r from-[#7be0c3] via-[#ffe066] to-[#ff8fc7] transition-transform duration-200"
                    style={{ transform: `scaleX(${Math.max(0.04, state.progress)})` }}
                  />
                </span>
                {state.level !== 7 && state.level < 10 ? (
                  <motion.span key={state.level} initial={reduce ? false : { scale: 0.3 }} animate={{ scale: 1 }} className="text-3xl sm:text-4xl" aria-hidden="true">
                    {ladder.find((i) => i.cls === state.level + 1)?.emoji}
                  </motion.span>
                ) : null}
              </div>
              <button type="button" onClick={() => setPaused(!state.paused)} disabled={!flying} aria-pressed={state.paused} aria-label={tr(T.pause, locale)} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#eaf4ff] text-lg font-bold text-[#355a9c] disabled:opacity-40">
                {state.paused ? '▶' : '❚❚'}
              </button>
              <button
                type="button"
                onClick={() => {
                  musicRef.current = !music;
                  game.current?.setMusic(!music);
                  setMusic(!music);
                }}
                aria-pressed={music}
                aria-label={tr(T.music, locale)}
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-full text-lg ${music ? 'bg-gradient-to-br from-[#ffe066] to-[#ffb3d1]' : 'bg-[#eaf4ff] opacity-70'}`}
              >
                🎵
              </button>
            </div>

            <AnimatePresence mode="popLayout">
              {wish && flying ? (
                <motion.div
                  key={`w-${wish.type.id}`}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: -14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="pointer-events-auto flex max-w-full items-center gap-2 rounded-[1.6rem] bg-white/90 p-2 pe-3 shadow-lg ring-2 ring-[#ffe066]"
                >
                  <MascotCutout pose="wave" width={44} glow={false} />
                  <span className="flex flex-wrap items-center gap-1" role="img" aria-label={`${wish.have} / ${wish.need} ${tr(wish.type.many, locale)}`}>
                    {Array.from({ length: wish.need }, (_, i) => (
                      <motion.span
                        key={`${i}-${i < wish.have}`}
                        initial={reduce || i >= wish.have ? false : { scale: 1.8 }}
                        animate={{ scale: 1 }}
                        className={`text-3xl sm:text-4xl ${i < wish.have ? '' : 'opacity-40'}`}
                        aria-hidden="true"
                      >
                        {wish.type.emoji}
                      </motion.span>
                    ))}
                  </span>
                  <SayButton texts={[tr(wishLine(wish.type, wish.need), locale)]} locale={locale} size="sm" />
                </motion.div>
              ) : null}
              {state.ringN > 0 && flying ? (
                <motion.div
                  key="race"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  role="img"
                  aria-label={`${state.ringN - state.rings} / ${state.ringN}`}
                  className="flex items-center gap-1 rounded-[1.6rem] bg-white/90 px-4 py-2 shadow-lg ring-2 ring-[#ffe066]"
                >
                  {Array.from({ length: state.ringN }, (_, i) => (
                    <span key={i} aria-hidden="true" className={`h-6 w-6 rounded-full border-[5px] sm:h-7 sm:w-7 ${i < state.ringN - state.rings ? 'border-[#ffb400] bg-[#fff2b8]' : 'border-[#cfd9ea]'}`} />
                  ))}
                </motion.div>
              ) : null}
              {state.stars >= 0 && flying ? (
                <motion.div
                  key="shower"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="rounded-[1.6rem] bg-[#1c2f66]/90 px-5 py-1.5 font-display text-3xl font-bold text-[#ffe066] shadow-lg ring-2 ring-[#ffe066]"
                >
                  ⭐ {state.stars}
                </motion.div>
              ) : null}
              {question && flying ? (
                <motion.div
                  key={`q-${question.label}`}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="pointer-events-auto flex items-center gap-3 rounded-[1.6rem] bg-white/95 px-4 py-2 shadow-lg ring-2 ring-[#b79cff]"
                >
                  <span className="font-display text-3xl font-bold sm:text-4xl">{question.label}</span>
                  <SayButton texts={questionLines(question, locale)} locale={locale} size="sm" />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          {/* Mega-Zouip: lines of speed around the screen. */}
          {state.mega && !reduce ? (
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.55, rotate: 40 }}
              transition={{ opacity: { duration: 0.25 }, rotate: { duration: 4, ease: 'linear' } }}
              className="pointer-events-none absolute -inset-[45%]"
              style={{
                background: 'repeating-conic-gradient(rgba(255,255,255,.95) 0deg 1.1deg, transparent 1.1deg 9deg, rgba(255,236,150,.9) 9deg 9.7deg, transparent 9.7deg 15deg)',
                maskImage: 'radial-gradient(closest-side, transparent 46%, #000 78%)',
                WebkitMaskImage: 'radial-gradient(closest-side, transparent 46%, #000 78%)',
              }}
            />
          ) : null}
          <AnimatePresence>
            {/* Ziggy speaks first: the counter never covers a sentence, nor the bubbles of a question. */}
            {combo && flying && !toast?.big && !question ? (
              <motion.p
                key={combo.id}
                aria-hidden="true"
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.2, rotate: -16 }}
                animate={{ opacity: 1, scale: 1, rotate: -7 }}
                exit={{ opacity: 0, scale: reduce ? 1 : 1.5, transition: { duration: 0.12 } }}
                transition={{ type: 'spring', stiffness: 520, damping: 15 }}
                className="pointer-events-none absolute inset-x-0 bottom-[max(23%,11.5rem)] text-center landscape:bottom-[23%] font-display text-5xl font-bold sm:text-7xl"
                style={{ color: '#ffd23f', WebkitTextStroke: '10px #5b2fb8', paintOrder: 'stroke fill', filter: 'drop-shadow(0 6px 0 #1c2f66)' }}
              >
                ZOUIP ×{combo.n}
              </motion.p>
            ) : null}
          </AnimatePresence>
          <AnimatePresence mode="popLayout">
            {toast ? (
              <motion.p
                key={toast.id}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.7 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.06 } }}
                transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                role="status"
                className={`pointer-events-none absolute inset-x-4 bottom-32 mx-auto w-fit max-w-md rounded-3xl bg-white/95 px-5 py-2 text-center font-display font-bold shadow-xl ring-2 ring-[#ffe066] ${toast.big ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-xl'} ${styles.toast} ${toast.big ? styles.big : ''}`}
              >
                {toast.text}
              </motion.p>
            ) : null}
          </AnimatePresence>

          {flying && !state.steered && !state.paused ? <ZouipGesture pointer={pointer} reduce={reduce} /> : null}

          {/* Mega-Zouip. The TV remote's arrows fly from here, OK fires it. */}
          {flying ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6" data-tv-own-keys="x">
              <motion.button
                type="button"
                data-tv-autofocus=""
                data-tv-own-keys="x"
                onClick={() => game.current?.mega()}
                aria-label={tr(T.mega, locale)}
                aria-disabled={state.energy < 1}
                animate={reduce || state.energy < 1 ? { scale: 1 } : { scale: [1, 1.12, 1] }}
                transition={{ duration: 0.9, repeat: state.energy < 1 || reduce ? 0 : Infinity }}
                className={`pointer-events-auto relative grid h-24 w-24 place-items-center rounded-full text-5xl shadow-2xl ring-4 ${state.energy >= 1 ? 'ring-white' : 'ring-white/60'}`}
                style={{ background: `conic-gradient(#ffd23f ${state.energy * 360}deg, rgba(255,255,255,.55) 0deg)` }}
              >
                <span className={`grid h-[4.6rem] w-[4.6rem] place-items-center rounded-full ${state.energy >= 1 || state.mega ? 'bg-gradient-to-br from-[#ff8fc7] to-[#7c5cff]' : 'bg-[#8ea0c4]'}`}>⚡</span>
              </motion.button>
            </div>
          ) : null}

          {state.paused ? (
            <div className="absolute inset-0 grid place-items-center bg-[#2b2150]/40 p-6" data-tv-scope="">
              <div className={`flex flex-col items-center gap-4 rounded-[2rem] bg-white p-6 text-center shadow-2xl ${styles.card}`}>
                <span className={styles.tall}>
                  <MascotCutout pose="wave" width={110} glow={false} />
                </span>
                <p className="font-display text-2xl font-bold">{tr(T.paused, locale)}</p>
                <button type="button" data-tv-autofocus="" onClick={() => setPaused(false)} className="min-h-20 rounded-full bg-[#5b45d6] px-10 py-4 font-display text-3xl font-bold text-white shadow-lg">
                  ▶ {tr(T.resume, locale)}
                </button>
                <button type="button" onClick={toWorlds} className="min-h-14 rounded-full bg-[#eaf4ff] px-6 py-3 font-display text-lg font-bold text-[#355a9c]">
                  🌍 {tr(T.worlds, locale)}
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {phase === 'result' && outcome ? (
        <div className="absolute inset-0 flex items-end justify-center overflow-y-auto p-3 landscape:justify-end lg:items-center pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6" data-tv-scope="">
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            className={`mt-auto w-full max-w-lg rounded-[2rem] bg-white/95 p-4 landscape:max-w-md lg:mt-0 text-center ${styles.card} shadow-[0_20px_60px_rgba(40,40,120,.35)] ring-2 ring-white sm:p-6`}
          >
            <h2 className="font-display text-2xl font-bold sm:text-3xl">🛸 {tr(T.end, locale)}</h2>
            <p className="mt-1 text-4xl" aria-label={`${outcome.stars} ⭐`}>
              {'⭐'.repeat(outcome.stars)}
              <span className="opacity-25">{'⭐'.repeat(3 - outcome.stars)}</span>
            </p>
            <p className="mt-1 text-lg font-bold">
              <span className="font-display text-3xl text-[#5b45d6]">{state?.caught ?? 0}</span> {tr(T.caught, locale)}
            </p>
            {found.length ? (
              <div className={styles.tall}>
                <p className="mt-3 text-sm font-bold text-[#4d5f86]">
                  {tr(T.fresh, locale)} (<bdi>{`${save.album.length} / ${ALBUM_TOTAL}`}</bdi>)
                </p>
                <ul className="mt-1 flex max-h-28 flex-wrap sm:max-h-40 justify-center gap-1.5 overflow-y-auto">
                  {found.map((id) => {
                    const it = itemOf(id);
                    return it ? (
                      <li key={id} title={tr(it.one, locale)} className={`grid h-11 w-11 place-items-center rounded-xl text-2xl ${it.golden ? 'bg-[#ffe066]' : 'bg-[#eaf4ff]'}`}>
                        <span role="img" aria-label={tr(it.one, locale)}>
                          {it.emoji}
                        </span>
                      </li>
                    ) : null;
                  })}
                </ul>
              </div>
            ) : null}
            <div className={`mt-2 ${styles.tall}`}>
              <MomentChips moments={outcome.magic} locale={locale} />
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <button type="button" data-tv-autofocus="" onClick={() => start(after)} className="min-h-16 rounded-full bg-[#5b45d6] px-7 py-3 font-display text-xl font-bold text-white shadow-lg">
                {after.emoji} {tr(T.next, locale)} ▶
              </button>
              <button type="button" onClick={toWorlds} className="min-h-14 rounded-full bg-[#eaf4ff] px-6 py-3 font-display text-lg font-bold text-[#355a9c]">
                🌍 {tr(T.worlds, locale)}
              </button>
              <button type="button" onClick={() => start(world)} className="min-h-14 rounded-full bg-[#ffe066] px-6 py-3 font-display text-lg font-bold shadow">
                ↻ {tr(T.again, locale)}
              </button>
              <Link href="/monde" className={`grid min-h-14 place-items-center rounded-full bg-[#eaf4ff] px-6 py-3 font-display text-lg font-bold text-[#355a9c] ${styles.tall}`}>
                {tr(T.back, locale)}
              </Link>
            </div>
            <MagicMoments key={flights} moments={outcome.magic} locale={locale} />
          </motion.div>
        </div>
      ) : null}

      {phase === 'loading' || phase === 'trouble' ? (
        <ZouipLoading world={world} done={done} text={tr(phase === 'trouble' ? T.trouble : T.loading, locale)} trouble={phase === 'trouble' ? { retry: tr(T.retry, locale), back: tr(T.worlds, locale), onRetry: () => start(world), onBack: toWorlds } : null} />
      ) : null}

      {phase === 'intro' ? (
        <div className="absolute inset-0 overflow-y-auto bg-gradient-to-b from-[#4aa8ff] via-[#a9dcff] to-[#e6ffd9]">
          <div className={`mx-auto flex min-h-full max-w-5xl flex-col items-center justify-center gap-3 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-center sm:gap-4 sm:p-6 ${styles.intro}`}>
            <div className={`flex items-center justify-center gap-2 sm:flex-col sm:gap-1 ${styles.hero}`}>
              {/* The real Ziggy in 3D, alive: he waves, blinks and follows the finger. */}
              <div className="relative h-32 w-28 shrink-0 sm:h-52 sm:w-80" aria-hidden="true">
                <span className="absolute inset-x-4 bottom-2 h-6 rounded-[50%] bg-[#1c2f66]/20 blur-md sm:h-10" />
                <Ziggy3D className="mx-auto h-full w-full sm:w-52" idle="wave" mood="excited" framing="full" fallback="wave" priorityFallback />
                {['⭐', '🍓', '🐮', '🏠'].map((e, i) => (
                  <motion.span
                    key={e}
                    className={`absolute hidden text-5xl drop-shadow-md sm:block ${styles.tall}`}
                    style={{ left: `${[2, 80, 0, 84][i]}%`, top: `${[8, 2, 58, 56][i]}%` }}
                    animate={reduce ? undefined : { y: [0, -14, 0], rotate: [-10, 10, -10] }}
                    transition={{ duration: 2.6 + i * 0.4, repeat: Infinity, ease: 'easeInOut', delay: i * 0.3 }}
                  >
                    {e}
                  </motion.span>
                ))}
              </div>
              <div className="flex flex-col items-center gap-2 sm:flex-row">
                <h1 className="font-display whitespace-nowrap text-[2.15rem] font-bold leading-none text-[#1c2f66] sm:text-6xl">{tr(T.title, locale)}</h1>
                <SayButton texts={[tr(T.teaser, locale), tr(T.how, locale), tr(T.pick, locale)]} locale={locale} />
              </div>
            </div>

            {supported ? (
              <>
                <div className={`contents ${styles.choice}`}>
                <h2 className={`font-display text-xl font-bold text-[#1c2f66] sm:text-2xl ${styles.tall}`}>{tr(T.pick, locale)}</h2>
                <ul className={`grid w-full grid-cols-2 gap-2.5 sm:grid-cols-6 sm:gap-4 lg:grid-cols-5 ${styles.worlds}`}>
                  {WORLDS.map((w, i) => {
                    const got = w.items.filter((x) => save.album.includes(x.id)).length;
                    return (
                      <li key={w.id} className={i === 0 ? 'col-span-2 sm:col-span-3 lg:col-span-1' : i === 1 ? 'sm:col-span-3 lg:col-span-1' : 'sm:col-span-2 lg:col-span-1'}>
                        <button
                          type="button"
                          disabled={!hydrated}
                          onClick={() => start(w)}
                          data-tv-autofocus={i === 0 ? '' : undefined}
                          className="flex h-full min-h-[6.6rem] w-full flex-col items-center justify-center gap-0.5 rounded-[1.8rem] p-2 shadow-lg sm:min-h-44 sm:gap-1.5 sm:p-3 ring-4 ring-white/80 transition hover:-translate-y-1 active:scale-95 disabled:opacity-60"
                          style={{ background: `linear-gradient(170deg, ${w.sky[0]}, ${w.sky[1]} 60%, ${w.ground[0]} 61%)` }}
                        >
                          <span className="text-[2.6rem] leading-tight drop-shadow sm:text-7xl" aria-hidden="true">
                            {w.emoji}
                          </span>
                          <span className="rounded-full bg-white px-3 py-0.5 font-display text-base font-bold leading-tight sm:text-xl">{tr(w.name, locale)}</span>
                          <span dir="ltr" className="rounded-full bg-white/90 px-2 text-xs font-bold">
                            📖 {got} / {w.items.length}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                </div>

                <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-2 ${styles.options}`}>
                <div className="flex gap-2 rounded-full bg-white/70 p-1.5 shadow" role="group" aria-label={tr(players === 1 ? T.one : T.two, locale)}>
                  {([1, 2] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPlayers(n)}
                      aria-pressed={players === n}
                      aria-label={tr(n === 1 ? T.one : T.two, locale)}
                      className={`min-h-14 rounded-full px-5 text-3xl transition ${players === n ? 'bg-white shadow-md ring-4 ring-[#5b45d6]' : 'opacity-60'}`}
                    >
                      {n === 1 ? '🧒' : '🧒👧'}
                    </button>
                  ))}
                </div>
                  <button type="button" onClick={() => setAlbum(true)} className="min-h-14 rounded-full bg-white px-6 font-display text-lg font-bold shadow-lg">
                    📖 {tr(T.album, locale)}
                  </button>
                  <div className="flex items-center gap-2 rounded-full bg-white/70 p-1.5 ps-4 shadow" role="group" aria-label={tr(T.paint, locale)}>
                    <span className="text-2xl" aria-hidden="true">
                      🎨
                    </span>
                    {open.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => keep({ paint: p.id })}
                        aria-pressed={save.paint === p.id}
                        aria-label={tr(p.name, locale)}
                        className={`h-12 w-12 rounded-full border-[6px] shadow transition ${save.paint === p.id ? 'scale-110 ring-4 ring-[#5b45d6]' : ''}`}
                        style={{ background: p.hull, borderColor: p.rim }}
                      />
                    ))}
                  </div>
                </div>
                {players === 2 ? <p className="text-sm font-bold text-[#23386f]">{tr(T.twoHow, locale)}</p> : null}
              </>
            ) : (
              <p className="rounded-2xl bg-white/90 px-4 py-3 font-semibold">{tr(T.noWebgl, locale)}</p>
            )}
            <div className={`flex max-w-2xl flex-col items-center ${styles.tall}`}>
              <p className="text-sm font-semibold text-[#23386f] sm:text-lg">{tr(T.teaser, locale)}</p>
              <Link href="/monde" className="grid min-h-12 place-items-center px-4 text-sm font-bold text-[#23386f] underline">
                ← {tr(T.back, locale)}
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {album && phase === 'intro' ? (
        <div className="absolute inset-0 overflow-y-auto bg-[#fff7e6]" role="dialog" aria-modal="true" aria-label={tr(T.album, locale)} data-tv-scope="">
          <div className="mx-auto max-w-4xl p-4 pb-10">
            <div className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-3 bg-[#fff7e6] px-4 py-3">
              <h2 className="font-display text-2xl font-bold">
                📖 {tr(T.album, locale)} · <bdi>{`${save.album.length} / ${ALBUM_TOTAL}`}</bdi>
              </h2>
              <button type="button" data-tv-autofocus="" onClick={() => setAlbum(false)} aria-label={tr(T.close, locale)} className="grid h-14 w-14 place-items-center rounded-full bg-white text-xl font-bold shadow">
                ✕
              </button>
            </div>
            {WORLDS.map((w) => (
              <section key={w.id} className="mt-4">
                <h3 className="font-display text-xl font-bold">
                  {w.emoji} {tr(w.name, locale)}
                </h3>
                <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {w.items.map((it) => {
                    const got = save.album.includes(it.id);
                    const name = cap(tr(it.one, locale));
                    return (
                      <li key={it.id}>
                        <button
                          type="button"
                          disabled={!got}
                          onClick={() => say([name], true, true)}
                          aria-label={got ? name : tr(T.unknown, locale)}
                          className={`flex h-24 w-full flex-col items-center justify-center gap-1 rounded-2xl p-1 ${got ? (it.golden ? 'bg-[#ffe066] shadow' : 'bg-white shadow') : 'border-2 border-dashed border-[#e3d3ae]'}`}
                        >
                          <span className={`text-4xl ${got ? '' : 'opacity-40'}`} aria-hidden="true">
                            {got ? it.emoji : '❔'}
                          </span>
                          {got ? <span className="text-xs font-bold leading-tight">{name}</span> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
