import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../kit/rng';
import type { WorldId, ZouipWorld } from './catalog';
import { LEVELS, lighten } from './engine';
import { GLSL_GROUND_NORMAL, GLSL_GROUND_PARS, GLSL_TEX_NOISE, NOISE_SIZE, dataTexture, glslGround, noiseBytes } from './ground';
import type { CrowdFx, CrowdKind } from './look';
import { levelGeometry, soupOf } from './models';

/**
 * The look and the effects of Ziggy Zouip!, all written here (no texture to
 * load): a glossy toy material lit by the saucer's beam, living water, a
 * painted sky, soft 3D clouds, sparks, shock waves, light ribbons.
 * Every effect runs on the graphics chip and costs one draw call.
 */

/** Values shared by every material of a flight; the scene updates them once per frame. */
export const makeShared = (world: ZouipWorld) => ({
  uTime: { value: 0 },
  /** Random bytes: one read gives four smooth noises (`zTex`), much cheaper than working them out. */
  uNoise: { value: dataTexture(noiseBytes(rng(5)), NOISE_SIZE, true) as THREE.Texture },
  /** Light of the beams on the ground and on things: x, z, radius, strength. */
  uBeam: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
  uBeamColor: { value: new THREE.Color('#ffffff') },
  uRim: { value: new THREE.Color(world.id === 'espace' ? '#a58bff' : world.id === 'neige' ? '#cfe2ff' : '#fff3cf').multiplyScalar(world.id === 'espace' ? 0.55 : 0.32) },
  /** The light of the day (`day.ts`): 0 day … 1 night, 0…1 golden evening, and the sky. */
  uNight: { value: 0 },
  uGold: { value: 0 },
  uSkyA: { value: new THREE.Color(world.sky[0]) },
  uSkyB: { value: new THREE.Color(world.sky[1]) },
  /** Shadows of the clouds that drift over the world. */
  uCloud: { value: world.id === 'espace' ? 0 : world.id === 'neige' ? 0.1 : 0.17 },
});
export type Shared = ReturnType<typeof makeShared>;

const NOISE = `
float zHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float zNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(zHash(i), zHash(i + vec2(1, 0)), f.x), mix(zHash(i + vec2(0, 1)), zHash(i + vec2(1, 1)), f.x), f.y); }
`;

/** The painted ground of an island (`ground.ts`). */
export interface GroundPaint {
  world: WorldId;
  map: THREE.Texture;
  colors: THREE.Color[];
  /** With grain, grass strokes, pebbles, tiles and sparkles. */
  rich: boolean;
}

export interface ToyOptions {
  shared: Shared;
  /** Physically based with reflections (capable devices), or the light version. */
  shiny: boolean;
  roughness?: number;
  metalness?: number;
  /** Clear varnish (the saucer). */
  varnish?: boolean;
  ground?: GroundPaint;
  /** Mottled paint, for what lies flat on the ground (roads, towels). */
  grain?: boolean;
  /** Sways in the wind (grass). */
  wind?: boolean;
  /** Loses light at night (the clouds). */
  dim?: boolean;
  /** Windows and lamps (`aLit` in the model) that shine at night. */
  lit?: boolean;
  extra?: THREE.MeshStandardMaterialParameters;
}

/** Shadows of the clouds that drift over the world, 0–1. */
const CLOUD = (p: string) => `smoothstep(0.46, 0.72, zTex(${p} * 0.045 + uTime * vec2(0.035, 0.02)).x * 0.7 + zTex(${p} * 0.12 + uTime * vec2(0.05, 0.03)).y * 0.3)`;

