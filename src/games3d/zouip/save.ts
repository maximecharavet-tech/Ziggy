import { SaveStore } from '../engine/save';
import { PAINTS, WORLDS } from './catalog';

/** What the child found, on this device only. */
export interface ZouipSave {
  album: string[];
  paint: string;
  /** Worlds flown to the end at least once. */
  flown: string[];
}

const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');
const KNOWN = new Set(WORLDS.flatMap((w) => w.items.map((i) => i.id)));

export const makeZouipStore = (storage?: ConstructorParameters<typeof SaveStore<ZouipSave>>[0]['storage']) =>
  new SaveStore<ZouipSave>({
    gameId: 'zouip',
    version: 1,
    defaults: () => ({ album: [], paint: PAINTS[0].id, flown: [] }),
    validate: (d): d is ZouipSave => {
      const s = d as ZouipSave | null;
      return Boolean(s) && typeof s === 'object' && isStrings(s!.album) && isStrings(s!.flown) && typeof s!.paint === 'string';
    },
    storage,
  });

/** Add pages to the album: known ids only, each once. */
export function addToAlbum(album: readonly string[], ids: readonly string[]): string[] {
  return [...new Set([...album, ...ids])].filter((id) => KNOWN.has(id));
}
