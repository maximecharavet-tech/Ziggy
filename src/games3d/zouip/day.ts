import * as THREE from 'three';
import type { WorldId, ZouipWorld } from './catalog';

/**
 * The light of a flight: broad daylight on the island, a golden evening, a
 * bright starry night in the sky, and the sun that rises again when everybody
 * goes home. The night is blue and gentle, never dark.
 */
export interface Light {
  skyA: THREE.Color;
  skyB: THREE.Color;
  sun: THREE.Color;
  sunPower: number;
  hemi: number;
  fog: THREE.Color;
  /** 0 day … 1 night: stars, lit windows, fireflies. */
  night: number;
  /** 0…1: warmth of the low sun. */
  gold: number;
}

interface Key {
  at: number;
  a: string;
  b: string;
  sun: string;
  power: number;
  hemi: number;
  fog: string;
  night: number;
  gold: number;
}

const DUSK: Record<WorldId, [string, string, string, string]> = {
  // golden sky: top, bottom — night: top, bottom
  jardin: ['#5a86e8', '#ffc58a', '#101a52', '#3f5fb0'],
  ville: ['#c9628a', '#ffc27d', '#141647', '#6a4a9c'],
  plage: ['#4a9be0', '#ffb59a', '#0d2458', '#2f7fb8'],
  neige: ['#7d7fe0', '#ffc9d8', '#101c56', '#4a78c8'],
  espace: ['#241056', '#7a3aa0', '#0c0730', '#4a2a90'],
};

function keys(w: ZouipWorld, sun: string): Key[] {
  const [ga, gb, na, nb] = DUSK[w.id];
  const day: Key = { at: 0, a: w.sky[0], b: w.sky[1], sun, power: 1, hemi: 1, fog: w.fog, night: w.id === 'espace' ? 0.55 : 0, gold: 0 };
  return [
    day,
    { ...day, at: 0.4 },
    { at: 0.56, a: ga, b: gb, sun: '#ffb46a', power: 0.98, hemi: 0.88, fog: gb, night: w.id === 'espace' ? 0.7 : 0.18, gold: 1 },
    { at: 0.68, a: na, b: nb, sun: '#a9c2ff', power: 0.56, hemi: 0.86, fog: nb, night: 0.85, gold: 0.25 },
    { at: 0.8, a: na, b: nb, sun: '#b4c8ff', power: 0.52, hemi: 0.88, fog: nb, night: 1, gold: 0 },
    { at: 1, a: na, b: nb, sun: '#b4c8ff', power: 0.52, hemi: 0.88, fog: nb, night: 1, gold: 0 },
    // The end: dawn, then a brand new day.
    { at: 1.4, a: '#8d8bea', b: '#ffc3b0', sun: '#ffd0a0', power: 0.9, hemi: 0.95, fog: '#ffd3c4', night: 0.25, gold: 0.8 },
    { ...day, at: 2 },
  ];
}

export class Daylight {
  private keys: Key[];
  private c = new THREE.Color();
  readonly light: Light = { skyA: new THREE.Color(), skyB: new THREE.Color(), sun: new THREE.Color(), sunPower: 1, hemi: 1, fog: new THREE.Color(), night: 0, gold: 0 };

  constructor(world: ZouipWorld, sun: string) {
    this.keys = keys(world, sun);
    this.at(0);
  }

  /** `t`: 0 morning … 1 end of the flight, 1 → 2 sunrise of the finale. */
  at(t: number): Light {
    const k = this.keys;
    let i = 0;
    while (i < k.length - 2 && t > k[i + 1].at) i++;
    const [p, q] = [k[i], k[i + 1]];
    let f = Math.min(1, Math.max(0, (t - p.at) / (q.at - p.at)));
    f = f * f * (3 - 2 * f);
    const L = this.light;
    const mix = (out: THREE.Color, a: string, b: string) => out.set(a).lerp(this.c.set(b), f);
    const n = (a: number, b: number) => a + (b - a) * f;
    mix(L.skyA, p.a, q.a);
    mix(L.skyB, p.b, q.b);
    mix(L.sun, p.sun, q.sun);
    mix(L.fog, p.fog, q.fog);
    L.sunPower = n(p.power, q.power);
    L.hemi = n(p.hemi, q.hemi);
    L.night = n(p.night, q.night);
    L.gold = n(p.gold, q.gold);
    return L;
  }
}

/** Where a flight is in its day, from the saucer's level (1…10) and its progress. */
export function dayOf(level: number, progress: number): number {
  return Math.min(1, (level - 1 + Math.min(1, progress)) / 9.5);
}
