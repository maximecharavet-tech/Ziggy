import * as THREE from 'three';
import type { WorldId, ZouipWorld } from './catalog';
import type { Pond } from './fx';

/**
 * The ground of the five worlds. A small map worked out once says where the
 * paths, lawns and craters are and how the ground slopes; the material paints
 * it: outlines wobble like a drawing, stay crisp from any height, and the low
 * sun plays on the dunes, the snow and the craters. No texture to download.
 *
 * Map, one byte each: R = path (0.5 on its outline), G = second area (lawns,
 * floor of the craters), B and A = slope towards +x and +z.
 */

export const MAP = 512;
/** World units covered by the map. */
export const MAP_SIZE = 176;

export interface GroundColors {
  base: string;
  light: string;
  dark: string;
  /** Path, wet sand, track… and its edge. */
  path: string;
  pathEdge: string;
  /** Second area. */
  second: string;
}

export const GROUND: Record<WorldId, GroundColors> = {
  jardin: { base: '#7bd653', light: '#a6ea71', dark: '#56ba44', path: '#f0d699', pathEdge: '#c79f62', second: '#5fc24a' },
  ville: { base: '#ecdabf', light: '#f6ead6', dark: '#d9c4a4', path: '#f7efe2', pathEdge: '#c8b594', second: '#84d667' },
  plage: { base: '#ffdf9e', light: '#fff0c8', dark: '#f4c981', path: '#dfb372', pathEdge: '#eec789', second: '#fff4d8' },
  neige: { base: '#edf4ff', light: '#ffffff', dark: '#c9daf8', path: '#d3e0f6', pathEdge: '#b3c8ec', second: '#e4eeff' },
  espace: { base: '#47349a', light: '#6a55c9', dark: '#2f2170', path: '#8a63ff', pathEdge: '#27b7ff', second: '#2a1d66' },
};

const TAU = Math.PI * 2;

/** Paints soft-edged shapes: 0.5 exactly on the outline, so that any zoom finds a clean line. */
class Painter {
  readonly path = new Float32Array(MAP * MAP);
  readonly second = new Float32Array(MAP * MAP);
  readonly height = new Float32Array(MAP * MAP);

  /** Calls `f` for the texels within `reach` of a point, with their distance to it. */
  near(x: number, z: number, reach: number, f: (i: number, d: number, dx: number, dz: number) => void) {
    const k = MAP / MAP_SIZE;
    const col = (v: number) => (v / MAP_SIZE + 0.5) * MAP - 0.5;
    const [i0, i1] = [Math.max(0, Math.floor(col(x - reach))), Math.min(MAP - 1, Math.ceil(col(x + reach)))];
    const [j0, j1] = [Math.max(0, Math.floor(col(z - reach))), Math.min(MAP - 1, Math.ceil(col(z + reach)))];
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = i / k - MAP_SIZE / 2 + 0.5 / k - x;
        const dz = j / k - MAP_SIZE / 2 + 0.5 / k - z;
        const d = Math.hypot(dx, dz);
        if (d <= reach) f(j * MAP + i, d, dx, dz);
      }
  }
  disc(layer: Float32Array, x: number, z: number, rad: number, squash = 1, soft = 2.2) {
    this.near(x, z, (rad + soft) / Math.min(1, squash), (i, _, dx, dz) => {
      const v = 0.5 + (rad - Math.hypot(dx, dz / squash)) / (2 * soft);
      if (v > layer[i]) layer[i] = Math.min(1, v);
    });
  }
  bump(x: number, z: number, rad: number, shape: (q: number) => number) {
    this.near(x, z, rad, (i, d) => {
      this.height[i] += shape(d / rad);
    });
  }
  bytes(relief: number): Uint8Array {
    const out = new Uint8Array(MAP * MAP * 4);
    const cell = MAP_SIZE / MAP;
    const h = this.height;
    const slope = (a: number, b: number) => Math.round(Math.min(1, Math.max(0, 0.5 + ((b - a) / (2 * cell)) * 0.5 * relief)) * 255);
    for (let j = 0; j < MAP; j++)
      for (let i = 0; i < MAP; i++) {
        const k = j * MAP + i;
        out[k * 4] = Math.round(Math.min(1, this.path[k]) * 255);
        out[k * 4 + 1] = Math.round(Math.min(1, this.second[k]) * 255);
        out[k * 4 + 2] = slope(h[k - (i ? 1 : 0)], h[k + (i < MAP - 1 ? 1 : 0)]);
        out[k * 4 + 3] = slope(h[k - (j ? MAP : 0)], h[k + (j < MAP - 1 ? MAP : 0)]);
      }
    return out;
  }
}