/** Smooth, slightly glossy "vinyl toy" with a soft rim of light. Colours come from the vertices. */
export function toyMaterial(o: ToyOptions): THREE.Material {
  const base = { vertexColors: true, ...o.extra };
  const m = o.shiny
    ? o.varnish
      ? new THREE.MeshPhysicalMaterial({ ...base, roughness: o.roughness ?? 0.35, metalness: o.metalness ?? 0, clearcoat: 1, clearcoatRoughness: 0.12 })
      : new THREE.MeshStandardMaterial({ ...base, roughness: o.roughness ?? 0.48, metalness: o.metalness ?? 0 })
    : new THREE.MeshLambertMaterial(base as THREE.MeshLambertMaterialParameters);
  // Wide flat things need the shade of the clouds at each pixel; a toy is small: once per corner is enough.
  const wide = Boolean(o.ground || o.grain);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.shared, o.ground ? { uGround: { value: o.ground.map }, uG: { value: o.ground.colors } } : {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vZw; uniform float uTime; ${wide ? '' : `uniform sampler2D uNoise; varying float vCl; ${GLSL_TEX_NOISE}`} ${o.lit ? 'attribute float aLit; varying float vLit;' : ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${o.lit ? 'vLit = aLit;' : ''}
        ${o.wind ? 'float zs = sin(uTime * 2.1 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.22); transformed.x += (0.10 + 0.13 * zs) * position.y; transformed.z += 0.07 * sin(uTime * 1.4 + instanceMatrix[3].z) * position.y;' : ''}`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 zw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        zw = instanceMatrix * zw;
        #endif
        vZw = (modelMatrix * zw).xyz;
        ${wide ? '' : `vCl = ${CLOUD('vZw.xz')};`}`
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vZw; uniform float uTime; uniform vec4 uBeam[2]; uniform vec3 uBeamColor; uniform vec3 uRim; uniform float uCloud; uniform float uNight; uniform float uGold; ${wide ? `uniform sampler2D uNoise; ${GLSL_TEX_NOISE}` : 'varying float vCl;'} ${o.ground ? GLSL_GROUND_PARS : ''} ${o.lit ? 'varying float vLit;' : ''}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${o.grain ? 'diffuseColor.rgb *= 0.88 + 0.13 * zTex(vZw.xz * 0.45).x + 0.09 * zTex(vZw.xz * 2.3).y;' : ''}
        ${o.ground ? glslGround(o.ground.world, o.ground.rich) : ''}`
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.ground ? GLSL_GROUND_NORMAL : ''}`)
      .replace(
        '#include <opaque_fragment>',
        `float zc = ${wide ? CLOUD('vZw.xz') : 'vCl'};
        outgoingLight *= 1.0 - uCloud * (1.0 - 0.7 * uNight) * zc;
        ${o.dim ? 'outgoingLight *= mix(vec3(1.0), vec3(0.42, 0.46, 0.66), uNight);' : ''}
        ${o.lit ? 'outgoingLight = mix(outgoingLight, mix(diffuseColor.rgb, vec3(1.0, 0.8, 0.4), 0.55) * 1.7, vLit * uNight * 0.92);' : ''}
        ${wide ? '' : 'float zr = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.6); outgoingLight += mix(mix(uRim, vec3(0.75, 0.42, 0.18), uGold * 0.8), vec3(0.2, 0.32, 0.72), uNight) * zr * (0.35 + diffuseColor.rgb);'}
        for (int i = 0; i < 2; i++) {
          float zd = distance(vZw.xz, uBeam[i].xy) / uBeam[i].z;
          outgoingLight += diffuseColor.rgb * uBeamColor * uBeam[i].w * (1.0 - smoothstep(0.7, 1.12, zd)) * (0.42 + 0.75 * uNight);
          // At night the light spills around.
          outgoingLight += diffuseColor.rgb * uBeamColor * uBeam[i].w * uNight * 0.35 / (1.0 + zd * zd * 0.55);
        }
        ${o.ground ? 'outgoingLight += gGlow;' : ''}
        #include <opaque_fragment>`
      );
  };
  m.customProgramCacheKey = () => `zouip-${o.lit ? 'l' : ''}${o.dim ? 'd' : ''}${o.grain ? 'g' : ''}${o.wind ? 'w' : ''}${o.varnish ? 'v' : ''}${o.ground ? o.ground.world + (o.ground.rich ? '+' : '') : ''}`;
  return m;
}

/** WebGL: one InstancedMesh per kind and level of detail, each reading its part of the engine's memory. */
export function makeCrowd(kinds: CrowdKind[], places: number, matrices: Float32Array, mats: { toy: THREE.Material; gold: THREE.Material; blob: THREE.Material }, shadows: boolean): CrowdFx {
  const parts: { m: THREE.InstancedMesh; at: number; count: number }[] = [];
  const add = (g: THREE.BufferGeometry, mat: THREE.Material, at: number, n: number, count: number) => {
    const m = new THREE.InstancedMesh(g, mat, 0);
    m.instanceMatrix = new THREE.InstancedBufferAttribute(matrices.subarray(at * 16, (at + n) * 16), 16).setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    parts.push({ m, at, count });
    return m;
  };
  kinds.forEach((k, i) =>
    k.levels.forEach((g, level) => {
      add(g, k.golden ? mats.gold : mats.toy, level * places + k.first, k.places, level * kinds.length + i).castShadow = shadows && level < LEVELS - 1;
    })
  );
  const blobs = add(new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2), mats.blob, LEVELS * places, places, -1);
  blobs.renderOrder = 1;
  return {
    objects: parts.map((p) => p.m),
    update(counts, blobN) {
      for (const { m, count } of parts) {
        const n = count < 0 ? blobN : counts[count];
        m.count = n;
        m.visible = n > 0;
        if (!n) continue;
        // Only what is used travels to the graphics chip.
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, n * 16);
        m.instanceMatrix.needsUpdate = true;
      }
    },
    bind(from) {
      for (const { m, at } of parts) (m.instanceMatrix as { array: THREE.TypedArray }).array = from.subarray(at * 16, at * 16 + m.instanceMatrix.array.length);
    },
    dispose() {
      for (const { m } of parts) m.dispose();
    },
  };
}

