import * as THREE from 'three';
import { createRenderer, glowMat, glowTex, studioEnvironment } from '../kit/look';
import type { ZouipWorld } from './catalog';
import { Ribbon, Sparks, Waves, makeBeam, makeClouds, makeCrowd, makeFalls, makeShared, makeSky, makeWater, toyMaterial, worldEnvironment, type Beam } from './fx';
import type { Look } from './look';

/** Shows everything for a moment, even out of sight: what is hidden or behind the camera is never prepared by three.js. Returns the way back. */
export function showAll(scene: THREE.Object3D): () => void {
  const hidden: THREE.Object3D[] = [];
  const culled: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) hidden.push(o);
    if (o.frustumCulled) culled.push(o);
  });
  for (const o of hidden) o.visible = true;
  for (const o of culled) o.frustumCulled = false;
  return () => {
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  };
}

/** The WebGL 2 look: every device since about 2017. `rich` = reflections, shadows, denser effects. */
export function makeGlLook(canvas: HTMLCanvasElement, world: ZouipWorld, rich: boolean): Look {
  const renderer = createRenderer(canvas, { lowPower: !rich });
  const shared = makeShared(world);
  const beams: Beam[] = [];
  let sparks: Sparks | null = null;
  let drops: (() => void)[] = [() => shared.uNoise.value.dispose()];
  const still = { ...shared, uCloud: { value: 0 }, uBeam: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] } };
  const toy: Look['toy'] = ({ plain, still: s, ...o } = {}) => toyMaterial({ ...o, shared: s ? still : shared, shiny: rich && !plain });
  const lost = (e: Event) => {
    e.preventDefault();
    look.onLost?.();
  };
  canvas.addEventListener('webglcontextlost', lost);

  const look: Look = {
    kind: 'webgl',
    renderer,
    shared,
    rich,
    toy,
    crowd: (kinds, places, matrices) =>
      makeCrowd(
        kinds,
        places,
        matrices,
        {
          toy: toy({ lit: true, extra: world.id === 'espace' ? { emissive: '#251b45' } : {} }),
          gold: toy({ lit: true, roughness: 0.2, metalness: 0.85, extra: { emissive: '#7a4a00', emissiveIntensity: 0.5 } }),
          blob: new THREE.MeshBasicMaterial({ color: '#1c1440', transparent: true, opacity: rich ? 0.1 : 0.17, depthWrite: false }),
        },
        rich
      ),
    lamp: (color, power) => glowMat(color, power),
    sky: () => makeSky(world, shared),
    clouds: (radius, count, r) => makeClouds(world, radius, count, r, shared),
    water: (ponds, colors, opts) => makeWater(ponds, shared, colors, opts),
    sparks: () => {
      const s = new Sparks(rich ? 1100 : 420, shared, 1.25);
      sparks = s;
      return { object: s.points, emit: (...a) => s.emit(...a) };
    },
    waves: () => new Waves(),
    beam: (color) => {
      const b = makeBeam(color, shared, rich ? 90 : 40);
      beams.push(b);
      return b;
    },
    ribbon: (color) => new Ribbon(color),
    halo: (at, colors) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      const m = new THREE.PointsMaterial({ map: glowTex(), vertexColors: true, size: 0.6, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const p = new THREE.Points(g, m);
      p.renderOrder = 6;
      return { object: p, size: (v) => void (m.size = v) };
    },
    falls: (falls, radius) => makeFalls(falls, radius, shared),
    flakes: (color, fall, size = 1) => {
      const count = rich ? 600 : 260;
      const p = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) p.set([(Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2], i * 3);
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', pos);
      const m = new THREE.PointsMaterial({ map: glowTex(), color, size: 0.02, transparent: true, depthWrite: false, fog: false });
      const o = new THREE.Points(g, m);
      o.frustumCulled = false;
      o.renderOrder = 5;
      return {
        object: o,
        update(center, span, dt, motion, strength = 1) {
          o.visible = strength > 0.02;
          m.opacity = strength;
          if (!o.visible) return;
          o.scale.setScalar(span);
          o.position.set(center.x, 0, center.z);
          m.size = span * 0.02 * size;
          if (!motion) return;
          for (let i = 0; i < count; i++) pos.setY(i, (pos.getY(i) - fall * dt + 1) % 1);
          pos.needsUpdate = true;
        },
      };
    },
    environment(scene, ziggy) {
      if (rich) {
        const env = worldEnvironment(renderer, world);
        scene.environment = env.texture;
        scene.environmentIntensity = 0.24;
        drops.push(env.dispose);
      }
      drops.push(studioEnvironment(renderer, ziggy, 0.85));
    },
    async warmUp(scene, camera) {
      const back = showAll(scene);
      try {
        await renderer.compileAsync(scene, camera);
        // One hidden image: the shadows' own programs, and every model on the graphics chip. No hiccup later.
        renderer.render(scene, camera);
      } finally {
        back();
      }
    },
    render(scene, camera) {
      renderer.render(scene, camera);
    },
    resized(px, fov) {
      sparks?.setScale(px, fov);
      for (const b of beams) b.uniforms.uH.value = px / (2 * Math.tan((fov * Math.PI) / 360));
    },
    effects() {},
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      for (const d of drops) d();
      drops = [];
      renderer.dispose();
      // Each flight has its own canvas: everything it used is given back at once.
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
  return look;
}