/** The winding path of the garden and the track in the snow, as points with a width. */
export function pathOf(world: WorldId): [x: number, z: number, width: number][] {
  const n = 120;
  if (world === 'jardin') return Array.from({ length: n + 1 }, (_, i) => [-84 + (i / n) * 168, Math.sin((i / n) * 9) * 13 + 5, 2.5 + Math.sin(i * 0.7) * 0.35]);
  if (world === 'neige') return Array.from({ length: n + 1 }, (_, i) => [Math.sin((i / n) * 8) * 16, -84 + (i / n) * 168, 2.1 + Math.sin(i * 0.9) * 0.25]);
  return [];
}

/** Craters of the moon: where, how wide. */
export function cratersOf(r: () => number): [x: number, z: number, radius: number][] {
  return Array.from({ length: 34 }, () => {
    const a = r() * TAU;
    const d = 5 + Math.sqrt(r()) * 63;
    return [Math.cos(a) * d, Math.sin(a) * d, 1.4 + r() * r() * 5.2];
  });
}

export interface GroundSpots {
  ponds: Pond[];
  lawns: { x: number; z: number; rx: number; rz: number }[];
  craters: [x: number, z: number, radius: number][];
}

export function groundMap(world: ZouipWorld, spots: GroundSpots, r: () => number): Uint8Array {
  const p = new Painter();
  const at = (max: number): [number, number] => {
    const a = r() * TAU;
    const d = Math.sqrt(r()) * max;
    return [Math.cos(a) * d, Math.sin(a) * d];
  };
  const hill = (q: number) => (1 - q * q) ** 2;
  for (const [x, z, w] of pathOf(world.id)) {
    p.disc(p.path, x, z, w);
    // The snow is pressed down along the track, and pushed to its sides.
    if (world.id === 'neige') p.bump(x, z, w * 2, (q) => (q < 0.55 ? -0.05 : 0.05 * Math.sin(((q - 0.55) / 0.45) * Math.PI)));
  }
  for (const q of spots.ponds) {
    if (world.id === 'jardin' || world.id === 'plage') p.disc(p.path, q.x, q.z, q.rx * 1.16, q.rz / q.rx);
    else p.bump(q.x, q.z, q.rx * 1.7, (d) => 0.9 * Math.exp(-(((d - 0.66) / 0.13) ** 2)));
  }
  for (const l of spots.lawns) p.disc(p.second, l.x, l.z, l.rx + 0.4, l.rz / l.rx, 1.6);
  if (world.id === 'plage') {
    // Wet sand all along the shore, and dunes.
    for (let j = 0; j < MAP; j++)
      for (let i = 0; i < MAP; i++) {
        const d = Math.hypot(((i + 0.5) / MAP - 0.5) * MAP_SIZE, ((j + 0.5) / MAP - 0.5) * MAP_SIZE);
        const v = 0.5 + (d - 74.5) / 5;
        if (v > p.path[j * MAP + i]) p.path[j * MAP + i] = Math.min(1, v);
      }
    for (let i = 0; i < 46; i++) p.bump(...at(70), 5 + r() * 10, (q) => hill(q) * 1.1);
  }
  if (world.id === 'jardin') for (let i = 0; i < 40; i++) p.bump(...at(74), 6 + r() * 10, (q) => hill(q) * 0.55);
  if (world.id === 'neige') for (let i = 0; i < 70; i++) p.bump(...at(76), 4 + r() * 9, (q) => hill(q) * (0.5 + r() * 0.1));
  for (const [x, z, q] of spots.craters) {
    p.disc(p.second, x, z, q * 0.8, 1, Math.min(1.6, q * 0.5));
    // A bowl with a raised rim.
    p.bump(x, z, q * 1.7, (d) => {
      const e = d * 1.7;
      return (e < 1 ? (e * e - 1) * 0.42 * q : 0) + 0.3 * q * Math.exp(-(((e - 1.05) / 0.2) ** 2));
    });
  }
  return p.bytes(world.id === 'espace' ? 0.85 : 1);
}

/** Four channels of random bytes: one read gives four smooth noises (see `zTex`). */
export function noiseBytes(r: () => number, n = 256): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < out.length; i++) out[i] = Math.floor(r() * 256);
  return out;
}

export const NOISE_SIZE = 256;