/** A small studio made of the world's own colours: what shines on the toys. */
export function worldEnvironment(renderer: THREE.WebGLRenderer, world: ZouipWorld): { texture: THREE.Texture; dispose: () => void } {
  const s = new THREE.Scene();
  const c = (v: string, k = 1) => new THREE.Color(v).multiplyScalar(k);
  s.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { a: { value: c(world.sky[0], 1.1).lerp(c('#ffffff'), 0.25) }, b: { value: c(world.sky[1], 1.2) }, g: { value: c(world.ground[0], 0.75) } },
        vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 a; uniform vec3 b; uniform vec3 g; varying vec3 p; void main() { float y = normalize(p).y; gl_FragColor = vec4(y > 0.0 ? mix(b, a, sqrt(y)) : mix(b, g, min(1.0, -y * 5.0)), 1.0); }',
      })
    )
  );
  // Soft boxes: the round highlights of a toy photo.
  for (const [x, y, z, w, k] of [[4, 7, 4, 3.2, 9], [-6, 5, 2, 2.2, 5], [0, 4, -7, 4, 3]] as const) {
    const q = new THREE.Mesh(new THREE.CircleGeometry(w, 24), new THREE.MeshBasicMaterial({ color: c('#fff6e4', k), side: THREE.DoubleSide }));
    q.position.set(x, y, z);
    q.lookAt(0, 0, 0);
    s.add(q);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.02);
  s.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    (m.material as THREE.Material | undefined)?.dispose();
  });
  pmrem.dispose();
  return { texture: rt.texture, dispose: () => rt.dispose() };
}

/* ───────────── Sky, clouds, water ───────────── */

