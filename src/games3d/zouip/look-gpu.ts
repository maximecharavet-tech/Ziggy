import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { ZouipWorld } from './catalog';
import { LEVELS } from './engine';
import { cloudGeometry, fallGeometry, makeShared, placeClouds, waterGeometry, type GroundPaint, type Shared, type SparkOptions } from './fx';
import { MAP_SIZE, NOISE_SIZE } from './ground';
import type { Look } from './look';
import { showAll } from './look-gl';
import type { BareSpot } from './models';

/* TSL (three's shading language) builds graphs at run time: its types follow every swizzle and make this file
   unreadable without helping, so the nodes are left loose here. The rest of the game stays strictly typed. */
/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;
const {
  Fn, If, abs, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, color: colorNode, cos, diffuseColor, dot, emissive, exp, faceDirection, float, floor, fract, fwidth, hash,
  instanceIndex, instancedArray, instancedBufferAttribute, length, max, min, mix, mod, modelWorldMatrix, mrt, mx_noise_float, normalGeometry, normalView, normalWorld, normalize, output, pass,
  positionGeometry, positionLocal, positionViewDirection, positionWorld, pow, select, sin, smoothstep, step, storage, texture, transformNormalToView, uint, uniform, uv, varying, vec2, vec3,
  vec4,
} = TSL as unknown as Record<string, any>;

/**
 * The WebGPU look, for recent devices: the same world as `look-gl.ts`, plus
 * what only the new graphics interface can do — thousands of sparks with real
 * physics computed on the chip, and a meadow of blades that lie down under
 * the saucer, with its flowers, and a glow made only from what shines.
 */

/** Part of the sky light that comes from the soft boxes (measured against the WebGL picture). */
const SKY_BOXES = 1.5;

/** Smooth noise 0–1. */
const noise = (p: N): N => mx_noise_float(p).mul(0.5).add(0.5);
const hue = (h: N): N => clamp(abs(fract(h.add(vec3(0, 0.667, 0.333))).mul(6).sub(3)).sub(1), 0, 1);

/** The graphics chip, asked for before touching the canvas: if it says no, the canvas is still good for WebGL. */
async function openDevice(force: boolean): Promise<any> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(o?: object): Promise<any> } }).gpu;
    const adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' });
    // A software adapter would be slower than WebGL.
    if (!adapter || (!force && (adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter))) return null;
    if (adapter.limits.maxStorageBuffersPerShaderStage < 8) return null;
    return await adapter.requestDevice({ requiredFeatures: [...adapter.features] });
  } catch {
    return null;
  }
}

