'use client';

import type { ZouipWorld } from '@/games3d/zouip/catalog';
import { MascotCutout } from '@/components/ziggy/Mascot';
import styles from './zouip.module.css';

/**
 * While a world is being built: Ziggy's saucer already lifts things of that
 * world. Only CSS animations of `transform` and `opacity`: they stay smooth
 * even when the device is busy building. Also the friendly "shall we try
 * again?" when the network or the graphics chip let us down.
 */
export function ZouipLoading({ world, done, text, trouble }: { world: ZouipWorld; done: number; text: string; trouble: { retry: string; back: string; onRetry: () => void; onBack: () => void } | null }) {
  const things = world.items.filter((i) => i.cls <= 3 && !i.golden).slice(0, 6);
  return (
    <div className={`absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-hidden p-6 text-center ${styles.loading}`} style={{ background: `linear-gradient(180deg, ${world.sky[0]}, ${world.sky[1]} 68%, ${world.ground[0]} 68.2%, ${world.ground[1]})` }} data-tv-scope="">
      <div className={`relative h-72 w-72 shrink-0 ${styles.picture}`} aria-hidden="true">
        <div className={`absolute inset-x-0 top-0 mx-auto w-56 ${styles.hover}`}>
          <span className="absolute left-1/2 top-2 -translate-x-1/2">
            <MascotCutout pose="wave" width={104} glow={false} />
          </span>
          {/* The saucer, in front of his legs. */}
          <span className="absolute left-1/2 top-[6.1rem] h-16 w-56 -translate-x-1/2 rounded-[50%] bg-gradient-to-b from-[#a9f3de] via-[#6fdcbd] to-[#ff8fb8] shadow-[0_10px_30px_rgba(40,40,120,.35)]" />
          <span className="absolute left-1/2 top-[6.55rem] flex w-44 -translate-x-1/2 justify-between">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className={`h-3 w-3 rounded-full bg-[#fff3a8] shadow-[0_0_10px_4px_rgba(255,240,150,.9)] ${styles.lamp}`} style={{ animationDelay: `${i * 0.16}s` }} />
            ))}
          </span>
        </div>
        <span className="absolute left-1/2 top-[9.4rem] h-32 w-48 -translate-x-1/2 bg-gradient-to-b from-white/70 to-white/10" style={{ clipPath: 'polygon(36% 0, 64% 0, 100% 100%, 0 100%)' }} />
        {trouble
          ? null
          : things.map((t, i) => (
              <span key={t.id} className={`absolute left-1/2 top-[15.6rem] -ml-5 text-4xl ${styles.lift}`} style={{ animationDelay: `${i * 0.45}s`, ['--from' as string]: `${[-70, 52, -26, 76, -50, 20][i]}px` }}>
                {t.emoji}
              </span>
            ))}
      </div>
      <p className="relative max-w-md text-balance rounded-3xl bg-white/90 px-5 py-2 font-display text-2xl font-bold text-[#1c2f66] shadow-lg" role="status">
        {text}
      </p>
      {trouble ? (
        <div className="relative flex flex-wrap items-center justify-center gap-3">
          <button type="button" data-tv-autofocus="" onClick={trouble.onRetry} className="min-h-20 rounded-full bg-[#5b45d6] px-10 py-4 font-display text-3xl font-bold text-white shadow-lg">
            ↻ {trouble.retry}
          </button>
          <button type="button" onClick={trouble.onBack} className="min-h-14 rounded-full bg-white px-6 py-3 font-display text-lg font-bold text-[#355a9c] shadow">
            🌍 {trouble.back}
          </button>
        </div>
      ) : (
        <div className="relative h-5 w-64 overflow-hidden rounded-full bg-white/60 shadow-inner" role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done * 100)}>
          <span className="block h-full origin-left rounded-full bg-gradient-to-r from-[#7be0c3] via-[#ffe066] to-[#ff8fc7] transition-transform duration-500 ease-out" style={{ transform: `scaleX(${Math.max(0.05, done)})` }} />
        </div>
      )}
    </div>
  );
}
