'use client';

import { useEffect, useState } from 'react';
import { santaMoment, type SantaMoment } from './moment';

/**
 * The current date, only once the page is on the device (null before): these
 * pages are built once and served for weeks, so a date read while rendering
 * would freeze the build day into the page. Refreshed every minute.
 */
export function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function useSantaMoment(): SantaMoment | null {
  const now = useNow();
  return now ? santaMoment(now) : null;
}
