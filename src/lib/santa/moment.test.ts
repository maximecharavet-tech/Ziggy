import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isChristmasDone, santaMoment, sleepsUntilEve } from './moment';

const at = (iso: string) => new Date(iso);

describe('Where we are around Christmas (Paris calendar)', () => {
  it.each([
    ['2026-11-20T10:00:00+01:00', 'before'],
    ['2026-12-23T23:59:59+01:00', 'before'],
    ['2026-12-24T00:00:00+01:00', 'eve'],
    ['2026-12-25T05:59:59+01:00', 'eve'], // children sleep, Santa is still out
    ['2026-12-25T06:00:00+01:00', 'day'],
    ['2026-12-25T23:59:59+01:00', 'day'],
    ['2026-12-26T00:00:00+01:00', 'after'],
    ['2026-12-31T23:30:00+01:00', 'after'],
    ['2027-01-31T20:00:00+01:00', 'after'],
    ['2027-02-01T00:00:00+01:00', 'before'],
  ])('%s → %s', (iso, moment) => {
    expect(santaMoment(at(iso))).toBe(moment);
    expect(isChristmasDone(santaMoment(at(iso)))).toBe(moment === 'day' || moment === 'after');
  });

  it('counts the sleeps before Christmas Eve, never below zero, any year', () => {
    expect(sleepsUntilEve(at('2026-12-22T17:00:00+01:00'))).toBe(2);
    expect(sleepsUntilEve(at('2026-12-23T23:59:00+01:00'))).toBe(1);
    expect(sleepsUntilEve(at('2026-12-24T08:00:00+01:00'))).toBe(0);
    expect(sleepsUntilEve(at('2026-12-26T08:00:00+01:00'))).toBe(0);
    expect(sleepsUntilEve(at('2027-12-20T08:00:00+01:00'))).toBe(4);
  });

  it('the seasonal pages never read the date while rendering (they are built once and served for weeks)', () => {
    for (const f of ['advent/AdventCalendar.tsx', 'landing/SantaLanding.tsx', 'SantaVillage.tsx', 'letter/LetterBuilder.tsx']) {
      const src = readFileSync(join(process.cwd(), 'src/components/santa', f), 'utf8');
      const reads = src.match(/new Date\(\)|Date\.now\(\)/g) ?? [];
      // the letter's own timestamp, written when the child taps "send"
      expect(reads.length, f).toBe(f.startsWith('letter/') ? 1 : 0);
      expect(src, f).toMatch(/useNow|useSantaMoment/);
      if (f.startsWith('advent/')) expect(src).not.toMatch(/canOpenAdventDay\(entry\.day\)/);
    }
  });
});
