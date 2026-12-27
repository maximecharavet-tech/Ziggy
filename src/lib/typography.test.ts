import { describe, expect, it } from 'vitest';
import fr from '../../messages/fr.json';
import { tr } from './i18n-text';
import { frenchMessages, frenchSpaces } from './typography';
import { clipId } from './voice-key';

const NB = '\u00a0';

describe('French spaces', () => {
  it('a sign never goes to the next line alone', () => {
    expect(frenchSpaces('Oups ! On réessaie ? « Oui » : vite ; et hop')).toBe(`Oups${NB}! On réessaie${NB}? «${NB}Oui${NB}»${NB}: vite${NB}; et hop`);
    expect(frenchSpaces('3 + 4 = ? Bravo, Léa, à 20:30')).toBe(`3 + 4 =${NB}? Bravo, Léa, à 20:30`);
    expect(frenchSpaces('{d, date, ::yyyyMMMd}')).toBe('{d, date, ::yyyyMMMd}');
  });

  it('only French texts change', () => {
    const text = { fr: 'Bravo !', en: 'Well done !' };
    expect(tr(text, 'fr')).toBe(`Bravo${NB}!`);
    expect(tr(text, 'en')).toBe('Well done !');
    expect(tr(text, 'ar')).toBe('Well done !');
    expect(text.fr).toBe('Bravo !');
  });

  it('the recorded voice is still found', () => {
    for (const s of ['Oups, la soucoupe a calé ! On réessaie ?', '« Viens ! » dit Ziggy : on y va.']) expect(clipId(frenchSpaces(s), 'fr')).toBe(clipId(s, 'fr'));
  });

  it('every message of the site is treated, once', () => {
    const tidy = frenchMessages(fr);
    expect(frenchMessages(fr)).toBe(tidy);
    expect(JSON.stringify(tidy)).not.toMatch(/ [!?;»]| :(?!:)|« /);
    expect(JSON.stringify(tidy).replaceAll(NB, ' ')).toBe(JSON.stringify(fr).replaceAll(NB, ' '));
  });
});