/** The sky all around: a gradient, a big soft sun with rays, or stars and a nebula. */
export function makeSky(world: ZouipWorld, shared: Shared): THREE.Mesh {
  const night = world.id === 'espace';
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: { uTime: shared.uTime, a: shared.uSkyA, b: shared.uSkyB, uNight: shared.uNight, uGold: shared.uGold, sun: { value: new THREE.Vector3(0.42, 0.1, -0.9).normalize() } },
      vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.9999; }',
      fragmentShader: `uniform float uTime; uniform float uNight; uniform float uGold; uniform vec3 a; uniform vec3 b; uniform vec3 sun; varying vec3 p; ${NOISE}
        void main() {
          vec3 d = normalize(p);
          vec3 c = mix(b, a, smoothstep(-0.42, 0.3, d.y));
          // The sun, lower and wider in the evening, with its rays.
          float day = 1.0 - uNight;
          float s = max(dot(d, sun), 0.0);
          vec3 q = d - sun * s; float an = atan(q.y, q.x);
          float rays = 0.5 + 0.5 * sin(an * 9.0 + uTime * 0.12) * sin(an * 5.0 - uTime * 0.07);
          c += mix(vec3(1.0, 0.86, 0.56), vec3(1.0, 0.6, 0.28), uGold) * ${night ? '0.0' : '1.0'} * day * (pow(s, mix(6.0, 3.0, uGold)) * (0.2 + 0.3 * uGold) * (0.6 + 0.6 * rays) + pow(s, 180.0) * 1.6);
          // The night: a milky way, stars that twinkle, a big moon${world.id === 'neige' ? ', northern lights' : ''}.
          if (uNight > 0.02) {
            float band = exp(-dot(d, normalize(vec3(0.5, 0.62, 0.35))) * dot(d, normalize(vec3(0.5, 0.62, 0.35))) * 10.2);
            c += uNight * band * (vec3(0.42, 0.3, 0.75) * zNoise(d.xy * 5.0 + d.z * 3.0) + vec3(0.1, 0.35, 0.6) * zNoise(d.zy * 9.0)) * ${night ? '1.1' : '0.6'};
            ${night ? 'c += uNight * vec3(0.55, 0.16, 0.65) * zNoise(d.xy * 4.0 + 3.0) * zNoise(d.zy * 7.0 + 9.0) * 0.8;' : ''}
            for (int k = 0; k < 2; k++) {
              vec2 g = d.xy / (abs(d.z) + 0.35) * (k == 0 ? 44.0 : 85.0); vec2 id = floor(g) + float(k) * 57.0; float h = zHash(id + (d.z > 0.0 ? 71.0 : 0.0));
              float st = step(0.9, h) * smoothstep(0.17 * h, 0.0, length(fract(g) - 0.5 - (vec2(zHash(id + 5.0), zHash(id + 9.0)) - 0.5) * 0.5));
              c += uNight * st * (0.6 + 0.4 * sin(uTime * 2.0 + h * 90.0)) * vec3(1.6, 1.5, 1.9);
            }
            vec3 mo = normalize(vec3(-0.5, 0.06, -0.86)); float m = dot(d, mo);
            float disc = smoothstep(0.9972, 0.9977, m);
            c = mix(c, vec3(1.25, 1.2, 1.0) * (0.86 + 0.2 * zNoise((d.xy - mo.xy) * 34.0)), disc * uNight) + vec3(0.6, 0.68, 1.0) * pow(max(m, 0.0), 40.0) * 0.3 * uNight;
            ${world.id === 'neige' ? 'float au = zNoise(vec2(d.x * 3.0 + sin(d.y * 5.0 + uTime * 0.2), uTime * 0.1)); c += uNight * smoothstep(-0.35, 0.05, d.y) * smoothstep(0.55, 0.1, d.y) * pow(au, 2.0) * mix(vec3(0.1, 1.0, 0.6), vec3(0.6, 0.3, 1.0), smoothstep(-0.1, 0.35, d.y)) * 0.75;' : ''}
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

/** The same model with fewer corners and triangles: `level` as in `DETAIL`. */
export function slim(g: THREE.BufferGeometry, level: number): THREE.BufferGeometry {
  const soup = g.index ? g.toNonIndexed() : g;
  if (!soup.getAttribute('aLit')) soup.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(soup.getAttribute('position').count), 1));
  const l = lighten(soupOf(soup));
  const out = levelGeometry(l, level);
  l.free();
  soup.dispose();
  g.dispose();
  return out;
}

/** One puffy cloud. */
export function cloudGeometry(level: number): THREE.BufferGeometry {
  const blobs = [[0, 0, 0, 1], [0.95, -0.08, 0.1, 0.72], [-0.95, -0.1, 0.05, 0.76], [0.45, 0.42, 0, 0.7], [-0.4, 0.36, -0.1, 0.66], [1.6, -0.24, 0, 0.45], [-1.6, -0.25, 0.1, 0.48], [0.2, -0.05, 0.6, 0.6]].map(([x, y, z, s]) =>
    new THREE.SphereGeometry(s, 14, 10).scale(1, 0.82, 1).translate(x, y, z)
  );
  const geo = mergeGeometries(blobs)!;
  blobs.forEach((g) => g.dispose());
  geo.deleteAttribute('uv');
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3));
  return slim(geo, level);
}

/** Many copies of a model, in groups of neighbours: the groups out of sight are not drawn at all. */
export function scatter(g: THREE.BufferGeometry, mat: THREE.Material, places: THREE.Matrix4[], group: (at: THREE.Vector3) => number | string): THREE.InstancedMesh[] {
  const sets = new Map<number | string, THREE.Matrix4[]>();
  const at = new THREE.Vector3();
  for (const m of places) {
    const k = group(at.setFromMatrixPosition(m));
    if (!sets.has(k)) sets.set(k, []);
    sets.get(k)!.push(m);
  }
  return [...sets.values()].map((list) => {
    const mesh = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    return mesh;
  });
}

/** A sea of clouds under and around the island, wide enough for the flight in the sky. `slices`: groups of neighbours. */
export function placeClouds(g: THREE.BufferGeometry, mat: THREE.Material, count: number, radius: number, r: () => number, slices: number): THREE.Group {
  const o = new THREE.Object3D();
  const places = Array.from({ length: count }, (_, i) => {
    // One third close to the shore, the others as far as the horizon.
    const far = i % 3 > 0;
    const a = i * 2.39996 + r() * 0.4;
    const d = far ? radius + 40 + Math.sqrt((i + 1) / count) * 330 : radius + 12 + r() * 40;
    const s = far ? 13 + r() * 22 : 6 + r() * 9;
    o.position.set(Math.cos(a) * d, (far ? -34 : -18) - r() * 18 + s * 0.4, Math.sin(a) * d);
    o.rotation.y = r() * 6;
    o.scale.set(s * (1 + r() * 0.5), s * 0.7, s);
    o.updateMatrix();
    return o.matrix.clone();
  });
  const group = new THREE.Group();
  group.add(...scatter(g, mat, places, (p) => Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (Math.PI * 2)) * slices * 0.9999)));
  return group;
}

/** Water falling from the edge of the island into the clouds: x, z on the edge, width. */
export interface Fall {
  angle: number;
  width: number;
}
export function fallGeometry(falls: Fall[], radius: number, height: number): THREE.BufferGeometry {
  const geos = falls.map((f) => {
    const g = new THREE.PlaneGeometry(f.width, 1, 6, 16);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const v = 0.5 - p.getY(i); // 0 at the top
      const x = p.getX(i) * (1 + v * 0.35);
      // Over the lip, then straight down.
      const out = radius + 0.6 + 4.2 * (1 - Math.exp(-v * 7));
      p.setXYZ(i, x, 0.1 - v * v * height * 0.55 - v * height * 0.45, out);
    }
    return g.rotateY(-f.angle + Math.PI / 2);
  });
  const out = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  return out;
}
export function makeFalls(falls: Fall[], radius: number, shared: Shared): THREE.Mesh {
  const m = new THREE.Mesh(
    fallGeometry(falls, radius, 46),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      uniforms: { uTime: shared.uTime, uNight: shared.uNight },
      vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform float uNight; varying vec2 vU; ${NOISE}
        void main() { float v = 1.0 - vU.y; float n = zNoise(vec2(vU.x * 9.0, v * 5.0 - uTime * 2.6)) * 0.6 + zNoise(vec2(vU.x * 24.0, v * 12.0 - uTime * 4.2)) * 0.4;
          vec3 c = mix(vec3(0.25, 0.72, 0.95), vec3(1.0), smoothstep(0.42, 0.75, n + v * 0.25)) * mix(1.0, 0.55, uNight);
          float a = smoothstep(0.0, 0.12, vU.x) * smoothstep(1.0, 0.88, vU.x) * smoothstep(1.0, 0.55, v) * (0.75 + 0.25 * n);
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  m.renderOrder = 1;
  return m;
}

/** Puffy 3D clouds (one draw call). */
export function makeClouds(world: ZouipWorld, radius: number, count: number, r: () => number, shared: Shared): THREE.Group {
  const night = world.id === 'espace';
  const mat = toyMaterial({ shared: { ...shared, uCloud: { value: 0 } }, shiny: false, dim: !night, extra: { color: night ? '#7a55d8' : '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.32, fog: false } });
  // They glow with the colour of the sky, whatever the hour.
  (mat as THREE.MeshLambertMaterial).emissive = shared.uSkyB.value;
  return placeClouds(cloudGeometry(count > 60 ? 1 : 2), mat, count, radius, r, 10);
}

export interface Pond {
  x: number;
  z: number;
  rx: number;
  rz: number;
}

/** The surfaces of water, with `aEdge` 0 in the middle … 1 on the shore. */
export function waterGeometry(ponds: Pond[], y: number): THREE.BufferGeometry {
  const geos = ponds.map((p) => {
    const g = new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2);
    const pos = g.getAttribute('position');
    const e = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) e[i] = Math.hypot(pos.getX(i), pos.getZ(i));
    g.setAttribute('aEdge', new THREE.BufferAttribute(e, 1));
    return g.scale(p.rx, 1, p.rz).translate(p.x, y, p.z);
  });
  const out = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  return out;
}

/** Living water: slow waves of light, glints, and foam breathing along the shore. */
/** `shore`: width of the foam compared with the size of the water (small for a whole sea). */
export function makeWater(ponds: Pond[], shared: Shared, colors: { deep: string; light: string }, opts: { y: number; foam?: boolean; scale?: number; shore?: number }): THREE.Mesh {
  const m = new THREE.Mesh(
    waterGeometry(ponds, opts.y),
    new THREE.ShaderMaterial({
      depthWrite: false,
      fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: shared.uTime, uNight: shared.uNight, uGold: shared.uGold, uBeam: shared.uBeam, uBeamColor: shared.uBeamColor, deep: { value: new THREE.Color(colors.deep) }, light: { value: new THREE.Color(colors.light) }, uFoam: { value: opts.foam === false ? 0 : 1 }, uScale: { value: opts.scale ?? 1 }, uShore: { value: opts.shore ?? 1 } },
      vertexShader: `attribute float aEdge; varying float vE; varying vec3 vW;
        #include <fog_pars_vertex>
        void main() { vE = aEdge; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uTime; uniform vec3 deep; uniform vec3 light; uniform float uFoam; uniform float uShore; uniform float uNight; uniform float uGold; uniform float uScale; uniform vec4 uBeam[2]; uniform vec3 uBeamColor; varying float vE; varying vec3 vW; ${NOISE}
        #include <fog_pars_fragment>
        void main() {
          vec2 p = vW.xz * 0.55 * uScale;
          vec2 w = p + vec2(zNoise(p * 0.8 + uTime * 0.25), zNoise(p * 0.8 - uTime * 0.21 + 7.0)) * 1.8;
          // bright veins of light, like at the bottom of a pool
          float v = abs(zNoise(w * 1.3 + uTime * 0.18) - 0.5) * 2.0;
          float v2 = abs(zNoise(w * 2.1 - uTime * 0.23 + 20.0) - 0.5) * 2.0;
          float veins = pow(1.0 - v, 7.0) + 0.6 * pow(1.0 - v2, 8.0);
          vec3 c = mix(deep, light, smoothstep(0.35, 1.0, vE) * 0.6 * uFoam + zNoise(p * 0.5 + uTime * 0.06) * 0.35);
          c += light * veins * 0.55;
          float glint = smoothstep(0.93, 1.0, zNoise(p * 7.0 + uTime * 0.7)) * smoothstep(0.55, 0.9, zNoise(p * 3.0 - uTime * 0.4));
          c += glint * 1.6;
          float shore = 1.0 - (1.0 - vE) / uShore + 0.035 * sin(uTime * 1.4 + (vW.x + vW.z) * 1.3 * uScale) + 0.05 * zNoise(vW.xz * 1.6 * uScale);
          c = mix(c, vec3(1.0), uFoam * (smoothstep(0.93, 0.97, shore) + 0.45 * smoothstep(0.03, 0.0, abs(shore - 0.84))));
          c *= mix(vec3(1.0), vec3(1.12, 0.86, 0.74), uGold * 0.6) * mix(vec3(1.0), vec3(0.3, 0.4, 0.66), uNight);
          c += glint * uNight * 0.7;
          for (int i = 0; i < 2; i++) c += uBeamColor * uBeam[i].w * (1.0 - smoothstep(0.7, 1.1, distance(vW.xz, uBeam[i].xy) / uBeam[i].z)) * 0.22;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    })
  );
  return m;
}

