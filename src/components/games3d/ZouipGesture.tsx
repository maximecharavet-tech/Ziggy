'use client';

import styles from './zouip.module.css';

export type Pointer = 'finger' | 'mouse' | 'remote';

/** Shows how to fly without a word, until the child has steered for a moment: a hand that slides, a mouse, or the arrows of a remote. */
export function ZouipGesture({ pointer, reduce }: { pointer: Pointer; reduce: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[57%] flex justify-center max-lg:landscape:top-[52%]" aria-hidden="true">
      {pointer === 'remote' ? (
        <div className={`grid grid-cols-3 gap-1.5 rounded-3xl bg-white/85 p-3 shadow-xl ${reduce ? '' : styles.nudge}`}>
          {['', '▲', '', '◀', '', '▶', '', '▼', ''].map((a, i) => (
            <span key={i} className={`grid h-11 w-11 place-items-center rounded-xl text-xl text-white ${a ? 'bg-[#5b45d6]' : ''}`}>
              {a}
            </span>
          ))}
        </div>
      ) : (
        <div className="relative h-28 w-72">
          <span className="absolute inset-x-6 top-10 h-3 rounded-full bg-gradient-to-r from-white/0 via-white/80 to-white/0" />
          <span className={`absolute left-1/2 top-5 -ml-8 ${reduce ? '' : styles.slide}`}>
            {pointer === 'mouse' ? (
              <svg width="56" height="78" viewBox="0 0 56 78">
                <rect x="3" y="3" width="50" height="72" rx="25" fill="#fff" stroke="#1c2f66" strokeWidth="5" />
                <path d="M3 32h50M28 4v28" stroke="#1c2f66" strokeWidth="5" />
              </svg>
            ) : (
              <svg width="64" height="78" viewBox="0 0 64 78">
                <circle cx="22" cy="14" r="12" fill="#ffe066" opacity="0.9" />
                <path d="M16 14a6.5 6.5 0 0 1 13 0v22l1-3a5.5 5.5 0 0 1 11 1v3a5.5 5.5 0 0 1 10 2v3a5 5 0 0 1 9 3v12c0 11-8 18-20 18-9 0-14-4-18-11L8 49c-3-6 3-10 7-6l1 2z" fill="#fff" stroke="#1c2f66" strokeWidth="4.5" strokeLinejoin="round" />
              </svg>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