export function dataTexture(data: Uint8Array, n: number, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data as unknown as Uint8Array<ArrayBuffer>, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = repeat ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = !repeat;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export const groundColors = (world: ZouipWorld): THREE.Color[] => {
  const g = GROUND[world.id];
  return [g.base, g.light, g.dark, g.path, g.pathEdge, g.second].map((c) => new THREE.Color(c));
};

/* ───────────── WebGL version (the WebGPU one is in look-gpu.ts) ───────────── */

/** Smooth noise from the random texture: one read, four values. */
export const GLSL_TEX_NOISE = `
vec4 zTex(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return texture2D(uNoise, (i + f + 0.5) / ${NOISE_SIZE}.0); }
`;

/** Declared before `main`. */
export const GLSL_GROUND_PARS = `uniform sampler2D uGround; uniform vec3 uG[6];`;

/**
 * Colour of the ground: writes `diffuseColor`, `gn` (extra slope) and `gGlow` (what shines by itself).
 * `rich`: grain, grass strokes, pebbles, tiles, sparkles.
 */
export function glslGround(world: WorldId, rich: boolean): string {
  const garden = world === 'jardin';
  return `
  vec2 gp = vZw.xz;
  float gpx = length(fwidth(gp));
  float gNear = 1.0 - smoothstep(0.03, 0.13, gpx); // small details fade out before they flicker
  vec4 gA = zTex(gp * 0.06); vec4 gB = zTex(gp * 0.23 + 11.0); vec4 gC = zTex(gp * 0.9 + 37.0);
  vec4 gD = ${rich ? 'zTex(gp * 3.6 + 91.0)' : 'vec4(0.5)'};
  vec4 gm = texture2D(uGround, (gp + (gC.xy - 0.5) * 1.5 + (gD.xy - 0.5) * 0.4) / ${MAP_SIZE}.0 + 0.5);
  vec2 gn = (gm.ba - 0.5) * 2.0; vec3 gGlow = vec3(0.0);
  vec3 gc = mix(uG[0], uG[1], smoothstep(0.36, 0.66, gA.x * 0.6 + gB.x * 0.4) * 0.85);
  gc = mix(gc, uG[2], smoothstep(0.5, 0.78, gB.y * 0.6 + gC.z * 0.4) * 0.6);
  ${rich ? 'gc *= 1.0 + (gD.z - 0.5) * 0.14 * gNear;' : ''}
  ${
    garden && rich
      ? `// Strokes of grass, and tiny flowers in patches.
  float gs = zTex(vec2(gp.x * 7.0 + gB.x * 7.0, gp.y * 2.3)).x;
  gc = mix(gc, uG[1] * 1.06, smoothstep(0.6, 0.82, gs) * 0.4 * gNear); gc = mix(gc, uG[2], smoothstep(0.36, 0.18, gs) * 0.3 * gNear);
  vec2 fi = floor(gp * 1.15); vec4 fh = texture2D(uNoise, (fi + 0.5) / 256.0); vec2 ff = fract(gp * 1.15) - 0.5 - (fh.xy - 0.5) * 0.6;
  float fl = step(0.66, fh.z) * smoothstep(0.52, 0.66, gB.w) * (1.0 - smoothstep(0.38, 0.46, gm.r)) * gNear;
  float fa = atan(ff.y, ff.x); float fr = length(ff) / (0.11 + 0.02 * cos(fa * 5.0));
  vec3 fc = fh.w < 0.4 ? vec3(1.0) : fh.w < 0.7 ? vec3(1.0, 0.42, 0.66) : vec3(1.0, 0.83, 0.2);
  gc = mix(gc, gc * 0.8, fl * smoothstep(1.5, 1.0, length(ff - vec2(0.02, 0.03)) / 0.12));
  gc = mix(gc, fc, fl * smoothstep(1.05, 0.9, fr)); gc = mix(gc, vec3(1.0, 0.66, 0.08), fl * smoothstep(0.42, 0.34, fr));`
      : ''
  }
  ${
    world === 'ville' && rich
      ? `// Paving stones, each with its own tone.
  vec2 gt = gp / vec2(2.8, 1.8); gt.x += 0.5 * mod(floor(gt.y), 2.0); vec2 gi = floor(gt); vec2 ge0 = min(fract(gt), 1.0 - fract(gt)) * vec2(2.8, 1.8);
  float gTile = 1.0 - smoothstep(0.1, 0.4, gpx);
  gc *= mix(1.0, 0.94 + 0.12 * texture2D(uNoise, (gi + 0.5) / 256.0).x, gTile);
  gc = mix(gc, uG[4] * 0.92, (1.0 - smoothstep(0.035, 0.035 + gpx * 1.2 + 0.01, min(ge0.x, ge0.y))) * gTile * 0.75);`
      : ''
  }
  ${
    world === 'plage'
      ? `// Ripples left by the wind, only on dry sand.
  float gDry = 1.0 - smoothstep(0.25, 0.5, gm.r);
  ${rich ? 'gn += vec2(0.28, 0.96) * cos((gp.x * 0.55 + gp.y * 1.9) * 2.0 + gA.y * 16.0 + gB.z * 6.0) * 0.2 * gDry * gNear;' : ''}`
      : ''
  }
  ${world === 'neige' ? 'gn += (gB.xy - 0.5) * 0.45 + (gC.zw - 0.5) * 0.35;' : ''}
  // Second area: lawns of the town, floor of the craters.
  float gw2 = fwidth(gm.g) + 0.004; float g2 = smoothstep(0.5 - gw2, 0.5 + gw2, gm.g);
  ${
    world === 'ville'
      ? 'vec3 gl = uG[5] * (0.86 + 0.3 * gC.x + 0.1 * gD.x); gc = mix(gc, uG[4] * 0.95, smoothstep(0.34, 0.42, gm.g) * (1.0 - g2)); gc = mix(gc, gl, g2);'
      : world === 'espace'
        ? 'gc = mix(gc, uG[5], smoothstep(0.2, 0.8, gm.g) * 0.75);'
        : 'gc = mix(gc, uG[5], g2 * 0.6);'
  }
  // The path, with its darker fringe.
  float gw1 = fwidth(gm.r) + 0.003; float g1 = smoothstep(0.5 - gw1, 0.5 + gw1, gm.r);
  vec3 gq = mix(uG[3], uG[4], clamp((0.86 - gm.r) * 1.9, 0.0, 1.0) * 0.65) * (0.93 + 0.12 * gC.w + 0.06 * gD.y);
  ${
    garden && rich
      ? `// Pebbles, round and lit from the same side as everything.
  vec2 ps = gp * 1.9; vec2 pi = floor(ps); vec4 ph = texture2D(uNoise, (pi + 0.5) / 256.0); vec2 pf = fract(ps) - 0.5 - (ph.xy - 0.5) * 0.5;
  float pr = 0.07 + 0.13 * ph.w; float pd = length(pf * vec2(1.0, 1.2)); float pOn = step(0.62, ph.z) * gNear;
  gq = mix(gq, gq * 0.78, pOn * smoothstep(pr * 1.5, pr, length(pf + vec2(0.03, 0.03))));
  gq = mix(gq, mix(vec3(0.93, 0.87, 0.78), vec3(0.76, 0.66, 0.55), ph.x) * (0.95 - dot(pf, vec2(0.7, 0.9)) * 1.6), pOn * smoothstep(pr, pr * 0.82, pd));`
      : ''
  }
  ${world === 'plage' || world === 'espace' ? '' : 'gc = mix(gc, uG[2] * 0.86, smoothstep(0.24, 0.5, gm.r) * (1.0 - g1) * 0.6);'}
  ${world === 'plage' ? 'gc = mix(gc, gq, smoothstep(0.3, 0.62, gm.r));' : world === 'espace' ? '' : 'gc = mix(gc, gq, g1);'}
  ${
    world === 'neige' && rich
      ? `// The snow glitters when the saucer moves.
  vec2 si = floor(gp * 7.0); vec4 sh = texture2D(uNoise, (si + 0.5) / 256.0);
  gGlow += vec3(0.95, 0.97, 1.0) * step(0.9, sh.x) * pow(0.5 + 0.5 * sin(uTime * 1.4 + sh.y * 60.0 + dot(cameraPosition.xz, vec2(0.9, 1.3))), 14.0) * smoothstep(0.34, 0.08, length(fract(gp * 7.0) - 0.5 - (sh.zw - 0.5) * 0.3)) * gNear * 0.9;`
      : ''
  }
  ${
    world === 'espace'
      ? `// Veins of light in the rock.
  float gv = smoothstep(0.9, 1.0, 1.0 - abs(2.0 * gB.z - 1.0)) * smoothstep(0.42, 0.62, gA.z) * (1.0 - smoothstep(0.3, 0.5, gm.g));
  gGlow += mix(uG[3], uG[4], smoothstep(0.35, 0.65, gA.w)) * gv * (0.6 + 0.25 * sin(uTime * 1.3 + gp.x * 0.35 + gp.y * 0.2));
  ${rich ? 'gn += (gC.xy - 0.5) * 0.5;' : ''}`
      : ''
  }
  diffuseColor.rgb = gc;`;
}

/** Slopes catch the light: goes after the normal is known. */
export const GLSL_GROUND_NORMAL = 'normal = normalize(normal + (viewMatrix * vec4(-gn.x, 0.0, -gn.y, 0.0)).xyz * 0.8);';
