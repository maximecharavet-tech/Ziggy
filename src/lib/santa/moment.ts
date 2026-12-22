import { parisCalendarDate } from '@/data/santa/advent';

/**
 * Where we are around Christmas, on the Paris calendar. Santa's app must never
 * say "the big night is coming" on December 26th.
 * - `before`: until December 23rd (and the rest of the year)
 * - `eve`: December 24th, and the night until 6 a.m. (children sleep, Santa is out)
 * - `day`: December 25th from 6 a.m.
 * - `after`: from December 26th to the end of January (the end of the passes)
 */
export type SantaMoment = 'before' | 'eve' | 'day' | 'after';

const parisHour = (now: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(now));

export function santaMoment(now: Date): SantaMoment {
  const { month, day } = parisCalendarDate(now);
  if (month === 1) return 'after';
  if (month !== 12 || day < 24) return 'before';
  if (day === 24 || (day === 25 && parisHour(now) < 6)) return 'eve';
  return day === 25 ? 'day' : 'after';
}

/** Santa is back home: thank-yous instead of wish lists. */
export const isChristmasDone = (m: SantaMoment | null): boolean => m === 'day' || m === 'after';

/** Nights left before Christmas Eve, the way children count (0 on the 24th and later). */
export function sleepsUntilEve(now: Date): number {
  const { year, month, day } = parisCalendarDate(now);
  return Math.max(0, Math.round((Date.UTC(year, 11, 24) - Date.UTC(year, month - 1, day)) / 86_400_000));
}