/** Null when this device has no (good) WebGPU: the canvas was not touched. */
export async function makeGpuLook(canvas: HTMLCanvasElement, world: ZouipWorld, force: boolean): Promise<Look | null> {
  const device = await openDevice(force);
  if (!device) return null;
  const phone = Math.min(window.screen?.width ?? 1000, window.screen?.height ?? 1000) < 600;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, device } as ConstructorParameters<typeof THREE.WebGPURenderer>[0]);
  await renderer.init();
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) {
    renderer.dispose();
    device.destroy();
    throw new Error('no WebGPU');
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.onDeviceLost = () => look.onLost?.();
  /** What the chip refused while the shaders were prepared. */
  const refused: string[] = [];
  renderer.onError = (e: unknown) => void refused.push(String((e as { message?: string } | null)?.message ?? e));

  // The shared values, as uniforms of the shading language (same shape as in WebGL).
  const base = makeShared(world);
  const time: N = uniform(0);
  const beam: N[] = base.uBeam.value.map((v) => uniform(v));
  const beamColor: N = uniform(base.uBeamColor.value);
  const rim: N = uniform(base.uRim.value);
  const cloud: N = uniform(base.uCloud.value);
  const night: N = uniform(0);
  const gold: N = uniform(0);
  const skyA: N = uniform(base.uSkyA.value);
  const skyB: N = uniform(base.uSkyB.value);
  const shared: Shared = {
    uNoise: base.uNoise, uNight: night, uGold: gold, uSkyA: skyA, uSkyB: skyB, uTime: time, uBeam: { value: beam.map((b) => b.value) }, uBeamColor: beamColor, uRim: rim, uCloud: cloud };

  const beamLight = (soft: number): N => beam.reduce((sum: N, b: N) => sum.add(b.w.mul(float(1).sub(smoothstep(0.7, 1.12, length(positionWorld.xz.sub(b.xy)).div(b.z))))), float(0)).mul(soft);
  /** The light of the beam, also spilling around at night. */
  const beamOn = (soft: number): N => beamLight(soft).mul(night.mul(1.8).add(1)).add(beam.reduce((sum: N, b: N) => sum.add(b.w.div(length(positionWorld.xz.sub(b.xy)).div(b.z).pow(2).mul(0.55).add(1))), float(0)).mul(night).mul(0.35));
  /** Four smooth noises for one read. `level(0)`: also usable at the corners of a model. */
  const tex4 = (p: N): N => {
    const f = fract(p);
    return texture(base.uNoise.value, floor(p).add(f.mul(f).mul(float(3).sub(f.mul(2)))).add(0.5).div(NOISE_SIZE)).level(0);
  };
  /** Shade of the clouds that drift. A toy is small: worked out at its corners; `wide` things need it at each pixel. */
  const cloudShade = (wide: boolean): N => {
    const n = tex4(positionWorld.xz.mul(0.045).add(time.mul(vec2(0.035, 0.02)))).x.mul(0.7).add(tex4(positionWorld.xz.mul(0.12).add(time.mul(vec2(0.05, 0.03)))).y.mul(0.3));
    const shade = smoothstep(0.46, 0.72, n);
    return float(1).sub(cloud.mul(float(1).sub(night.mul(0.7))).mul(wide ? shade : varying(shade)));
  };

  const trash: { dispose(): void }[] = [];
  const updates: ((dt: number) => void)[] = [];
  /** What gets thinner on a slow device. */
  const lighter: ((thin: boolean) => void)[] = [];
  let thin = false;
  const pmrem = new THREE.PMREMGenerator(renderer);

  /**
   * Light that comes from the whole sky (the soft boxes and the gradient of `environment`), for paint without shine:
   * three.js gives it to such materials in WebGL only. Worked out once for "up" and "down".
   */
  const [skyUp, skyDown] = [
    uniform(new THREE.Color(world.sky[0]).lerp(new THREE.Color('#ffffff'), 0.25).multiplyScalar(0.75).add(new THREE.Color('#fff6e4').multiplyScalar(SKY_BOXES))),
    uniform(new THREE.Color(world.ground[0]).multiplyScalar(0.75)),
  ] as N[];
  const skyLight = (n: N): N => mix(skyDown, skyUp, n.y.mul(0.5).add(0.5)).mul(float(1).sub(night.mul(0.45))).mul(0.24);

  /** Paint without shine. (With WebGPU, three.js multiplies it by the reflections of the scene: too dark, and useless.) */
  const matte = (p: object): any => {
    const m: any = new THREE.MeshLambertNodeMaterial(p);
    m.setupEnvironment = () => null;
    return m;
  };

  const toy: Look['toy'] = (o = {}) => {
    const p: any = { vertexColors: true, ...o.extra };
    const m: any = o.varnish
      ? new THREE.MeshPhysicalNodeMaterial({ ...p, roughness: o.roughness ?? 0.35, metalness: o.metalness ?? 0, clearcoat: 1, clearcoatRoughness: 0.12 })
      : o.plain
        ? matte(p)
        : new THREE.MeshStandardNodeMaterial({ ...p, roughness: o.roughness ?? 0.48, metalness: o.metalness ?? 0 });
    const wide = Boolean(o.ground || o.grain);
    const paint = o.ground ? paintGround(o.ground) : null;
    if (paint) {
      m.colorNode = paint.color;
      m.normalNode = normalize(transformNormalToView(vec3(paint.slope.x.mul(-0.8), 1, paint.slope.y.mul(-0.8))));
    }
    // Multiplied by the colours of the corners afterwards.
    if (o.grain) m.colorNode = vec3(tex4(positionWorld.xz.mul(0.45)).x.mul(0.13).add(tex4(positionWorld.xz.mul(2.3)).y.mul(0.09)).add(0.88));
    if (o.wind) {
      const s = sin(time.mul(2.1).add(positionLocal.x.mul(0.35)).add(positionLocal.z.mul(0.22)));
      m.positionNode = positionLocal.add(vec3(s.mul(0.13).add(0.1), 0, s.mul(0.05)).mul(positionGeometry.y));
    }
    let lit: N = o.still ? output.rgb : output.rgb.mul(cloudShade(wide));
    if (o.plain) lit = lit.add(diffuseColor.rgb.mul(skyLight(normalWorld)));
    if (o.dim) lit = lit.mul(mix(vec3(1), vec3(0.42, 0.46, 0.66), night));
    let shine: N = vec3(0);
    if (paint) {
      lit = lit.add(paint.glow);
      shine = paint.glow.mul(0.6);
    }
    if (o.lit) {
      const w: N = attribute('aLit', 'float');
      const warm = mix(diffuseColor.rgb, vec3(1, 0.8, 0.4), 0.55);
      lit = mix(lit, warm.mul(1.7), w.mul(night).mul(0.92));
      shine = warm.mul(w).mul(night);
    }
    if (!wide) lit = lit.add(mix(mix(rim, vec3(0.75, 0.42, 0.18), gold.mul(0.8)), vec3(0.2, 0.32, 0.72), night).mul(pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 2.6)).mul(diffuseColor.rgb.add(0.35)));
    if (!o.still) lit = lit.add(diffuseColor.rgb.mul(beamColor).mul(beamOn(0.42)));
    m.outputNode = vec4(lit, output.a);
    m.mrtNode = mrt({ emissive: vec4(shine, 1) });
    return m;
  };

  /** The ground of `ground.ts`, in the shading language of WebGPU: same picture as `glslGround`. */
  const paintGround = (g: GroundPaint): { color: N; slope: N; glow: N } => {
    const [base0, pale, dark, way, wayEdge, second] = g.colors.map((c) => uniform(c)) as N[];
    const p: N = positionWorld.xz;
    const px = length(fwidth(p));
    const near = float(1).sub(smoothstep(0.03, 0.13, px));
    const [A, B, C, D] = [tex4(p.mul(0.06)), tex4(p.mul(0.23).add(11)), tex4(p.mul(0.9).add(37)), tex4(p.mul(3.6).add(91))];
    const m = texture(g.map, p.add(C.xy.sub(0.5).mul(1.5)).add(D.xy.sub(0.5).mul(0.4)).div(MAP_SIZE).add(0.5));
    let slope: N = vec2(m.b, m.a).sub(0.5).mul(2);
    let glow: N = vec3(0);
    let c: N = mix(base0, pale, smoothstep(0.36, 0.66, A.x.mul(0.6).add(B.x.mul(0.4))).mul(0.85));
    c = mix(c, dark, smoothstep(0.5, 0.78, B.y.mul(0.6).add(C.z.mul(0.4))).mul(0.6));
    c = c.mul(D.z.sub(0.5).mul(near).mul(0.14).add(1));
    /** One random byte group per cell. */
    const cell = (id: N): N => texture(base.uNoise.value, id.add(0.5).div(NOISE_SIZE)).level(0);
    if (g.world === 'jardin') {
      const s = tex4(vec2(p.x.mul(7).add(B.x.mul(7)), p.y.mul(2.3))).x;
      c = mix(mix(c, pale.mul(1.06), smoothstep(0.6, 0.82, s).mul(0.4).mul(near)), dark, smoothstep(0.36, 0.18, s).mul(0.3).mul(near));
    }
    if (g.world === 'ville') {
      const size = vec2(2.8, 1.8);
      const row = floor(p.y.div(1.8));
      const t = vec2(p.x.div(2.8).add(mod(row, 2).mul(0.5)), p.y.div(1.8));
      const q = fract(t);
      const e = min(q, float(1).sub(q)).mul(size);
      const tile = float(1).sub(smoothstep(0.1, 0.4, px));
      c = c.mul(mix(1, cell(floor(t)).x.mul(0.12).add(0.94), tile));
      c = mix(c, wayEdge.mul(0.92), float(1).sub(smoothstep(0.035, px.mul(1.2).add(0.045), min(e.x, e.y))).mul(tile).mul(0.75));
    }
    if (g.world === 'plage') {
      const dry = float(1).sub(smoothstep(0.25, 0.5, m.r));
      slope = slope.add(vec2(0.28, 0.96).mul(cos(p.x.mul(1.1).add(p.y.mul(3.8)).add(A.y.mul(16)).add(B.z.mul(6)))).mul(0.2).mul(dry).mul(near));
    }
    if (g.world === 'neige') slope = slope.add(B.xy.sub(0.5).mul(0.45)).add(C.zw.sub(0.5).mul(0.35));
    const w2 = fwidth(m.g).add(0.004);
    const in2 = smoothstep(float(0.5).sub(w2), float(0.5).add(w2), m.g);
    if (g.world === 'ville') {
      c = mix(c, wayEdge.mul(0.95), smoothstep(0.34, 0.42, m.g).mul(float(1).sub(in2)));
      c = mix(c, second.mul(C.x.mul(0.3).add(D.x.mul(0.1)).add(0.86)), in2);
    } else c = mix(c, second, g.world === 'espace' ? smoothstep(0.2, 0.8, m.g).mul(0.75) : in2.mul(0.6));
    const w1 = fwidth(m.r).add(0.003);
    const in1 = smoothstep(float(0.5).sub(w1), float(0.5).add(w1), m.r);
    let q: N = mix(way, wayEdge, clamp(float(0.86).sub(m.r).mul(1.9), 0, 1).mul(0.65)).mul(C.w.mul(0.12).add(D.y.mul(0.06)).add(0.93));
    if (g.world === 'jardin') {
      const s = p.mul(1.9);
      const h = cell(floor(s));
      const f = fract(s).sub(0.5).sub(h.xy.sub(0.5).mul(0.5));
      const r = h.w.mul(0.13).add(0.07);
      const on = step(0.62, h.z).mul(near);
      q = mix(q, q.mul(0.78), on.mul(smoothstep(r.mul(1.5), r, length(f.add(0.03)))));
      q = mix(q, mix(vec3(0.93, 0.87, 0.78), vec3(0.76, 0.66, 0.55), h.x).mul(float(0.95).sub(dot(f, vec2(0.7, 0.9)).mul(1.6))), on.mul(smoothstep(r, r.mul(0.82), length(f.mul(vec2(1, 1.2))))));
    }
    if (g.world !== 'plage' && g.world !== 'espace') c = mix(c, dark.mul(0.86), smoothstep(0.24, 0.5, m.r).mul(float(1).sub(in1)).mul(0.6));
    if (g.world === 'plage') c = mix(c, q, smoothstep(0.3, 0.62, m.r));
    else if (g.world !== 'espace') c = mix(c, q, in1);
    if (g.world === 'neige') {
      const s = p.mul(7);
      const h = cell(floor(s));
      const eye = cameraPosition.xz;
      glow = vec3(0.95, 0.97, 1).mul(step(0.9, h.x)).mul(pow(sin(time.mul(1.4).add(h.y.mul(60)).add(dot(eye, vec2(0.9, 1.3)))).mul(0.5).add(0.5), 14)).mul(smoothstep(0.34, 0.08, length(fract(s).sub(0.5).sub(h.zw.sub(0.5).mul(0.3))))).mul(near).mul(0.9);
    }
    if (g.world === 'espace') {
      const v = smoothstep(0.9, 1, float(1).sub(abs(B.z.mul(2).sub(1)))).mul(smoothstep(0.42, 0.62, A.z)).mul(float(1).sub(smoothstep(0.3, 0.5, m.g)));
      glow = mix(way, wayEdge, smoothstep(0.35, 0.65, A.w)).mul(v).mul(sin(time.mul(1.3).add(p.x.mul(0.35)).add(p.y.mul(0.2))).mul(0.25).add(0.6));
      slope = slope.add(C.xy.sub(0.5).mul(0.5));
    }
    return { color: c, slope, glow };
  };

  /**
   * Every thing of the world with one single shader: the matrices of the engine go to the chip in one block, and each
   * mesh only knows where its own begin. (With InstancedMesh, three.js would build a shader per kind and per level.)
   */
  const crowd: Look['crowd'] = (kinds, places, matrices) => {
    const all: any = new THREE.StorageBufferAttribute(matrices, 16);
    const first: N = uniform(0, 'uint').onObjectUpdate(({ object }: { object: THREE.Object3D }) => object.userData.first);
    const own: N = storage(all, 'mat4', places * (LEVELS + 1)).toReadOnly().element(instanceIndex.add(first));
    const place = (m: any) => {
      m.positionNode = own.mul(vec4(positionGeometry, 1)).xyz;
      const [x, y, z] = [0, 1, 2].map((i) => own.element(i).xyz);
      const n = normalGeometry;
      m.normalNode = normalize(varying(transformNormalToView(x.mul(n.x.div(dot(x, x))).add(y.mul(n.y.div(dot(y, y)))).add(z.mul(n.z.div(dot(z, z)))))));
      return m;
    };
    const mat = place(toy({ lit: true, extra: world.id === 'espace' ? { emissive: '#251b45' } : {} }));
    const gold = place(toy({ lit: true, roughness: 0.2, metalness: 0.85, extra: { emissive: '#7a4a00', emissiveIntensity: 0.5 } }));
    const blob = place(new THREE.MeshBasicNodeMaterial({ color: '#1c1440', transparent: true, opacity: 0.1, depthWrite: false }));
    blob.mrtNode = mrt({ emissive: vec4(0, 0, 0, 0.1) });
    const parts: { m: THREE.Mesh<THREE.InstancedBufferGeometry>; count: number; at: number }[] = [];
    const add = (from: THREE.BufferGeometry, material: THREE.Material, at: number, count: number) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(from.index);
      for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a);
      g.instanceCount = 1;
      const m = new THREE.Mesh(g, material);
      m.userData.first = at;
      m.frustumCulled = false;
      parts.push({ m, count, at });
      return m;
    };
    kinds.forEach((k, i) =>
      k.levels.forEach((g, level) => {
        add(g, k.golden ? gold : mat, level * places + k.first, level * kinds.length + i).castShadow = level < LEVELS - 1;
      })
    );
    add(new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2), blob, LEVELS * places, -1).renderOrder = 1;
    return {
      objects: parts.map((p) => p.m),
      update(counts, blobs) {
        all.clearUpdateRanges();
        for (const { m, count, at } of parts) {
          const n = count < 0 ? blobs : counts[count];
          m.geometry.instanceCount = n;
          m.visible = n > 0;
          if (n) all.addUpdateRange(at * 16, n * 16);
        }
        all.needsUpdate = true;
      },
      bind(from) {
        all.array = from;
      },
      dispose() {},
    };
  };

  /** Unlit and see-through: all the lights and effects. */
  const light = (rgb: N, a: N, opts: { /** What the glow sees. */ glow?: N; additive?: boolean; side?: THREE.Side; sprite?: boolean } = {}): any => {
    const m: any = opts.sprite ? new THREE.SpriteNodeMaterial() : new THREE.MeshBasicNodeMaterial();
    // Seen from both sides, but drawn once.
    Object.assign(m, { transparent: true, depthWrite: false, fog: false, side: opts.side ?? THREE.FrontSide, forceSinglePass: true });
    if (opts.additive) m.blending = THREE.AdditiveBlending;
    m.colorNode = rgb;
    m.opacityNode = a;
    m.mrtNode = mrt({ emissive: vec4(opts.glow ?? vec3(0), a) });
    return m;
  };
  /** Size in world units, whatever the scale of the parents. */
  const worldSize = (s: N): N => vec2(s).div(vec2(length(modelWorldMatrix.element(0).xyz), length(modelWorldMatrix.element(1).xyz)));

  /* ───────────── Sky, clouds, water ───────────── */

  const sky: Look['sky'] = () => {
    const space = world.id === 'espace';
    const d: N = normalize(positionLocal);
    let c: N = mix(skyB, skyA, smoothstep(-0.42, 0.3, d.y));
    if (!space) {
      // The sun, lower and wider in the evening, with its rays.
      const sun = normalize(vec3(0.42, 0.1, -0.9));
      const s = max(dot(d, sun), 0);
      const q = d.sub(sun.mul(s));
      const an = atan(q.y, q.x);
      const rays = sin(an.mul(9).add(time.mul(0.12))).mul(sin(an.mul(5).sub(time.mul(0.07)))).mul(0.5).add(0.5);
      c = c.add(mix(vec3(1, 0.86, 0.56), vec3(1, 0.6, 0.28), gold).mul(float(1).sub(night)).mul(pow(s, mix(6, 3, gold)).mul(gold.mul(0.3).add(0.2)).mul(rays.mul(0.6).add(0.6)).add(pow(s, 180).mul(1.6))));
    }
    // The night: a milky way, two layers of stars that twinkle, a big moon.
    const off = dot(d, normalize(vec3(0.5, 0.62, 0.35))).mul(3.2);
    const band = exp(off.mul(off).negate()); // not pow(): undefined below zero in WGSL
    let n: N = band.mul(vec3(0.42, 0.3, 0.75).mul(noise(d.mul(5))).add(vec3(0.1, 0.35, 0.6).mul(noise(d.mul(9).add(4))))).mul(space ? 1.1 : 0.6);
    if (space) n = n.add(vec3(0.55, 0.16, 0.65).mul(noise(d.mul(4)).mul(noise(d.mul(7).add(9)))).mul(0.8));
    for (const [scale, seed] of [[44, 500], [85, 900]]) {
      const g = d.xy.div(abs(d.z).add(0.35)).mul(scale);
      const id = floor(g).add(seed);
      const h = hash(id.x.mul(1013).add(id.y).add(step(0, d.z).mul(77)));
      const at = vec2(hash(id.x.add(id.y.mul(317))), hash(id.y.add(id.x.mul(911)))).sub(0.5).mul(0.5);
      n = n.add(vec3(1.6, 1.5, 1.9).mul(step(0.9, h)).mul(smoothstep(h.mul(0.17), 0, length(fract(g).sub(0.5).sub(at)))).mul(sin(time.mul(2).add(h.mul(90))).mul(0.4).add(0.6)));
    }
    if (world.id === 'neige') {
      const curtain = noise(vec2(d.x.mul(3).add(sin(d.y.mul(5).add(time.mul(0.2)))), time.mul(0.1)));
      n = n.add(mix(vec3(0.1, 1, 0.6), vec3(0.6, 0.3, 1), smoothstep(-0.1, 0.35, d.y)).mul(smoothstep(-0.35, 0.05, d.y)).mul(smoothstep(0.55, 0.1, d.y)).mul(pow(curtain, 2)).mul(0.75));
    }
    const moonAt = normalize(vec3(-0.5, 0.06, -0.86));
    const mo = dot(d, moonAt);
    n = n.add(vec3(0.6, 0.68, 1).mul(pow(max(mo, 0), 40)).mul(0.3));
    c = c.add(n.mul(night));
    c = mix(c, vec3(1.25, 1.2, 1).mul(noise(d.xy.sub(moonAt.xy).mul(34)).mul(0.2).add(0.86)), smoothstep(0.9972, 0.9977, mo).mul(night));
    const m: any = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false });
    m.colorNode = c;
    m.mrtNode = mrt({ emissive: vec4(vec3(1, 0.95, 0.8).mul(smoothstep(0.9972, 0.9977, mo)).mul(night).mul(0.5), 1) });
    // Always all around the camera, at no distance.
    const far = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1));
    m.vertexNode = vec4(far.xy, far.w.mul(0.9999), far.w); // at the very back, whatever the near plane
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 40, 24), m);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    return mesh;
  };

  const clouds: Look['clouds'] = (radius, count, r) => {
    const space = world.id === 'espace';
    const mat = toy({ plain: true, still: true, dim: !space, extra: { color: space ? '#7a55d8' : '#ffffff', emissiveIntensity: 0.32, fog: false } }) as any;
    // They glow with the colour of the sky, whatever the hour.
    mat.emissiveNode = skyB.mul(0.32);
    return placeClouds(cloudGeometry(phone ? 2 : 1), mat, count, radius, r, 2);
  };

  const water: Look['water'] = (ponds, colors, opts) => {
    const foam = opts.foam === false ? 0 : 1;
    const scale = opts.scale ?? 1;
    const edge: N = attribute('aEdge', 'float');
    const p: N = positionWorld.xz.mul(0.55 * scale);
    const w = p.add(vec2(noise(p.mul(0.8).add(time.mul(0.25))), noise(p.mul(0.8).sub(time.mul(0.21)).add(7))).mul(1.8));
    const vein = (q: N, k: number) => pow(float(1).sub(abs(noise(q).sub(0.5)).mul(2)), k);
    const veins = vein(w.mul(1.3).add(time.mul(0.18)), 9).add(vein(w.mul(2.1).sub(time.mul(0.23)).add(20), 10).mul(0.6));
    const deep = colorNode(colors.deep);
    const pale = colorNode(colors.light);
    let c: N = mix(deep, pale, smoothstep(0.35, 1, edge).mul(0.6 * foam).add(noise(p.mul(0.5).add(time.mul(0.06))).mul(0.35))).add(pale.mul(veins).mul(0.5));
    const glint = smoothstep(0.78, 0.9, noise(p.mul(7).add(time.mul(0.7)))).mul(smoothstep(0.55, 0.8, noise(p.mul(3).sub(time.mul(0.4)))));
    c = c.add(glint.mul(1.4));
    // Rings on the water under the saucer.
    for (const b of beam) {
      const d = length(positionWorld.xz.sub(b.xy)).div(b.z);
      c = c.add(pale.mul(sin(d.mul(16).sub(time.mul(9))).mul(0.5).add(0.5).mul(smoothstep(2.2, 0.9, d)).mul(b.w).mul(0.35)));
    }
    if (foam) {
      const shore = float(1).sub(float(1).sub(edge).div(opts.shore ?? 1)).add(sin(time.mul(1.4).add(positionWorld.x.add(positionWorld.z).mul(1.3 * scale))).mul(0.035)).add(noise(positionWorld.xz.mul(1.6 * scale)).mul(0.05));
      c = mix(c, vec3(1), clamp(smoothstep(0.93, 0.97, shore).add(smoothstep(0.03, 0, abs(shore.sub(0.84))).mul(0.45)), 0, 1));
    }
    c = c.add(beamColor.mul(beamLight(0.22)));
    c = c.mul(mix(vec3(1), vec3(1.12, 0.86, 0.74), gold.mul(0.6))).mul(mix(vec3(1), vec3(0.3, 0.4, 0.66), night)).add(glint.mul(night).mul(0.7));
    c = c.add(beamColor.mul(beamOn(0.12)));
    const m: any = new THREE.MeshBasicNodeMaterial({ depthWrite: false });
    m.colorNode = c;
    m.mrtNode = mrt({ emissive: vec4(vec3(glint.mul(0.35)), 1) });
    return new THREE.Mesh(waterGeometry(ponds, opts.y), m);
  };

  /* ───────────── Sparks: physics on the chip ───────────── */

  let spark: ReturnType<Look['sparks']>['emit'] | null = null;
  const sparks: Look['sparks'] = () => {
    const MAX = phone ? 7000 : 16000;
    const pos: N = instancedArray(MAX, 'vec4'); // xyz, age
    const vel: N = instancedArray(MAX, 'vec4'); // xyz, life
    const col: N = instancedArray(MAX, 'vec4'); // rgb, size
    const how: N = instancedArray(MAX, 'vec4'); // kind, gravity, drag, spin
    const dt: N = uniform(0);
    const u = {
      start: uniform(0, 'uint') as N, seed: uniform(0) as N, at: uniform(new THREE.Vector4()) as N, ring: uniform(0) as N,
      move: uniform(new THREE.Vector4()) as N, look: uniform(new THREE.Vector4()) as N, flat: uniform(0) as N,
      colors: Array.from({ length: 5 }, () => uniform(new THREE.Color())) as N[], nColors: uniform(1) as N, total: uniform(1) as N,
    };
    const born = Fn(() => {
      const i: N = u.start.add(instanceIndex).mod(uint(MAX));
      const r = (k: number): N => hash(float(instanceIndex).mul(7.13).add(u.seed).add(k * 131.7));
      const a = select(u.ring.greaterThan(0), float(instanceIndex).div(u.total), r(1)).mul(6.28318);
      const el = select(u.flat.greaterThan(0.5), float(0.08), r(2).mul(1.5).sub(0.35));
      const s = u.move.x.mul(r(3).mul(0.6).add(0.55));
      const dir = vec3(cos(a), 0, sin(a));
      pos.element(i).assign(vec4(u.at.xyz.add(dir.mul(u.ring)), r(4).mul(-0.05)));
      vel.element(i).assign(vec4(dir.mul(cos(el)).mul(s).add(vec3(0, sin(el).mul(s).add(u.move.y.mul(r(5).mul(0.6).add(0.6))), 0)), u.look.x.mul(r(6).mul(0.5).add(0.7))));
      const k = floor(r(7).mul(u.nColors));
      let c: N = u.colors[0];
      for (let q = 1; q < 5; q++) c = mix(c, u.colors[q], step(q - 0.5, k));
      col.element(i).assign(vec4(c, u.look.y.mul(r(8).mul(0.7).add(0.6))));
      how.element(i).assign(vec4(u.look.z, u.move.z, select(u.look.z.greaterThan(1.5), float(2.6), float(1.1)), r(9).mul(6).sub(3)));
    })().compute(512);
    const live = Fn(() => {
      const p: N = pos.element(instanceIndex);
      const v: N = vel.element(instanceIndex);
      If(p.w.lessThan(v.w), () => {
        const h: N = how.element(instanceIndex);
        const size: N = col.element(instanceIndex).w;
        p.w.addAssign(dt);
        // A light, whirling air, gravity, and a floor that bounces.
        const swirl = vec3(noise(p.zy.mul(0.4).div(size.add(0.3)).add(time)).sub(0.5), noise(p.xz.mul(0.4).div(size.add(0.3)).sub(time)).sub(0.5), noise(p.xy.mul(0.4).div(size.add(0.3)).add(time.mul(0.8))).sub(0.5));
        const nv = v.xyz.add(swirl.mul(length(v.xyz)).mul(dt).mul(3.2)).mul(exp(h.z.negate().mul(dt))).toVar();
        nv.y.subAssign(h.y.mul(dt));
        const np = p.xyz.add(nv.mul(dt)).toVar();
        const low = size.mul(0.35);
        If(np.y.lessThan(low), () => {
          np.y.assign(low);
          nv.y.assign(abs(nv.y).mul(0.5));
          nv.x.mulAssign(0.8);
          nv.z.mulAssign(0.8);
        });
        p.xyz.assign(np);
        v.xyz.assign(nv);
      });
    })().compute(MAX);

    const P: N = pos.toAttribute();
    const V: N = vel.toAttribute();
    const C: N = col.toAttribute();
    const H: N = how.toAttribute();
    const l: N = clamp(P.w.div(max(V.w, 0.001)), 0, 1).toVarying();
    const alive: N = step(0.0001, V.w).mul(step(P.w, V.w));
    const puff = step(1.5, H.x);
    const grow = mix(float(1).sub(l.mul(l)).mul(min(1, l.mul(12).add(0.25))), l.mul(0.9).add(0.45), puff);
    const q0: N = uv().mul(2).sub(1);
    const spin = H.w.toVarying().mul(P.w.toVarying());
    const q: N = vec2(q0.x.mul(cos(spin)).sub(q0.y.mul(sin(spin))), q0.x.mul(sin(spin)).add(q0.y.mul(cos(spin))));
    const r: N = length(q0);
    const kind: N = H.x.toVarying();
    const is = (k: number): N => step(k - 0.5, kind).mul(step(kind, k + 0.5));
    const rgb: N = C.rgb.toVarying();
    // Soft light, star, puff of dust, soap bubble.
    const soft = pow(max(0, float(1).sub(r)), 2);
    const e = float(0.44).div(float(1).sub(abs(fract(atan(q.y, q.x).mul(0.79577)).sub(0.5)).mul(2).mul(0.53)));
    const star = smoothstep(e, e.sub(0.12), r);
    const dust = smoothstep(1, 0.35, r).mul(float(1).sub(l)).mul(0.4);
    const soap = smoothstep(1, 0.94, r).mul(smoothstep(0.66, 0.95, r).mul(0.8).add(0.16)).add(smoothstep(0.24, 0.12, length(q0.sub(vec2(-0.35, 0.38)))).mul(0.8)).mul(float(1).sub(l.mul(l)));
    const a: N = clamp(soft.mul(is(0)).add(star.mul(is(1))).add(dust.mul(is(2))).add(soap.mul(is(3))), 0, 1);
    const solid = is(0).mul(0.35).add(is(1)).add(is(2)).add(is(3).mul(0.4));
    const c = mix(rgb, vec3(1), soft.mul(soft).mul(0.55).mul(is(0)).add(is(1).mul(0.4).mul(pow(max(0, float(1).sub(r)), 2)))).mul(mix(1.2, 1, puff.toVarying()));
    const m: any = new THREE.SpriteNodeMaterial();
    Object.assign(m, { transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    m.positionNode = P.xyz;
    m.scaleNode = C.w.mul(grow).mul(alive);
    m.outputNode = vec4(c.mul(a), a.mul(solid));
    m.mrtNode = mrt({ emissive: vec4(rgb.mul(a).mul(is(0).mul(0.8).add(is(1).mul(0.3))).mul(night.mul(0.8).add(0.6)), a.mul(solid)) });
    const sprite = new THREE.Sprite(m);
    sprite.count = MAX;
    sprite.frustumCulled = false;
    sprite.renderOrder = 7;

    const queue: { x: number; y: number; z: number; o: SparkOptions }[] = [];
    let next = 0;
    updates.push((d) => {
      for (const { x, y, z, o } of queue.splice(0, 24)) {
        // WebGPU can afford a crowd: six times more sparks than asked, a bit smaller.
        const n = Math.min(512, Math.round(o.n * (o.kind === 2 || o.kind === 3 ? 1.6 : phone || thin ? 3 : 6)));
        const many = n > o.n * 2;
        u.start.value = next;
        next = (next + n) % MAX;
        u.seed.value = Math.random() * 1000;
        u.at.value.set(x, y, z, 0);
        u.ring.value = o.ring ?? 0;
        u.flat.value = o.flat ? 1 : 0;
        u.total.value = n;
        u.move.value.set(o.speed * (many ? 1.25 : 1), o.up ?? 0, o.gravity ?? 0, 0);
        u.look.value.set((o.life ?? 0.9) * (many ? 1.3 : 1), o.size * (many ? 0.62 : 1), o.kind ?? 0, 0);
        const cs = Array.isArray(o.color) ? o.color : [o.color];
        u.nColors.value = Math.min(5, cs.length);
        cs.slice(0, 5).forEach((v, i) => u.colors[i].value.set(v));
        renderer.compute(born, n);
      }
      dt.value = Math.min(d, 0.05);
      renderer.compute(live);
    });
    spark = (x, y, z, _now, o) => {
      queue.push({ x, y, z, o });
    };
    return { object: sprite, emit: spark };
  };

  /* ───────────── Waves, beam, ribbon, halos, flakes ───────────── */

  const waves: Look['waves'] = () => {
    const group = new THREE.Group();
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const items = Array.from({ length: 7 }, () => {
      const t: N = uniform(1);
      const c: N = uniform(new THREE.Color());
      const r: N = length(uv().mul(2).sub(1));
      const w = mix(0.3, 0.06, t);
      const a = smoothstep(1, 0.97, r).mul(smoothstep(float(1).sub(w.mul(2.2)), float(1).sub(w.mul(0.3)), r)).mul(pow(float(1).sub(t), 1.4));
      const m = new THREE.Mesh(geo, light(c, a, { additive: true, glow: c.mul(0.5) }));
      m.visible = false;
      m.renderOrder = 6;
      group.add(m);
      return { m, u: t, c, t: 1, dur: 1, r: 1 };
    });
    return {
      group,
      open(x, y, z, radius, color, dur = 0.7, power = 1.6) {
        const it = items.find((i) => i.t >= 1) ?? items[0];
        Object.assign(it, { t: 0, dur, r: radius });
        it.m.position.set(x, y, z);
        it.c.value.set(color).multiplyScalar(power);
        it.m.visible = true;
      },
      update(dt) {
        for (const i of items) {
          if (i.t >= 1) continue;
          i.t = Math.min(1, i.t + dt / i.dur);
          i.m.scale.setScalar(Math.max(0.01, i.r * (1 - (1 - i.t) ** 3)));
          i.u.value = i.t;
          i.m.visible = i.t < 1;
        }
      },
    };
  };

  const beamFx: Look['beam'] = (color) => {
    const power: N = uniform(0);
    const mega: N = uniform(0);
    const size: N = uniform(1);
    const tint = colorNode(new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35));
    const v: N = uv();
    const spiral = smoothstep(0.6, 1, sin(v.x.mul(3).add(v.y.mul(2.6)).sub(time.mul(1.5)).mul(6.2831)).mul(0.5).add(0.5));
    const rings = smoothstep(0.75, 1, sin(v.y.mul(4).sub(time.mul(2)).mul(6.2831)).mul(0.5).add(0.5));
    const mist = noise(vec2(v.x.mul(9), v.y.mul(3).sub(time.mul(1.4))));
    const edge = pow(float(1).sub(abs(dot(normalView, positionViewDirection))), 3);
    // The light is behind what flies up, hardly in front: the animals must be seen.
    const side = faceDirection.mul(-0.41).add(0.59);
    const a = float(0.08).add(spiral.mul(0.2)).add(rings.mul(0.16)).add(edge.mul(0.34)).add(mist.mul(0.1)).mul(mix(1, 0.85, v.y)).mul(smoothstep(0, 0.05, v.y)).mul(side).mul(power);
    const c = mix(tint, hue(v.y.mul(1.2).sub(time.mul(0.7))).mul(1.25).add(0.25), mega.mul(0.8)).mul(spiral.mul(0.5).add(1.05));
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 1, 1, 64, 1, true).translate(0, 0.5, 0), light(c, clamp(a, 0, 0.85), { side: THREE.DoubleSide, glow: c.mul(spiral.mul(0.28).add(night.mul(0.5))) }));
    cone.renderOrder = 4;

    const p: N = uv().mul(2).sub(1).mul(1.15);
    const r: N = length(p);
    const an = atan(p.y, p.x).div(6.2831);
    const line = smoothstep(0.045, 0.02, abs(r.sub(0.97)));
    const dash = smoothstep(0.02, 0, abs(r.sub(0.86))).mul(smoothstep(0.35, 0.42, abs(fract(an.mul(14).sub(time.mul(0.6))).sub(0.5)).add(0.2)));
    const arms = smoothstep(0.62, 1, sin(an.mul(4).add(r.mul(1.6)).add(time.mul(0.9)).mul(6.2831)).mul(0.5).add(0.5)).mul(smoothstep(0.95, 0.1, r));
    const sc = mix(tint, hue(an.add(time.mul(0.5))).add(0.2), mega.mul(0.8));
    const spot = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2),
      light(mix(sc, vec3(1), line.mul(0.6)).mul(line.mul(0.7).add(1)), clamp(line.add(dash.mul(0.8)).add(arms.mul(0.22)).add(smoothstep(1.14, 0.95, r).mul(0.12)), 0, 1).mul(min(1, power)), {})
    );
    spot.renderOrder = 2;

    // Motes of light in a whirl, up to the hatch.
    const count = phone ? 160 : 420;
    const i: N = float(instanceIndex);
    const h1 = hash(i);
    const h2 = hash(i.add(911));
    const h3 = hash(i.add(3571));
    const h: N = fract(h3.add(time.mul(h2.mul(0.35).add(0.3)).mul(mega.add(1))));
    const rad = mix(0.96, 0.18, pow(h, 0.8)).mul(h2.mul(0.45).add(0.55));
    const ang = h1.mul(6.2831).add(h.mul(9)).add(time.mul(0.6));
    const mote = light(tint.mul(1.5).add(0.4), pow(max(0, float(1).sub(length(uv().mul(2).sub(1)))), 2).mul(sin(h.mul(3.1416)).toVarying()).mul(min(1, power)).mul(0.5), { sprite: true, additive: true, glow: tint.mul(0.8) });
    mote.positionNode = vec3(cos(ang).mul(rad), h, sin(ang).mul(rad));
    mote.scaleNode = worldSize(size.mul(h1.mul(0.8).add(0.3)));
    const dust = new THREE.Sprite(mote);
    dust.count = count;
    dust.frustumCulled = false;
    dust.renderOrder = 5;
    cone.add(dust);
    return { cone, spot, uniforms: { uPower: power, uMega: mega, uSize: size } };
  };

  const ribbon: Look['ribbon'] = (color) => {
    const n = 40;
    const pts = Array.from({ length: n }, () => new THREE.Vector3());
    const g = new THREE.BufferGeometry();
    const at = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      uvs.push(0, i / (n - 1), 1, i / (n - 1));
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute('position', at);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    const mega: N = uniform(0);
    const alpha: N = uniform(0);
    const v: N = uv();
    const x = abs(v.x.mul(2).sub(1));
    const lines = max(smoothstep(0.16, 0, abs(x.sub(0.82))), smoothstep(1, 0, x).mul(0.35));
    const c = mix(mix(colorNode(color), vec3(1), 0.4), hue(v.x.mul(0.83)).mul(1.2).add(0.12), mega).mul(1.2);
    const mesh = new THREE.Mesh(g, light(c, mix(lines.mul(0.6), smoothstep(1, 0.92, x).mul(0.8), mega).mul(pow(float(1).sub(v.y), 1.5)).mul(alpha), { side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    const side = new THREE.Vector3();
    return {
      mesh,
      update(head, width, power, m, dt) {
        if (pts[0].lengthSq() === 0) pts.forEach((q) => q.copy(head));
        pts[0].copy(head);
        const k = 1 - Math.exp(-dt * 46);
        for (let i = 1; i < n; i++) pts[i].lerp(pts[i - 1], k);
        alpha.value = power;
        mega.value = m;
        mesh.visible = power > 0.02;
        if (!mesh.visible) return;
        for (let i = 0; i < n; i++) {
          const a = pts[Math.max(0, i - 1)];
          const b = pts[Math.min(n - 1, i + 1)];
          side.set(b.z - a.z, 0, a.x - b.x);
          const l = side.length();
          const w = l > 1e-4 ? (width * (1 - (i / n) * 0.45)) / l : 0;
          at.setXYZ(i * 2, pts[i].x - side.x * w, pts[i].y, pts[i].z - side.z * w);
          at.setXYZ(i * 2 + 1, pts[i].x + side.x * w, pts[i].y, pts[i].z + side.z * w);
        }
        at.needsUpdate = true;
      },
    };
  };

  const halo: Look['halo'] = (at, colors) => {
    const size: N = uniform(1);
    const P: N = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(at), 3));
    const C: N = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(colors), 3)).toVarying();
    const m = light(C, pow(max(0, float(1).sub(length(uv().mul(2).sub(1)))), 2.2).mul(0.6), { sprite: true, additive: true });
    m.positionNode = P;
    m.scaleNode = worldSize(size);
    const s = new THREE.Sprite(m);
    s.count = at.length / 3;
    s.frustumCulled = false;
    s.renderOrder = 6;
    return { object: s, size: (v) => void (size.value = v) };
  };

  const falls: Look['falls'] = (list, radius) => {
    const u: N = uv();
    const v = float(1).sub(u.y);
    const n = noise(vec2(u.x.mul(9), v.mul(5).sub(time.mul(2.6)))).mul(0.6).add(noise(vec2(u.x.mul(24), v.mul(12).sub(time.mul(4.2)))).mul(0.4));
    const c = mix(vec3(0.25, 0.72, 0.95), vec3(1), smoothstep(0.42, 0.7, n.add(v.mul(0.25)))).mul(mix(1, 0.55, night));
    const a = smoothstep(0, 0.12, u.x).mul(smoothstep(1, 0.88, u.x)).mul(smoothstep(1, 0.55, v)).mul(n.mul(0.25).add(0.75));
    const m = new THREE.Mesh(fallGeometry(list, radius, 46), light(c, a, { side: THREE.DoubleSide }));
    m.renderOrder = 1;
    return m;
  };

  const flakes: Look['flakes'] = (color, fall, size = 1) => {
    const power: N = uniform(1);
    const drift: N = uniform(0);
    const i: N = float(instanceIndex);
    const h1 = hash(i);
    const h2 = hash(i.add(433));
    const h3 = hash(i.add(8191));
    const y = fract(h2.sub(drift.mul(h3.mul(0.6).add(0.7))));
    const m = light(colorNode(color), pow(max(0, float(1).sub(length(uv().mul(2).sub(1)))), 1.4).mul(0.9).mul(power).mul(fall < 0 ? sin(time.mul(1.5).add(h2.mul(60))).mul(0.4).add(0.6).toVarying() : 1), { sprite: true, glow: fall < 0 ? colorNode(color).mul(1.7) : vec3(0) });
    m.positionNode = vec3(h1.sub(0.5).mul(2).add(sin(drift.mul(5).add(h2.mul(40))).mul(0.02)), y, h3.sub(0.5).mul(2));
    m.scaleNode = h2.mul(0.012).add(0.006).mul(size);
    const s = new THREE.Sprite(m);
    s.count = phone ? 900 : 2600;
    s.frustumCulled = false;
    s.renderOrder = 5;
    return {
      object: s,
      update(center, span, dt, motion, strength = 1) {
        power.value = strength;
        s.visible = strength > 0.02;
        s.scale.setScalar(span);
        s.position.set(center.x, 0, center.z);
        drift.value += fall * dt * motion;
      },
    };
  };

  /* ───────────── The meadow ───────────── */

  /** Where grass grows, painted once: white = grass. */
  const grassMask = (bare: BareSpot[], lawns: BareSpot[] | null) => {
    const R = 86;
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    const k = 512 / (2 * R);
    g.fillStyle = '#000';
    g.fillRect(0, 0, 512, 512);
    g.translate(256, 256);
    g.scale(k, k);
    const blob = (s: BareSpot) => {
      g.save();
      g.translate(s.x, s.z);
      g.rotate(-(s.rot ?? 0));
      g.beginPath();
      if (s.square) g.rect(-s.rx, -s.rz, s.rx * 2, s.rz * 2);
      else g.ellipse(0, 0, s.rx, s.rz, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    g.fillStyle = '#fff';
    if (lawns) lawns.forEach(blob);
    else {
      g.beginPath();
      g.arc(0, 0, 82, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#000';
    bare.forEach(blob);
    const t = new THREE.CanvasTexture(c);
    t.flipY = false;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    return { t, R };
  };

  const meadow: Look['meadow'] = (bare, lawns) => {
    const { t: mask, R } = grassMask(bare, lawns);
    trash.push(mask);
    // A blade: five triangles that narrow to a point.
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.42, 0.35, 0, 0.42, 0.35, 0, -0.28, 0.7, 0, 0.28, 0.7, 0, 0, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 7 }, () => [0, 1, 0]).flat(), 3));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    const count = phone ? 16000 : 46000;
    const mid: N = uniform(new THREE.Vector2());
    const tile: N = uniform(20);
    const tall: N = uniform(0.4);
    const i: N = float(instanceIndex);
    const rnd = (k: number): N => hash(i.add(k * 1373));
    // The same blades around the camera wherever it goes: an endless meadow.
    const at: N = mid.add(fract(vec2(rnd(1), rnd(2)).sub(mid.div(tile)).add(0.5)).sub(0.5).mul(tile));
    const rim2 = smoothstep(0.5, 0.36, length(at.sub(mid)).div(tile));
    const grow = texture(mask, at.div(2 * R).add(0.5)).level(0).r.mul(rim2);
    const y: N = positionGeometry.y;
    const turn = rnd(3).mul(6.2831);
    const high = tall.mul(rnd(4).mul(0.75).add(0.55)).mul(grow);
    const gust = noise(at.mul(0.1).add(time.mul(vec2(0.55, 0.3))));
    let bend: N = vec2(gust.sub(0.35).mul(0.9), gust.sub(0.5).mul(0.5)).add(vec2(cos(turn), sin(turn)).mul(0.22)).add(vec2(sin(time.mul(3).add(rnd(5).mul(40))).mul(0.06), 0));
    let flat: N = float(0);
    for (const b of beam) {
      // The breath of the saucer: blades lie down outwards, in waves.
      const away = at.sub(b.xy);
      const d = length(away).div(b.z);
      const push = smoothstep(2.3, 0.5, d).mul(b.w);
      bend = bend.add(away.div(max(length(away), 0.01)).mul(push).mul(sin(d.mul(9).sub(time.mul(13))).mul(0.35).add(1.15)));
      flat = flat.add(push);
    }
    const over = clamp(length(bend), 0, 1.5);
    const h2 = y.mul(y);
    const local = vec3(
      at.x.add(cos(turn).mul(positionGeometry.x).mul(tall).mul(0.16)).add(bend.x.mul(h2).mul(high)),
      // Where nothing grows, blades wait under the ground.
      y.mul(high).mul(float(1).sub(over.mul(over).mul(0.32).mul(y))).sub(step(grow, 0.03).mul(6)),
      at.y.add(sin(turn).mul(positionGeometry.x).mul(tall).mul(0.16)).add(bend.y.mul(h2).mul(high))
    );
    const m = matte({ side: THREE.DoubleSide });
    m.positionNode = local;
    m.normalNode = transformNormalToView(vec3(0, 1, 0));
    const lawn = colorNode(lawns ? '#8edb74' : world.ground[0]);
    const tip = mix(lawn, colorNode('#d6f78a'), rnd(6).mul(0.55).add(gust.mul(0.35)));
    m.colorNode = mix(lawn.mul(0.62), tip, y.mul(0.9).add(0.12)).mul(rnd(7).mul(0.22).add(0.9)).toVarying();
    m.outputNode = vec4(output.rgb.add(diffuseColor.rgb.mul(skyLight(vec3(0, 1, 0)))).mul(cloudShade(false)).add(diffuseColor.rgb.mul(beamColor).mul(beamOn(0.5))).add(diffuseColor.rgb.mul(clamp(flat, 0, 1)).mul(0.12)), output.a);
    const mesh: any = new THREE.Mesh(g, m);
    mesh.count = count;
    lighter.push((few) => (mesh.count = few ? Math.floor(count / 2) : count));
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    // Flowers among the blades, in patches of colour.
    const petals: number[] = [];
    const heart: number[] = [];
    const tri = (a: number[], b: number[], c: number[], h: number) => {
      petals.push(...a, ...b, ...c);
      heart.push(h, h, h);
    };
    for (let k = 0; k < 5; k++) {
      const [a0, a1, a2] = [k, k + 0.5, k + 1].map((v) => (v / 5) * Math.PI * 2);
      const [q0, q1, q2] = [a0 + 0.1, a1, a2 - 0.1];
      tri([0, 0, 0], [Math.cos(q0) * 0.42, 0.06, Math.sin(q0) * 0.42], [Math.cos(q1) * 0.62, 0.13, Math.sin(q1) * 0.62], 0);
      tri([0, 0, 0], [Math.cos(q1) * 0.62, 0.13, Math.sin(q1) * 0.62], [Math.cos(q2) * 0.42, 0.06, Math.sin(q2) * 0.42], 0);
      tri([0, 0.09, 0], [Math.cos(a0) * 0.2, 0.05, Math.sin(a0) * 0.2], [Math.cos(a2) * 0.2, 0.05, Math.sin(a2) * 0.2], 1);
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(petals, 3));
    fg.setAttribute('normal', new THREE.Float32BufferAttribute(petals.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    fg.setAttribute('aHeart', new THREE.Float32BufferAttribute(heart, 1));
    const fm = matte({ side: THREE.DoubleSide });
    const patch = noise(at.mul(0.09).add(31));
    const here = smoothstep(0.5, 0.62, patch).mul(step(0.35, grow));
    const fs = tall.mul(0.3).mul(rnd(8).mul(0.7).add(0.6)).mul(here);
    const fp = positionGeometry.mul(fs);
    fm.positionNode = vec3(at.x.add(fp.x).add(bend.x.mul(high).mul(0.8)), fp.y.add(high.mul(float(1).sub(over.mul(0.28)))).sub(step(here, 0.05).mul(6)), at.y.add(fp.z).add(bend.y.mul(high).mul(0.8)));
    fm.normalNode = transformNormalToView(vec3(0, 1, 0));
    const pick = fract(noise(at.mul(0.05).add(77)).mul(7));
    const tone = mix(mix(colorNode('#ffffff'), colorNode('#ff7ab8'), step(0.3, pick)), mix(colorNode('#ffe066'), colorNode('#b197fc'), step(0.8, pick)), step(0.55, pick));
    fm.colorNode = mix(tone, colorNode('#ffc414'), attribute('aHeart', 'float')).toVarying();
    fm.outputNode = vec4(output.rgb.add(diffuseColor.rgb.mul(skyLight(vec3(0, 1, 0)))).mul(cloudShade(false)).add(diffuseColor.rgb.mul(beamColor).mul(beamOn(0.4))), output.a);
    fm.mrtNode = mrt({ emissive: vec4(0, 0, 0, 1) });
    const flowers: any = new THREE.Mesh(fg, fm);
    const many = phone ? 2600 : 7000;
    flowers.count = many;
    flowers.frustumCulled = false;
    lighter.push((few) => (flowers.count = few ? 1500 : many));
    mesh.add(flowers);
    m.mrtNode = mrt({ emissive: vec4(0, 0, 0, 1) });
    return {
      object: mesh,
      update(center, span) {
        mid.value.set(center.x, center.z);
        tile.value = Math.min(190, span * 2.1);
        tall.value = 0.42 * (span / 14) ** 0.55;
      },
    };
  };

  /* ───────────── Light and picture ───────────── */

  const environment: Look['environment'] = (scene, ziggy) => {
    const s = new THREE.Scene();
    const y: N = normalize(positionLocal).y;
    const c = (v: string, k = 1) => new THREE.Color(v).multiplyScalar(k);
    const back: any = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    back.colorNode = mix(mix(colorNode(c(world.sky[1], 1.2)), colorNode(c(world.ground[0], 0.75)), clamp(y.mul(-5), 0, 1)), colorNode(c(world.sky[0], 1.1).lerp(c('#ffffff'), 0.25)), pow(max(y, 0), 0.5));
    s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), back));
    for (const [x, h, z, w, k] of [[4, 7, 4, 3.2, 9], [-6, 5, 2, 2.2, 5], [0, 4, -7, 4, 3]] as const) {
      const q = new THREE.Mesh(new THREE.CircleGeometry(w, 24), new THREE.MeshBasicNodeMaterial({ color: c('#fff6e4', k), side: THREE.DoubleSide }));
      q.position.set(x, h, z);
      q.lookAt(0, 0, 0);
      s.add(q);
    }
    const env = pmrem.fromScene(s, 0.02);
    const room = new RoomEnvironment();
    const studio = pmrem.fromScene(room, 0.04);
    room.dispose();
    trash.push(env, studio, base.uNoise.value);
    scene.environment = env.texture;
    scene.environmentIntensity = 0.24;
    ziggy.traverse((o) => {
      const mats = (o as THREE.Mesh).material;
      for (const m of Array.isArray(mats) ? mats : mats ? [mats] : [])
        if (m instanceof THREE.MeshStandardMaterial) {
          m.envMap = studio.texture;
          m.envMapIntensity = 0.85;
        }
    });
  };

  /* Two pictures at once: the scene, and only what shines. The glow is made from the second one: the colours of the
     scene stay pure, no white veil. */
  let pipeline: THREE.RenderPipeline | null = null;
  let scenePass: N = null;
  const compose = (glow: boolean) => {
    const picture = scenePass.getTextureNode('output');
    const p: N = uv().sub(0.5);
    const edge = float(1).sub(smoothstep(0.18, 0.8, dot(p, p).mul(1.5)).mul(0.24));
    const rgb = glow ? picture.rgb.add(bloom(scenePass.getTextureNode('emissive'), 0.6, 0.5, 0).rgb) : picture.rgb;
    return vec4(rgb.mul(edge), 1);
  };
  let glowing = true;

  /** A browser can accept everything and still show nothing. The middle of one image is read back: it cannot be all the same colour. */
  const drawn = async (): Promise<boolean> => {
    const { x: w, y: h } = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.RenderTarget(w, h);
    try {
      renderer.setOutputRenderTarget(target);
      pipeline?.render();
      renderer.setOutputRenderTarget(null);
      const px = (await renderer.readRenderTargetPixelsAsync(target, Math.max(0, (w - 64) >> 1), Math.max(0, (h - 64) >> 1), 64, 64)) as unknown as Uint8Array;
      let [low, high] = [255, 0];
      for (let k = 0; k < px.length; k++) {
        if (k % 4 === 3) continue;
        low = Math.min(low, px[k]);
        high = Math.max(high, px[k]);
      }
      return high - low > 8;
    } catch {
      return true; // could not look: not a proof that it is empty
    } finally {
      renderer.setOutputRenderTarget(null);
      target.dispose();
    }
  };

  const look: Look = {
    kind: 'webgpu',
    renderer: renderer as unknown as Look['renderer'],
    shared,
    rich: true,
    toy,
    crowd,
    lamp(color, power) {
      const m: any = new THREE.MeshBasicNodeMaterial();
      const c = colorNode(new THREE.Color(color));
      m.colorNode = c.mul(power);
      m.mrtNode = mrt({ emissive: vec4(c.mul(night.mul(0.7).add(0.5)).mul(power), 1) });
      return m;
    },
    sky,
    clouds,
    water,
    sparks,
    waves,
    beam: beamFx,
    ribbon,
    halo,
    falls,
    flakes,
    meadow,
    environment,
    async warmUp(scene, camera) {
      const back = showAll(scene);
      try {
        // With its samples from the start: else every shader is prepared for the wrong kind of picture, then made again.
        scenePass = pass(scene, camera, { samples: renderer.samples });
        // The glow layer blends like the picture (three.js does not by default): else a see-through thing glows as a
        // whole square, and wipes out the glow behind it.
        scenePass.setMRT(mrt({ output, emissive: vec4(emissive, output.a) }).setBlendMode('emissive', new THREE.BlendMode(THREE.MaterialBlending)));
        pipeline = new THREE.RenderPipeline(renderer, compose(glowing));
        // One spark far below: how sparks are born is prepared too.
        spark?.(0, -900, 0, 0, { color: '#ffffff', n: 1, size: 0.01, speed: 0 });
        for (const u of updates) u(0.016);
        // An image of the lights alone: three.js learns the fog, the reflections and the shadows before preparing the rest.
        const things = scene.children.filter((o) => !(o as THREE.Light).isLight);
        for (const o of things) o.visible = false;
        pipeline.render();
        for (const o of things) o.visible = true;
        await scenePass.compileAsync(renderer);
        // One hidden image: the shadows, the glow, every model on the chip. No hiccup later.
        pipeline.render();
        await device.queue.onSubmittedWorkDone();
      } finally {
        back();
      }
      if (refused.length) throw new Error(refused[0]);
      if (!(await drawn())) throw new Error('empty picture');
    },
    render(scene, camera, dt) {
      for (const u of updates) u(dt);
      if (pipeline) pipeline.render();
      else renderer.render(scene, camera);
    },
    resized() {},
    effects(level) {
      if (pipeline && glowing !== (level === 2)) {
        pipeline.outputNode = compose(level === 2);
        pipeline.needsUpdate = true;
      }
      glowing = level === 2;
      if (thin === (level === 0)) return;
      thin = level === 0;
      for (const f of lighter) f(thin);
    },
    info: () => ({ calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles }),
    dispose() {
      renderer.onDeviceLost = () => {};
      pipeline?.dispose();
      scenePass?.dispose?.();
      for (const t of trash) t.dispose();
      pmrem.dispose();
      renderer.dispose();
      device.destroy();
    },
  };
  return look;
}