/* ───────────── Sparks ───────────── */

export interface SparkOptions {
  color: THREE.ColorRepresentation | readonly THREE.ColorRepresentation[];
  n: number;
  /** Size in world units. */
  size: number;
  /** Speed outwards, and extra speed upwards. */
  speed: number;
  up?: number;
  gravity?: number;
  life?: number;
  /** 0 soft light, 1 star, 2 puff of dust, 3 bubble. */
  kind?: 0 | 1 | 2 | 3;
  /** Start on a ring of this radius (else from a point). */
  ring?: number;
  flat?: boolean;
}

/** Up to `max` little lights, stars and puffs, animated by the graphics chip. */
export class Sparks {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private a: THREE.BufferAttribute[];
  private c = new THREE.Color();

  constructor(private max: number, shared: Shared, glow = 1) {
    const g = new THREE.BufferGeometry();
    const mk = (name: string, n: number) => {
      const b = new THREE.BufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, b);
      return b;
    };
    this.a = [mk('position', 3), mk('aVel', 3), mk('aCol', 3), mk('aT', 4), mk('aG', 1)];
    for (let i = 0; i < max; i++) this.a[3].setXYZW(i, -99, 1, 0, 0);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uTime: shared.uTime, uH: { value: 800 }, uGlow: { value: glow } },
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: `uniform float uTime; uniform float uH; attribute vec3 aVel; attribute vec3 aCol; attribute vec4 aT; attribute float aG; varying vec3 vC; varying float vK; varying float vL; varying float vR;
          void main() {
            float age = uTime - aT.x; float l = age / aT.y;
            vC = aCol; vK = aT.w; vL = l; vR = aT.x * 7.0 + aVel.x;
            float drag = aT.w > 1.5 ? 2.6 : 1.1;
            vec3 p = position + aVel * (1.0 - exp(-drag * age)) / drag; p.y -= 0.5 * aG * age * age; p.y = max(p.y, aT.z * (aT.w > 1.5 ? 0.5 + l * 0.4 : 0.35));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float s = aT.w > 1.5 ? 0.45 + l * 0.9 : (1.0 - l * l) * min(1.0, l * 12.0 + 0.25);
            gl_PointSize = aT.z * s * uH / -mv.z;
            if (l < 0.0 || l > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; }
          }`,
        fragmentShader: `uniform float uGlow; varying vec3 vC; varying float vK; varying float vL; varying float vR;
          void main() {
            vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p); float a; float solid = 0.0; vec3 c = vC;
            if (vK < 0.5) { a = pow(max(0.0, 1.0 - r), 2.0); c = mix(c, vec3(1.0), a * a * 0.55); solid = 0.35; }
            else if (vK < 1.5) { float q = vR + vL * 3.0; p = mat2(cos(q), -sin(q), sin(q), cos(q)) * p; float k = abs(fract(atan(p.y, p.x) * 0.79577) - 0.5) * 2.0; float e = 0.44 / (1.0 - 0.53 * k); a = smoothstep(e, e - 0.12, r); solid = 1.0; c = mix(c, vec3(1.0), 0.4 * (1.0 - r) * (1.0 - r)); }
            else if (vK < 2.5) { a = smoothstep(1.0, 0.35, r) * (1.0 - vL) * 0.4; solid = 1.0; }
            else { a = smoothstep(1.0, 0.94, r) * (0.16 + 0.8 * smoothstep(0.66, 0.95, r)) + smoothstep(0.24, 0.12, length(p - vec2(-0.35, -0.38))) * 0.8; a *= 1.0 - vL * vL; solid = 0.4; }
            if (a < 0.004) discard;
            a = min(a, 1.0);
            if (vK < 1.5) c *= uGlow;
            gl_FragColor = vec4(c * a, a * solid);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      })
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
  }

  /** Pixels of a one-unit thing one unit away (after a resize). */
  setScale(pixelHeight: number, fovDeg: number) {
    this.points.material.uniforms.uH.value = pixelHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  emit(x: number, y: number, z: number, now: number, o: SparkOptions) {
    const cols = Array.isArray(o.color) ? (o.color as readonly THREE.ColorRepresentation[]) : [o.color as THREE.ColorRepresentation];
    const [pos, vel, col, t, g] = this.a;
    for (let k = 0; k < o.n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const a = o.ring ? (k / o.n) * Math.PI * 2 : Math.random() * Math.PI * 2;
      const el = o.flat ? 0.08 : Math.random() * 1.5 - 0.35;
      const s = o.speed * (0.55 + Math.random() * 0.6);
      pos.setXYZ(i, x + Math.cos(a) * (o.ring ?? 0), y, z + Math.sin(a) * (o.ring ?? 0));
      vel.setXYZ(i, Math.cos(a) * Math.cos(el) * s, Math.sin(el) * s + (o.up ?? 0) * (0.6 + Math.random() * 0.6), Math.sin(a) * Math.cos(el) * s);
      this.c.set(cols[k % cols.length]);
      col.setXYZ(i, this.c.r, this.c.g, this.c.b);
      t.setXYZW(i, now + (o.kind === 2 ? 0 : Math.random() * 0.05), (o.life ?? 0.9) * (0.7 + Math.random() * 0.5), o.size * (0.6 + Math.random() * 0.7), o.kind ?? 0);
      g.setX(i, o.gravity ?? 0);
    }
    for (const b of this.a) b.needsUpdate = true;
  }
}

/* ───────────── Shock waves ───────────── */

/** Rings of light that open on the ground or around the saucer. */
export class Waves {
  readonly group = new THREE.Group();
  private items: { m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; t: number; dur: number; r: number }[] = [];

  constructor(n = 6) {
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(
        geo,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { uT: { value: 1 }, uC: { value: new THREE.Color() } },
          vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `uniform float uT; uniform vec3 uC; varying vec2 vP;
            void main() { float r = length(vP); float w = mix(0.3, 0.06, uT); float a = smoothstep(1.0, 0.97, r) * smoothstep(1.0 - w * 2.2, 1.0 - w * 0.3, r); gl_FragColor = vec4(uC, a * pow(1.0 - uT, 1.4)); }`,
        })
      );
      m.visible = false;
      m.renderOrder = 6;
      this.items.push({ m, t: 1, dur: 1, r: 1 });
      this.group.add(m);
    }
  }

  open(x: number, y: number, z: number, radius: number, color: THREE.ColorRepresentation, dur = 0.7, power = 1.6) {
    const it = this.items.find((i) => i.t >= 1) ?? this.items[0];
    Object.assign(it, { t: 0, dur, r: radius });
    it.m.position.set(x, y, z);
    it.m.material.uniforms.uC.value.set(color).multiplyScalar(power);
    it.m.visible = true;
  }

  update(dt: number) {
    for (const i of this.items) {
      if (i.t >= 1) continue;
      i.t = Math.min(1, i.t + dt / i.dur);
      const e = 1 - (1 - i.t) ** 3;
      i.m.scale.setScalar(Math.max(0.01, i.r * e));
      i.m.material.uniforms.uT.value = i.t;
      i.m.visible = i.t < 1;
    }
  }
}

/* ───────────── The beam and the ribbon ───────────── */

/** The zouip beam: a cone of light with spirals climbing in it, and a turning ring on the ground. */
export function makeBeam(color: string, shared: Shared, motes: number) {
  const uniforms = { uTime: shared.uTime, uPower: { value: 0 }, uMega: { value: 0 }, uColor: { value: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35) }, uH: { value: 800 }, uSize: { value: 1 } };
  const rainbow = 'vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }';
  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 1, 1, 56, 1, true).translate(0, 0.5, 0),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      vertexShader: 'varying vec2 vU; varying float vF; void main() { vU = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uTime; uniform float uPower; uniform float uMega; uniform vec3 uColor; varying vec2 vU; varying float vF; ${rainbow}
        void main() {
          float sp = 0.5 + 0.5 * sin(6.2831 * (vU.x * 3.0 + vU.y * 2.6 - uTime * 1.5));
          float rg = 0.5 + 0.5 * sin(6.2831 * (vU.y * 4.0 - uTime * 2.0));
          float a = 0.10 + 0.20 * smoothstep(0.6, 1.0, sp) + 0.16 * smoothstep(0.75, 1.0, rg);
          a += 0.32 * pow(1.0 - vF, 3.0);
          // The light is behind what flies up, hardly in front: the animals must be seen.
          a *= mix(1.0, 0.85, vU.y) * smoothstep(0.0, 0.05, vU.y) * (gl_FrontFacing ? 0.36 : 1.0);
          vec3 c = mix(uColor, hue(vU.y * 1.2 - uTime * 0.7) * 1.25 + 0.25, uMega * 0.8);
          gl_FragColor = vec4(c * (1.05 + 0.5 * smoothstep(0.7, 1.0, sp)), clamp(a * uPower, 0.0, 0.85));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  cone.renderOrder = 4;
  const spot = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: 'varying vec2 vP; void main() { vP = (uv * 2.0 - 1.0) * 1.15; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform float uPower; uniform float uMega; uniform vec3 uColor; varying vec2 vP; ${rainbow}
        void main() {
          float r = length(vP); float an = atan(vP.y, vP.x) / 6.2831;
          float rim = smoothstep(0.045, 0.02, abs(r - 0.97));
          float dash = smoothstep(0.02, 0.0, abs(r - 0.86)) * smoothstep(0.35, 0.42, abs(fract(an * 14.0 - uTime * 0.6) - 0.5) + 0.2);
          float arms = smoothstep(0.62, 1.0, 0.5 + 0.5 * sin(6.2831 * (an * 4.0 + r * 1.6 + uTime * 0.9))) * smoothstep(0.95, 0.1, r);
          float glow = smoothstep(1.14, 0.95, r) * 0.12;
          vec3 c = mix(uColor, hue(an + uTime * 0.5) + 0.2, uMega * 0.8);
          float a = rim + dash * 0.8 + arms * 0.22 + glow;
          gl_FragColor = vec4(mix(c, vec3(1.0), rim * 0.6) * (1.0 + rim * 0.7), clamp(a, 0.0, 1.0) * min(1.0, uPower));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  spot.renderOrder = 2;
  // Motes of light that spiral up to the hatch.
  const g = new THREE.BufferGeometry();
  const s = new Float32Array(motes * 3);
  for (let i = 0; i < motes; i++) s.set([(i * 0.618034) % 1, 0.3 + 0.7 * ((i * 0.7548) % 1), (i * 0.5698) % 1], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(s, 3));
  const dust = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime; uniform float uH; uniform float uSize; uniform float uMega; varying float vA;
        void main() { float h = fract(position.z + uTime * (0.35 + 0.3 * position.y) * (1.0 + uMega)); float r = mix(0.95, 0.18, h) * position.y; float a = 6.2831 * position.x + h * 7.0;
        vec4 mv = modelViewMatrix * vec4(cos(a) * r, h, sin(a) * r, 1.0); vA = sin(h * 3.1416); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * (0.5 + position.x) * uH / -mv.z; }`,
      fragmentShader: 'uniform float uPower; uniform vec3 uColor; varying float vA; void main() { float r = length(gl_PointCoord * 2.0 - 1.0); float a = pow(max(0.0, 1.0 - r), 2.0); gl_FragColor = vec4(uColor * 1.6 + a, a * vA * 0.8 * min(1.0, uPower)); }',
    })
  );
  dust.frustumCulled = false;
  dust.renderOrder = 5;
  cone.add(dust);
  return { cone, spot, uniforms };
}
export type Beam = ReturnType<typeof makeBeam>;

