/**
 * Is this a weak device? The one place that decides, without three.js, safe on
 * the server (answers "weak" there).
 *
 * The number of cores is a fair clue on Android and computers. It means
 * nothing on an iPhone or an iPad: Safari caps it on purpose (2, then 4, even
 * on the latest ones) so that nobody can recognise the device, and every
 * iPhone used to get the poor version of the 3D games. There, the version of
 * the system tells the age of the chip: iOS 16 needs an A11 (2017) or later,
 * iPadOS 18 an A12 (2018) or later.
 */
export interface DeviceFacts {
  cores?: number;
  /** Gigabytes, as told by Chrome only. */
  memory?: number;
  ua: string;
  touchPoints: number;
}

export function deviceFacts(): DeviceFacts | null {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return null;
  const nav = navigator as Navigator & { deviceMemory?: number };
  return { cores: nav.hardwareConcurrency, memory: nav.deviceMemory, ua: nav.userAgent ?? '', touchPoints: nav.maxTouchPoints ?? 0 };
}

/** iPhone or iPad, with the version of its system (0 when unknown), or null for the others. */
export function appleTouch({ ua, touchPoints }: DeviceFacts): { ipad: boolean; version: number } | null {
  const iphone = /iPhone|iPod/.test(ua);
  // An iPad says it is a Mac; no Mac has a touch screen.
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  if (!iphone && !ipad) return null;
  const n = (re: RegExp) => Number(re.exec(ua)?.[1] ?? 0);
  // Since Safari 26 the system number is frozen at 18: the browser's own version goes on.
  return { ipad, version: Math.max(n(/ OS (\d+)_/), n(/Version\/(\d+)/)) };
}

/** A chip too old or too small for shadows, reflections and a sharp picture. */
export function weakChip(f: DeviceFacts | null = deviceFacts()): boolean {
  if (!f) return true;
  const apple = appleTouch(f);
  if (apple) return apple.version < (apple.ipad ? 18 : 16) && !(apple.ipad && (f.cores ?? 0) >= 8);
  if (typeof f.memory === 'number' && f.memory <= 2) return true;
  return (f.cores ?? 4) <= 4;
}