/** A ribbon of light behind the saucer; all the colours of the rainbow in Mega-Zouip. */
export class Ribbon {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private pts: THREE.Vector3[];
  private pos: THREE.BufferAttribute;
  private side = new THREE.Vector3();

  constructor(color: string, private n = 30) {
    this.pts = Array.from({ length: n }, () => new THREE.Vector3());
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      uv.push(0, i / (n - 1), 1, i / (n - 1));
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uC: { value: new THREE.Color(color) }, uMega: { value: 0 }, uA: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 uC; uniform float uMega; uniform float uA; varying vec2 vU;
          vec3 hue(float h) { return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
          void main() { float x = abs(vU.x * 2.0 - 1.0);
            float lines = max(smoothstep(0.16, 0.0, abs(x - 0.82)), 0.35 * smoothstep(1.0, 0.0, x));
            float full = smoothstep(1.0, 0.92, x);
            vec3 c = mix(mix(uC, vec3(1.0), 0.4), hue(vU.x * 0.83) * 1.2 + 0.12, uMega);
            gl_FragColor = vec4(c * 1.2, mix(lines * 0.6, full * 0.8, uMega) * pow(1.0 - vU.y, 1.5) * uA);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  /** `power` 0–1: how visible; `width`: half-width in world units. */
  update(head: THREE.Vector3, width: number, power: number, mega: number, dt: number) {
    const p = this.pts;
    if (p[0].lengthSq() === 0) p.forEach((q) => q.copy(head));
    p[0].copy(head);
    // Each point runs after the one before: a soft, continuous curve at any frame rate.
    const k = 1 - Math.exp(-dt * 38);
    for (let i = 1; i < this.n; i++) p[i].lerp(p[i - 1], k);
    const u = this.mesh.material.uniforms;
    u.uA.value = power;
    u.uMega.value = mega;
    this.mesh.visible = power > 0.02;
    if (!this.mesh.visible) return;
    for (let i = 0; i < this.n; i++) {
      const a = p[Math.max(0, i - 1)];
      const b = p[Math.min(this.n - 1, i + 1)];
      this.side.set(b.z - a.z, 0, a.x - b.x);
      const l = this.side.length();
      const w = l > 1e-4 ? (width * (1 - (i / this.n) * 0.45)) / l : 0;
      this.pos.setXYZ(i * 2, p[i].x - this.side.x * w, p[i].y, p[i].z - this.side.z * w);
      this.pos.setXYZ(i * 2 + 1, p[i].x + this.side.x * w, p[i].y, p[i].z + this.side.z * w);
    }
    this.pos.needsUpdate = true;
  }
}
