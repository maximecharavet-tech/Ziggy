import * as THREE from 'three';
import { glowMat } from '../kit/look';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Kit as BaseKit, makeProp, mergeModel } from '../kart/props';
import type { PropId } from '../kart/logic';
import { ROAD, type Paint, type WorldId, type ZouipWorld } from './catalog';
import type { Pond } from './fx';
import { cratersOf, pathOf } from './ground';

/**
 * The things of the five worlds, low-poly and built in code (many come from
 * the letter kart's toy box, ids `p:…`). Each becomes one vertex-coloured
 * geometry, one unit tall, standing on y = 0, so hundreds of them are drawn
 * with one InstancedMesh per type.
 */

/** The toy box of the kart, with soft rounded edges: everything looks like a real vinyl toy. */
class Kit extends BaseKit {
  override box(w: number, h: number, d: number, color: string, p: [number, number, number], r: [number, number, number] = [0, 0, 0]) {
    const m = Math.min(w, h, d);
    if (m < 0.1) return super.box(w, h, d, color, p, r);
    return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.09, m * 0.22)), color, p, 1, r);
  }
  override ball(r: number, color: string, p: [number, number, number], s: number | [number, number, number] = 1, rot: [number, number, number] = [0, 0, 0], seg = 18) {
    // Small beads need few faces.
    return super.ball(r, color, p, s, rot, r < 0.06 ? Math.min(seg, 10) : seg);
  }
}

const TAU = Math.PI * 2;
const ring = (n: number, f: (a: number, i: number) => void) => {
  for (let i = 0; i < n; i++) f((i / n) * TAU, i);
};

/** A floating island: a grassy top on layers of rock that narrow down. */
function islandBase(k: Kit, top: string, side: string, rock: string, deep: string) {
  k.add(new THREE.SphereGeometry(0.45, 36, 10, 0, TAU, 0, Math.PI / 2), top, [0, 0.36, 0], [1, 0.15, 0.92]);
  k.add(new THREE.CylinderGeometry(0.46, 0.42, 0.08, 36), side, [0, 0.33, 0], [1, 1, 0.92]);
  k.add(new THREE.CylinderGeometry(0.41, 0.27, 0.14, 14), rock, [0, 0.23, 0], [1, 1, 0.92]);
  k.add(new THREE.ConeGeometry(0.27, 0.2, 11), deep, [0, 0.07, 0], [1, 1, 0.92], [Math.PI, 0, 0]);
  ring(9, (a, i) => k.add(new THREE.IcosahedronGeometry(0.07 + (i % 3) * 0.02, 0), i % 2 ? rock : deep, [Math.cos(a) * 0.32, 0.2 - (i % 3) * 0.03, Math.sin(a) * 0.29]));
}
function treeAt(k: Kit, x: number, y: number, z: number, h: number) {
  k.cyl(h * 0.07, h * 0.1, h * 0.5, '#8a5a3b', [x, y + h * 0.25, z]);
  for (const [dx, dy, dz, r] of [[0, 0.68, 0, 0.3], [0.18, 0.58, 0.06, 0.22], [-0.18, 0.6, 0.02, 0.22], [0.02, 0.58, -0.16, 0.2]] as const) k.ball(h * r, dy > 0.65 ? '#5cc542' : '#48ad36', [x + dx * h, y + dy * h, z + dz * h]);
}

const BUILD: Record<string, (k: Kit) => void> = {
  /* ── garden ── */
  strawberry(k) {
    k.ball(0.4, '#ff4d5e', [0, 0.45, 0], [1, 1.15, 1]);
    k.cone(0.3, 0.5, '#ff4d5e', [0, 0.2, 0], [Math.PI, 0, 0], 12);
    ring(7, (a, i) => k.ball(0.035, '#ffe9a8', [Math.cos(a) * 0.38, 0.4 + (i % 2) * 0.2, Math.sin(a) * 0.38]));
    ring(5, (a) => k.cone(0.1, 0.32, '#4caf50', [Math.cos(a) * 0.17, 0.9, Math.sin(a) * 0.17], [Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2], 5));
    k.eyes(0.13, 0.55, 0.38, 0.06);
    k.smile(0.45, 0.42, 0.07);
  },
  ladybird(k) {
    k.ball(0.5, '#ff5252', [0, 0.32, 0], [1, 0.75, 1.15]);
    k.ball(0.27, '#4a3a66', [0, 0.32, 0.52]);
    for (const s of [-1, 1]) k.ball(0.105, '#ffffff', [s * 0.12, 0.42, 0.7], [1, 1.1, 0.6]);
    k.box(0.04, 0.05, 1.0, '#2b2140', [0, 0.68, 0], [0.02, 0, 0]);
    for (const s of [-1, 1]) for (const z of [-0.22, 0.14]) k.ball(0.1, '#2b2140', [s * 0.27, 0.6, z], [1, 0.4, 1], [0, 0, -s * 0.5]);
    k.eyes(0.115, 0.42, 0.75, 0.055);
    for (const s of [-1, 1]) k.tube([[s * 0.1, 0.5, 0.6], [s * 0.2, 0.75, 0.7], [s * 0.28, 0.82, 0.78]], 0.025, '#2b2140', 6);
  },
  carrot(k) {
    k.cone(0.26, 0.95, '#ff8c2e', [0, 0.45, 0], [Math.PI, 0, 0], 10);
    k.ball(0.25, '#ff8c2e', [0, 0.92, 0], [1, 0.5, 1]);
    for (const [x, z, r] of [[0, 0, 0], [0.12, 0.05, -0.4], [-0.12, 0, 0.4]] as const) k.cone(0.08, 0.5, '#51b955', [x, 1.2, z], [0, 0, r], 5);
    k.eyes(0.09, 0.78, 0.2, 0.05);
    k.smile(0.68, 0.21, 0.05);
  },
  gnome(k) {
    k.cyl(0.26, 0.36, 0.5, '#4d8fe0', [0, 0.3, 0]);
    k.torus(0.31, 0.05, '#5a3a1f', [0, 0.32, 0], [Math.PI / 2, 0, 0]);
    k.ball(0.25, '#ffd2ad', [0, 0.72, 0]);
    k.cone(0.3, 0.72, '#ff5a5a', [0, 1.2, 0], [0.08, 0, 0.08], 12);
    k.cone(0.22, 0.5, '#ffffff', [0, 0.52, 0.16], [Math.PI - 0.25, 0, 0], 8);
    k.ball(0.07, '#ff9f80', [0, 0.72, 0.26]);
    k.eyes(0.1, 0.8, 0.21, 0.045);
    for (const s of [-1, 1]) k.ball(0.13, '#5a3a1f', [s * 0.15, 0.06, 0.1], [1, 0.6, 1.4]);
  },
  tractor(k) {
    k.box(0.5, 0.36, 0.8, '#ff5a4d', [0, 0.55, 0.32]);
    k.box(0.6, 0.62, 0.5, '#ff5a4d', [0, 0.72, -0.28]);
    k.box(0.52, 0.36, 0.42, '#bfe9ff', [0, 0.98, -0.28]);
    k.box(0.7, 0.08, 0.62, '#fff3d6', [0, 1.2, -0.28]);
    k.cyl(0.05, 0.05, 0.42, '#4a4a55', [0.15, 0.95, 0.45]);
    for (const s of [-1, 1]) {
      k.cyl(0.4, 0.4, 0.2, '#33303d', [s * 0.42, 0.4, -0.3], [0, 0, Math.PI / 2], 14);
      k.cyl(0.18, 0.18, 0.22, '#ffd23f', [s * 0.43, 0.4, -0.3], [0, 0, Math.PI / 2], 10);
      k.cyl(0.23, 0.23, 0.16, '#33303d', [s * 0.36, 0.23, 0.55], [0, 0, Math.PI / 2], 12);
      k.cyl(0.1, 0.1, 0.18, '#ffd23f', [s * 0.37, 0.23, 0.55], [0, 0, Math.PI / 2], 8);
      k.ball(0.09, '#fff6b0', [s * 0.15, 0.6, 0.73]);
    }
    k.smile(0.48, 0.73, 0.09);
  },
  barn(k) {
    k.box(1.2, 0.8, 1, '#e2504a', [0, 0.4, 0]);
    const gable = new THREE.Shape([new THREE.Vector2(-0.58, 0), new THREE.Vector2(0.58, 0), new THREE.Vector2(0, 0.6)]);
    k.add(new THREE.ExtrudeGeometry(gable, { depth: 0.98, bevelEnabled: false }).translate(0, 0, -0.49), '#e2504a', [0, 0.78, 0]);
    for (const s of [-1, 1]) k.box(0.92, 0.1, 1.16, '#7a4a35', [s * 0.33, 1.13, 0], [0, 0, -s * 0.8]);
    k.box(0.52, 0.56, 0.05, '#fff3e0', [0, 0.28, 0.5]);
    k.box(0.42, 0.48, 0.07, '#c43f3a', [0, 0.25, 0.5]);
    for (const r of [0.8, -0.8]) k.box(0.05, 0.6, 0.09, '#fff3e0', [0, 0.26, 0.5], [0, 0, r]);
    k.ball(0.11, '#ffe066', [0, 1.0, 0.5], [1, 1, 0.3]);
  },
  mill(k) {
    k.cyl(0.24, 0.36, 0.95, '#fff6e6', [0, 0.48, 0], [0, 0, 0], 10);
    k.torus(0.32, 0.02, '#ff9f80', [0, 0.3, 0], [Math.PI / 2, 0, 0]);
    k.cone(0.32, 0.34, '#ff6f61', [0, 1.1, 0], [0, 0, 0], 10);
    k.cyl(0.05, 0.05, 0.2, '#7a4a35', [0, 0.92, 0.32], [Math.PI / 2, 0, 0]);
    ring(4, (a) => {
      const c = Math.cos(a + 0.4);
      const s = Math.sin(a + 0.4);
      k.box(0.05, 0.62, 0.03, '#7a4a35', [c * 0.31, 0.92 + s * 0.31, 0.4], [0, 0, a + 0.4 - Math.PI / 2]);
      k.box(0.15, 0.48, 0.02, '#ffffff', [c * 0.36 - s * 0.08, 0.92 + s * 0.36 + c * 0.08, 0.39], [0, 0, a + 0.4 - Math.PI / 2]);
    });
    k.box(0.17, 0.3, 0.04, '#8a5a3b', [0, 0.15, 0.345], [-0.12, 0, 0]);
    k.eyes(0.09, 0.62, 0.3, 0.045);
    k.smile(0.53, 0.32, 0.05);
  },
  /* ── town ── */
  donut(k) {
    k.torus(0.32, 0.17, '#e0a560', [0, 0.18, 0], [Math.PI / 2, 0, 0], TAU, 16);
    k.torus(0.32, 0.155, '#ff8fc7', [0, 0.24, 0], [Math.PI / 2, 0, 0], TAU, 16);
    ring(10, (a, i) => k.box(0.09, 0.03, 0.03, ['#ffffff', '#ffe066', '#7cc4ff', '#8ce99a'][i % 4], [Math.cos(a) * 0.32, 0.4, Math.sin(a) * 0.32], [0, a * 2.3, 0]));
  },
  icecream(k) {
    k.cone(0.24, 0.62, '#e8b070', [0, 0.31, 0], [Math.PI, 0, 0], 10);
    k.ball(0.28, '#ffb3d1', [0, 0.72, 0]);
    k.ball(0.22, '#fff6e6', [0, 1.0, 0]);
    k.ball(0.07, '#ff4d5e', [0, 1.24, 0]);
    k.eyes(0.09, 0.76, 0.25, 0.045);
  },
  cone(k) {
    k.box(0.72, 0.08, 0.72, '#ff7a2e', [0, 0.04, 0]);
    k.cone(0.28, 0.9, '#ff7a2e', [0, 0.52, 0], [0, 0, 0], 12);
    k.cyl(0.14, 0.18, 0.13, '#ffffff', [0, 0.52, 0]);
    k.cyl(0.215, 0.25, 0.12, '#ffffff', [0, 0.24, 0]);
  },
  hydrant(k) {
    k.cyl(0.22, 0.25, 0.7, '#ff4d4d', [0, 0.38, 0]);
    k.cyl(0.32, 0.32, 0.08, '#d63a3a', [0, 0.04, 0]);
    k.ball(0.23, '#ff4d4d', [0, 0.76, 0], [1, 0.8, 1]);
    k.cyl(0.07, 0.07, 0.1, '#ffd23f', [0, 0.97, 0], [0, 0, 0], 6);
    for (const s of [-1, 1]) k.cyl(0.1, 0.1, 0.18, '#ffd23f', [s * 0.28, 0.52, 0], [0, 0, Math.PI / 2]);
    k.eyes(0.08, 0.68, 0.22, 0.045);
    k.smile(0.56, 0.24, 0.06);
  },
  trafficlight(k) {
    k.cyl(0.05, 0.07, 0.8, '#4b5563', [0, 0.4, 0]);
    k.cyl(0.2, 0.24, 0.07, '#4b5563', [0, 0.03, 0]);
    k.box(0.32, 0.8, 0.26, '#374151', [0, 1.05, 0]);
    (['#ff5252', '#ffc93c', '#4ade80'] as const).forEach((c, i) => {
      k.ball(0.105, c, [0, 1.3 - i * 0.25, 0.12], [1, 1, 0.6]);
      k.box(0.24, 0.03, 0.12, '#1f2937', [0, 1.42 - i * 0.25, 0.17]);
    });
  },
  bench(k) {
    for (let i = 0; i < 3; i++) k.box(1.3, 0.06, 0.14, '#c98346', [0, 0.42, -0.14 + i * 0.17]);
    for (let i = 0; i < 2; i++) k.box(1.3, 0.14, 0.05, '#c98346', [0, 0.64 + i * 0.2, -0.27], [-0.15, 0, 0]);
    for (const s of [-1, 1]) {
      k.box(0.07, 0.42, 0.44, '#4b5563', [s * 0.5, 0.21, 0]);
      k.box(0.07, 0.5, 0.06, '#4b5563', [s * 0.5, 0.65, -0.3], [-0.15, 0, 0]);
    }
  },
  car(k) {
    k.box(0.72, 0.3, 1.4, '#4dabf7', [0, 0.38, 0]);
    k.box(0.64, 0.12, 1.3, '#4dabf7', [0, 0.55, 0]);
    k.box(0.6, 0.3, 0.7, '#d8f3ff', [0, 0.72, -0.08]);
    k.box(0.64, 0.09, 0.78, '#4dabf7', [0, 0.9, -0.08]);
    for (const x of [-1, 1]) for (const z of [-0.42, 0, 0.27]) k.box(0.05, 0.32, 0.05, '#4dabf7', [x * 0.29, 0.72, z]);
    for (const s of [-1, 1]) {
      for (const z of [-0.42, 0.42]) {
        k.cyl(0.2, 0.2, 0.14, '#2b2140', [s * 0.36, 0.2, z], [0, 0, Math.PI / 2], 12);
        k.cyl(0.09, 0.09, 0.16, '#ffffff', [s * 0.36, 0.2, z], [0, 0, Math.PI / 2], 8);
      }
      k.ball(0.09, '#fff6b0', [s * 0.24, 0.42, 0.7], [1, 1, 0.5]);
      k.ball(0.06, '#ff5252', [s * 0.26, 0.42, -0.7], [1, 1, 0.5]);
    }
    k.smile(0.34, 0.71, 0.1);
  },
  building(k) {
    k.box(0.78, 1.35, 0.7, '#ffc078', [0, 0.68, 0]);
    k.box(0.86, 0.07, 0.78, '#e8894a', [0, 1.38, 0]);
    k.box(0.2, 0.18, 0.2, '#e8894a', [0.2, 1.48, -0.1]);
    for (let y = 0; y < 4; y++)
      for (let x = -1; x <= 1; x++) {
        if (y === 0 && x === 0) continue;
        const c = (x + y) % 2 ? '#fff3b0' : '#8ed8ff';
        k.box(0.15, 0.18, 0.03, c, [x * 0.24, 0.24 + y * 0.32, 0.355]);
        k.box(0.15, 0.18, 0.03, c, [x * 0.24, 0.24 + y * 0.32, -0.355]);
      }
    for (const s of [-1, 1]) for (let y = 0; y < 4; y++) k.box(0.03, 0.18, 0.15, '#8ed8ff', [s * 0.395, 0.24 + y * 0.32, 0]);
    k.box(0.2, 0.32, 0.04, '#8a5a3b', [0, 0.16, 0.355]);
  },
  clocktower(k) {
    k.box(0.42, 1.0, 0.42, '#f4d3a5', [0, 0.5, 0]);
    k.box(0.54, 0.1, 0.54, '#c98d5a', [0, 0.06, 0]);
    k.box(0.5, 0.06, 0.5, '#c98d5a', [0, 0.98, 0]);
    k.box(0.46, 0.36, 0.46, '#fff1d6', [0, 1.18, 0]);
    k.cone(0.4, 0.5, '#5b8def', [0, 1.6, 0], [0, Math.PI / 4, 0], 4);
    k.ball(0.05, '#ffd23f', [0, 1.88, 0]);
    for (const [x, z, r] of [[0, 0.235, 0], [0, -0.235, Math.PI], [0.235, 0, Math.PI / 2], [-0.235, 0, -Math.PI / 2]] as const) {
      const g = k.cyl(0.15, 0.15, 0.02, '#ffffff', [x, 1.18, z], [Math.PI / 2, 0, r]);
      g.rotation.set(Math.PI / 2, 0, -r);
      if (z > 0) {
        k.box(0.018, 0.12, 0.02, '#2b2140', [0, 1.22, 0.255]);
        k.box(0.09, 0.018, 0.02, '#2b2140', [0.04, 1.18, 0.255]);
      }
    }
    for (let y = 0; y < 2; y++) k.box(0.12, 0.2, 0.03, '#8ed8ff', [0, 0.45 + y * 0.3, 0.21]);
    k.box(0.16, 0.26, 0.03, '#8a5a3b', [0, 0.14, 0.27]);
  },
  /* ── beach ── */
  shell(k) {
    ring(7, (a) => {
      const t = (a / TAU) * 7 - 3;
      k.ball(0.13, t % 2 ? '#ffb3c7' : '#ffd7e2', [Math.sin(t * 0.3) * 0.33, 0.36 + Math.cos(t * 0.3) * 0.12, 0], [0.75, 2.4, 0.8], [0, 0, -t * 0.3]);
    });
    k.ball(0.13, '#ff9fb8', [0, 0.09, 0], [1.7, 0.7, 1]);
  },
  starfish(k) {
    k.ball(0.22, '#ff9d5c', [0, 0.14, 0], [1, 0.55, 1]);
    ring(5, (a) => k.cone(0.16, 0.48, '#ff9d5c', [Math.cos(a) * 0.32, 0.1, Math.sin(a) * 0.32], [Math.PI / 2, 0, a - Math.PI / 2].map((v, i) => (i === 2 ? v : v)) as [number, number, number], 6).rotation.set(0, 0, 0));
    k.g.children.slice(-5).forEach((m, i) => {
      const a = (i / 5) * TAU;
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
      m.scale.set(1, 1, 0.55);
    });
    k.eyes(0.08, 0.24, 0.12, 0.045);
  },
  crab(k) {
    k.ball(0.38, '#ff6b5e', [0, 0.32, 0], [1.25, 0.75, 0.9]);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) k.tube([[s * 0.35, 0.25, -0.15 + i * 0.14], [s * 0.6, 0.32, -0.2 + i * 0.18], [s * 0.7, 0.02, -0.22 + i * 0.2]], 0.035, '#e8503f', 6);
      k.tube([[s * 0.38, 0.34, 0.2], [s * 0.6, 0.45, 0.35], [s * 0.56, 0.6, 0.45]], 0.05, '#e8503f', 6);
      k.ball(0.15, '#ff6b5e', [s * 0.55, 0.7, 0.48], [0.8, 1.1, 0.7]);
      k.cone(0.07, 0.16, '#ffffff', [s * 0.55, 0.84, 0.5], [0, 0, 0], 4);
      k.cyl(0.025, 0.025, 0.2, '#ff6b5e', [s * 0.13, 0.65, 0.18]);
    }
    k.eyes(0.13, 0.78, 0.2, 0.085);
    k.smile(0.34, 0.35, 0.09);
  },
  bucket(k) {
    k.cyl(0.36, 0.26, 0.58, '#4dabf7', [0, 0.3, 0], [0, 0, 0], 14);
    k.cyl(0.38, 0.38, 0.07, '#ffe066', [0, 0.58, 0], [0, 0, 0], 14);
    k.ball(0.33, '#f3cd86', [0, 0.6, 0], [1, 0.4, 1]);
    k.torus(0.34, 0.025, '#ffe066', [0, 0.6, 0], [0, 0, 0], Math.PI);
    k.box(0.07, 0.6, 0.05, '#ff8a5c', [0.12, 0.86, 0], [0, 0, -0.35]);
    k.ball(0.13, '#ff8a5c', [0.25, 1.17, 0], [0.8, 1.2, 0.35], [0, 0, -0.35]);
  },
  sandcastle(k) {
    const c = '#eec277';
    k.box(1.1, 0.34, 1.1, c, [0, 0.17, 0]);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      k.cyl(0.17, 0.21, 0.66, c, [x * 0.45, 0.33, z * 0.45], [0, 0, 0], 8);
      k.cone(0.22, 0.26, '#dba95c', [x * 0.45, 0.78, z * 0.45], [0, 0, 0], 8);
    }
    k.cyl(0.25, 0.3, 0.85, c, [0, 0.45, 0], [0, 0, 0], 10);
    k.cone(0.3, 0.32, '#dba95c', [0, 1.02, 0], [0, 0, 0], 10);
    k.cyl(0.015, 0.015, 0.34, '#8a5a3b', [0, 1.3, 0]);
    k.box(0.22, 0.13, 0.02, '#ff5a7a', [0.11, 1.4, 0]);
    k.box(0.2, 0.24, 0.04, '#b98445', [0, 0.12, 0.55]);
  },
  parasol(k) {
    k.cyl(0.03, 0.03, 1.5, '#fff6e6', [0, 0.72, 0], [0, 0, 0.1]);
    ring(8, (a, i) => {
      const g = new THREE.SphereGeometry(0.72, 3, 5, a, TAU / 8, 0, Math.PI / 2.3);
      k.add(g, i % 2 ? '#ffffff' : '#ff5a7a', [-0.09, 0.98, 0], [1, 0.75, 1], [0, 0, 0.1]);
    });
    k.ball(0.05, '#ffd23f', [-0.15, 1.55, 0]);
    k.box(0.6, 0.03, 1.0, '#7cc4ff', [0.35, 0.02, 0.1]);
  },
  palm(k) {
    k.tube([[0, 0, 0], [0.08, 0.4, 0], [0.05, 0.8, 0], [0.18, 1.2, 0]], 0.075, '#b98450', 14);
    ring(7, (a) => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      k.tube([[0.18, 1.2, 0], [0.18 + c * 0.3, 1.36, s * 0.3], [0.18 + c * 0.6, 1.18, s * 0.6]], 0.06, '#3fbf6a', 8);
      k.ball(0.2, '#57d07f', [0.18 + c * 0.42, 1.31, s * 0.42], [1.4, 0.18, 0.7], [0, -a, 0]);
    });
    for (const [x, z] of [[0.08, 0.1], [0.28, 0.06], [0.18, -0.1]] as const) k.ball(0.085, '#7a4a2b', [x, 1.12, z]);
  },
  lighthouse(k) {
    for (let i = 0; i < 4; i++) k.cyl(0.24 - i * 0.03, 0.27 - i * 0.03, 0.28, i % 2 ? '#ffffff' : '#ff5a5a', [0, 0.2 + i * 0.28, 0], [0, 0, 0], 14);
    k.cyl(0.36, 0.42, 0.1, '#9aa5b1', [0, 0.04, 0], [0, 0, 0], 10);
    k.cyl(0.23, 0.23, 0.05, '#4b5563', [0, 1.2, 0], [0, 0, 0], 14);
    k.cyl(0.13, 0.13, 0.2, '#fff6a8', [0, 1.32, 0], [0, 0, 0], 10);
    k.cone(0.2, 0.2, '#ff5a5a', [0, 1.51, 0], [0, 0, 0], 12);
    k.box(0.13, 0.2, 0.04, '#8a5a3b', [0, 0.16, 0.265]);
    k.eyes(0.07, 0.82, 0.19, 0.04);
  },
  volcano(k) {
    k.cyl(0.26, 0.85, 0.95, '#9c6b4e', [0, 0.47, 0], [0, 0, 0], 11);
    k.cyl(0.2, 0.24, 0.06, '#ff7a2e', [0, 0.95, 0], [0, 0, 0], 11);
    ring(5, (a, i) => k.tube([[Math.cos(a) * 0.24, 0.96, Math.sin(a) * 0.24], [Math.cos(a) * 0.45, 0.7, Math.sin(a) * 0.45], [Math.cos(a) * (0.55 + (i % 2) * 0.12), 0.45 - (i % 2) * 0.15, Math.sin(a) * (0.55 + (i % 2) * 0.12)]], 0.055, '#ff7a2e', 8));
    ring(9, (a) => k.ball(0.13, '#5cbf5a', [Math.cos(a) * 0.82, 0.05, Math.sin(a) * 0.82], [1.2, 0.8, 1]));
    k.eyes(0.14, 0.62, 0.5, 0.075);
    k.smile(0.46, 0.62, 0.1);
  },
  /* ── snow ── */
  candy(k) {
    const pts: [number, number, number][] = [[0, 0, 0], [0, 0.35, 0], [0, 0.72, 0], [0.1, 0.94, 0], [0.28, 0.94, 0], [0.36, 0.76, 0]];
    k.tube(pts, 0.085, '#ffffff', 18);
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
    for (let i = 0; i < 7; i++) {
      const p = curve.getPoint(0.06 + i * 0.145);
      const m = k.torus(0.075, 0.032, '#ff4d5e', [p.x, p.y, p.z], [0, 0, 0], TAU, 10);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangent(0.06 + i * 0.145).add(new THREE.Vector3(0.35, 0, 0)).normalize());
    }
  },
  bauble(k) {
    k.ball(0.42, '#ff4d5e', [0, 0.42, 0]);
    k.torus(0.4, 0.045, '#ffe066', [0, 0.42, 0], [Math.PI / 2, 0, 0]);
    k.cyl(0.1, 0.1, 0.12, '#ffd23f', [0, 0.87, 0]);
    k.torus(0.07, 0.02, '#ffd23f', [0, 0.98, 0]);
    k.ball(0.07, '#ffffff', [0.16, 0.62, 0.32], [1, 1, 0.4]);
  },
  gingerbread(k) {
    const c = '#c97b3d';
    k.ball(0.24, c, [0, 0.78, 0], [1, 1, 0.45]);
    k.ball(0.26, c, [0, 0.4, 0], [1, 1.1, 0.42]);
    for (const s of [-1, 1]) {
      k.ball(0.12, c, [s * 0.3, 0.5, 0], [1.5, 0.8, 0.8], [0, 0, s * 0.35]);
      k.ball(0.13, c, [s * 0.15, 0.12, 0], [0.8, 1.2, 0.8]);
      k.ball(0.035, '#ffffff', [s * 0.36, 0.53, 0.09]);
    }
    k.eyes(0.08, 0.82, 0.1, 0.035);
    k.smile(0.74, 0.11, 0.06, '#ffffff');
    k.ball(0.035, '#ff4d5e', [0, 0.5, 0.11]);
    k.ball(0.035, '#4ade80', [0, 0.36, 0.11]);
  },
  gift(k) {
    k.box(0.8, 0.62, 0.8, '#7c5cff', [0, 0.31, 0]);
    k.box(0.88, 0.16, 0.88, '#957bff', [0, 0.66, 0]);
    k.box(0.16, 0.78, 0.9, '#ffe066', [0, 0.38, 0]);
    k.box(0.9, 0.78, 0.16, '#ffe066', [0, 0.38, 0]);
    for (const s of [-1, 1]) k.torus(0.14, 0.05, '#ffe066', [s * 0.15, 0.88, 0], [0, 0, s * 0.5], TAU, 12);
    k.ball(0.08, '#ffd23f', [0, 0.82, 0]);
  },
  snowman(k) {
    k.ball(0.4, '#ffffff', [0, 0.36, 0]);
    k.ball(0.3, '#ffffff', [0, 0.86, 0]);
    k.ball(0.23, '#ffffff', [0, 1.26, 0]);
    k.torus(0.23, 0.06, '#ff5a7a', [0, 1.07, 0], [Math.PI / 2, 0, 0]);
    k.box(0.1, 0.3, 0.05, '#ff5a7a', [0.16, 0.92, 0.24], [0.2, 0, 0.2]);
    k.cone(0.05, 0.26, '#ff8c2e', [0, 1.25, 0.32], [Math.PI / 2, 0, 0], 8);
    k.eyes(0.09, 1.34, 0.2, 0.04);
    k.cyl(0.25, 0.25, 0.04, '#2b2140', [0, 1.45, 0]);
    k.cyl(0.16, 0.17, 0.24, '#2b2140', [0, 1.58, 0]);
    for (const s of [-1, 1]) k.tube([[s * 0.26, 0.9, 0], [s * 0.5, 1.05, 0], [s * 0.62, 1.2, 0.05]], 0.025, '#8a5a3b', 6);
    for (const y of [0.78, 0.94]) k.ball(0.035, '#2b2140', [0, y, 0.29]);
  },
  sled(k) {
    for (let i = -1; i <= 1; i++) k.box(0.2, 0.06, 1.2, i ? '#ff8c42' : '#ffb26b', [i * 0.22, 0.32, 0]);
    for (const s of [-1, 1]) {
      k.tube([[s * 0.3, 0.05, -0.6], [s * 0.3, 0.05, 0.4], [s * 0.3, 0.16, 0.72], [s * 0.3, 0.42, 0.78], [s * 0.3, 0.5, 0.62]], 0.04, '#e2453c', 14);
      for (const z of [-0.35, 0.3]) k.cyl(0.03, 0.03, 0.28, '#e2453c', [s * 0.3, 0.18, z]);
    }
    k.tube([[-0.3, 0.45, 0.72], [0, 0.6, 0.95], [0.3, 0.45, 0.72]], 0.02, '#fff3d6', 8);
  },
  reindeer(k) {
    const c = '#b57a48';
    k.ball(0.33, c, [0, 0.62, -0.05], [0.9, 0.85, 1.35]);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.cyl(0.06, 0.05, 0.46, '#8a5a35', [x * 0.17, 0.23, z * 0.25 - 0.05]);
    k.cyl(0.12, 0.16, 0.42, c, [0, 0.92, 0.32], [0.45, 0, 0]);
    k.ball(0.22, c, [0, 1.14, 0.45], [0.9, 0.9, 1.15]);
    k.ball(0.13, '#f0d3b0', [0, 1.06, 0.64], [1, 0.8, 0.9]);
    k.ball(0.075, '#ff4d4d', [0, 1.11, 0.77]);
    k.eyes(0.12, 1.22, 0.6, 0.045);
    for (const s of [-1, 1]) {
      k.ball(0.08, c, [s * 0.25, 1.22, 0.36], [1.5, 0.6, 0.6], [0, 0, s * 0.3]);
      k.tube([[s * 0.08, 1.3, 0.4], [s * 0.2, 1.55, 0.36], [s * 0.34, 1.75, 0.42]], 0.03, '#e8c9a0', 8);
      k.tube([[s * 0.18, 1.52, 0.37], [s * 0.32, 1.52, 0.45], [s * 0.4, 1.6, 0.5]], 0.025, '#e8c9a0', 6);
    }
    k.torus(0.17, 0.04, '#ff5a5a', [0, 0.86, 0.29], [Math.PI / 2 + 0.45, 0, 0]);
    k.ball(0.06, '#ffd23f', [0, 0.78, 0.45]);
    k.ball(0.1, '#ffffff', [0, 0.75, -0.5]);
  },
  pine(k) {
    k.cyl(0.09, 0.12, 0.25, '#7a4a2b', [0, 0.12, 0]);
    [[0.52, 0.55, 0.45], [0.42, 0.5, 0.78], [0.3, 0.45, 1.1]].forEach(([r, h, y]) => {
      k.cone(r, h, '#2f8f5b', [0, y, 0], [0, 0, 0], 9);
      k.cone(r * 0.62, h * 0.5, '#ffffff', [0, y + h * 0.27, 0], [0, 0, 0], 9);
    });
  },
  igloo(k) {
    k.add(new THREE.SphereGeometry(0.7, 14, 6, 0, TAU, 0, Math.PI / 2), '#e9f4ff', [0, 0, 0]);
    for (const y of [0.18, 0.38, 0.55]) k.torus(Math.sqrt(0.49 - y * y) + 0.005, 0.014, '#b9d6f2', [0, y, 0], [Math.PI / 2, 0, 0]);
    k.cyl(0.3, 0.3, 0.45, '#d6eaff', [0, 0.12, 0.66], [Math.PI / 2, 0, 0], 12);
    k.cyl(0.21, 0.21, 0.47, '#46548a', [0, 0.1, 0.67], [Math.PI / 2, 0, 0], 12);
  },
  chalet(k) {
    k.box(1.1, 0.62, 0.95, '#b97a48', [0, 0.31, 0]);
    k.box(1.12, 0.1, 0.97, '#8a5a35', [0, 0.05, 0]);
    for (const s of [-1, 1]) {
      k.box(0.95, 0.08, 1.2, '#7a4a2b', [s * 0.33, 0.86, 0], [0, 0, -s * 0.72]);
      k.box(0.93, 0.09, 1.16, '#ffffff', [s * 0.35, 0.93, 0], [0, 0, -s * 0.72]);
      k.box(0.22, 0.22, 0.04, '#ffe98a', [s * 0.32, 0.36, 0.48]);
    }
    k.cone(0.72, 0.62, '#b97a48', [0, 0.92, 0], [0, Math.PI / 4, 0], 4).scale.set(1.0, 1, 0.9);
    k.box(0.22, 0.4, 0.05, '#e2453c', [0, 0.22, 0.48]);
    k.box(0.16, 0.4, 0.16, '#d96a5a', [0.3, 1.2, -0.2]);
    k.box(0.2, 0.06, 0.2, '#ffffff', [0.3, 1.42, -0.2]);
  },
  bigtree(k) {
    k.cyl(0.08, 0.1, 0.16, '#7a4a2b', [0, 0.08, 0]);
    [[0.52, 0.42, 0.32], [0.45, 0.4, 0.56], [0.36, 0.38, 0.8], [0.26, 0.34, 1.02]].forEach(([r, h, y], row) => {
      k.cone(r, h, row % 2 ? '#2f9a5f' : '#268552', [0, y, 0], [0, 0, 0], 12);
      ring(9 - row * 2, (a, i) => k.ball(0.045, ['#ff4d5e', '#ffe066', '#4dabf7', '#ff8fc7'][(i + row) % 4], [Math.cos(a + row) * r * 0.86, y - h * 0.36, Math.sin(a + row) * r * 0.86]));
    });
    k.ball(0.07, '#ffd23f', [0, 1.25, 0]);
    ring(5, (a) => k.cone(0.035, 0.13, '#ffd23f', [Math.cos(a + Math.PI / 2) * 0.1, 1.25 + Math.sin(a + Math.PI / 2) * 0.1, 0], [0, 0, a], 4));
    k.eyes(0.08, 0.72, 0.31, 0.045);
    k.smile(0.62, 0.35, 0.06);
  },
  /* ── space ── */
  crystal(k) {
    for (const [x, z, h, r, c] of [[0, 0, 0.95, 0, '#7de3ff'], [0.22, 0.08, 0.62, -0.35, '#b9a2ff'], [-0.22, 0.05, 0.68, 0.35, '#ff9fe0'], [0.02, -0.2, 0.5, 0.1, '#7de3ff']] as const) {
      k.cyl(0.13, 0.11, h * 0.7, c, [x, h * 0.35, z], [0, 0, r], 6);
      k.cone(0.13, h * 0.32, c, [x - Math.sin(r) * h * 0.5, h * 0.35 + Math.cos(r) * h * 0.5, z], [0, 0, r], 6);
    }
  },
  alien(k) {
    const c = '#7be05a';
    k.ball(0.28, c, [0, 0.3, 0], [1, 1.05, 0.9]);
    k.ball(0.36, c, [0, 0.78, 0.02], [1.15, 0.95, 1]);
    k.ball(0.15, '#ffffff', [0, 0.84, 0.32], [1.1, 1.2, 0.6]);
    k.ball(0.08, '#2b2140', [0, 0.84, 0.4], [1, 1.2, 0.6]);
    k.ball(0.025, '#ffffff', [0.03, 0.89, 0.46]);
    k.smile(0.64, 0.34, 0.1);
    for (const s of [-1, 1]) {
      k.tube([[s * 0.15, 1.05, 0], [s * 0.25, 1.25, 0], [s * 0.3, 1.36, 0]], 0.03, c, 6);
      k.ball(0.07, '#ffe066', [s * 0.3, 1.4, 0]);
      k.ball(0.09, c, [s * 0.32, 0.36, 0.08], [1, 1.5, 0.8], [0, 0, s * 0.5]);
      k.ball(0.11, c, [s * 0.14, 0.06, 0.07], [1, 0.6, 1.3]);
    }
  },
  asteroid(k) {
    k.add(new THREE.IcosahedronGeometry(0.48, 1), '#b08968', [0, 0.48, 0], [1.1, 0.9, 1]);
    for (const [x, y, z, r] of [[0.25, 0.7, 0.32, 0.12], [-0.3, 0.5, 0.35, 0.1], [0.05, 0.3, 0.46, 0.08], [0, 0.9, -0.1, 0.13]] as const) k.ball(r, '#8a674a', [x, y, z], [1, 1, 0.5]);
    k.eyes(0.1, 0.56, 0.45, 0.05);
  },
  satellite(k) {
    k.box(0.36, 0.42, 0.36, '#e6e9f2', [0, 0.5, 0]);
    k.box(0.38, 0.1, 0.38, '#ffb84d', [0, 0.5, 0]);
    for (const s of [-1, 1]) {
      k.cyl(0.025, 0.025, 0.2, '#9aa5b1', [s * 0.27, 0.5, 0], [0, 0, Math.PI / 2]);
      k.box(0.5, 0.36, 0.03, '#4a78e8', [s * 0.62, 0.5, 0]);
      for (let i = -1; i <= 1; i++) k.box(0.015, 0.37, 0.04, '#cfe0ff', [s * 0.62 + i * 0.16, 0.5, 0]);
    }
    k.cone(0.2, 0.14, '#ffffff', [0, 0.82, 0], [Math.PI, 0, 0], 12);
    k.cyl(0.015, 0.015, 0.2, '#9aa5b1', [0, 0.9, 0]);
    k.ball(0.04, '#ff5a5a', [0, 1.01, 0]);
    k.eyes(0.08, 0.6, 0.18, 0.045);
  },
  planet(k) {
    k.ball(0.5, '#4aa8ff', [0, 0.5, 0], 1, [0, 0, 0], 18);
    for (const [a, y, r] of [[0.2, 0.62, 0.2], [1.9, 0.4, 0.24], [3.3, 0.66, 0.2], [4.7, 0.42, 0.22], [2.6, 0.82, 0.15]] as const) {
      const d = Math.sqrt(Math.max(0, 0.25 - (y - 0.5) ** 2)) * 0.9;
      k.ball(r, '#62d07a', [Math.sin(a) * d, y, Math.cos(a) * d], [1, 0.8, 0.8]);
    }
    k.eyes(0.13, 0.5, 0.49, 0.06);
    k.smile(0.38, 0.49, 0.09);
  },
  ringed(k) {
    k.ball(0.4, '#ffb45c', [0, 0.5, 0], 1, [0, 0, 0], 18);
    k.torus(0.395, 0.03, '#ff8f6b', [0, 0.58, 0], [Math.PI / 2, 0, 0]);
    k.add(new THREE.TorusGeometry(0.64, 0.07, 6, 32), '#ffe9b8', [0, 0.5, 0], [1, 1, 0.3], [Math.PI / 2 - 0.35, 0.2, 0]);
    k.eyes(0.11, 0.62, 0.36, 0.05);
    k.smile(0.5, 0.41, 0.07);
  },
  station(k) {
    k.cyl(0.26, 0.26, 0.7, '#eef1f8', [0, 0.6, 0], [0, 0, 0], 14);
    k.ball(0.26, '#8ed8ff', [0, 0.95, 0], [1, 0.8, 1]);
    k.torus(0.72, 0.09, '#eef1f8', [0, 0.55, 0], [Math.PI / 2, 0, 0], TAU, 28);
    ring(4, (a) => k.cyl(0.04, 0.04, 0.5, '#b8c2d6', [Math.cos(a) * 0.46, 0.55, Math.sin(a) * 0.46], [0, 0, 0]).quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), 0, Math.sin(a))));
    ring(10, (a, i) => k.ball(0.05, i % 2 ? '#ffe066' : '#ff8fc7', [Math.cos(a) * 0.8, 0.57, Math.sin(a) * 0.8]));
    k.cone(0.18, 0.2, '#ff8a5c', [0, 0.17, 0], [0, 0, 0], 12);
  },
  cheesemoon(k) {
    k.ball(0.62, '#ffd65c', [0, 0.62, 0], 1, [0, 0, 0], 22);
    for (const [a, y, r] of [[0.9, 0.9, 0.15], [-0.9, 0.42, 0.13], [2.2, 0.6, 0.17], [3.4, 0.95, 0.13], [4.3, 0.4, 0.15], [0.4, 0.22, 0.1], [-0.55, 1.05, 0.09]] as const) {
      const d = Math.sqrt(Math.max(0, 0.384 - (y - 0.62) ** 2)) * 0.95;
      k.ball(r, '#e8b23a', [Math.sin(a) * d, y, Math.cos(a) * d], [1, 1, 0.55], [0, a, 0]);
    }
    k.eyes(0.17, 0.72, 0.58, 0.085);
    k.blush(0.32, 0.56, 0.52, 0.07);
    k.smile(0.52, 0.62, 0.13);
  },
  /* ── The sky: big things, seen from close, with more details ── */
  balloon(k) {
    const c = ['#ff5a6e', '#ffd23f', '#ffffff', '#4dabf7'];
    for (let i = 0; i < 12; i++) k.add(new THREE.SphereGeometry(0.36, 5, 22, (i / 12) * TAU, TAU / 12), c[i % 4], [0, 0.64, 0], [1, 1.08, 1]);
    k.cyl(0.2, 0.085, 0.16, '#ff8a5c', [0, 0.24, 0], [0, 0, 0], 20);
    ring(4, (a) => k.cyl(0.006, 0.006, 0.17, '#8a5a3b', [Math.cos(a + 0.8) * 0.075, 0.13, Math.sin(a + 0.8) * 0.075]));
    k.box(0.17, 0.11, 0.17, '#c98346', [0, 0.05, 0]);
    k.torus(0.1, 0.014, '#8a5a3b', [0, 0.105, 0], [Math.PI / 2, 0, 0], TAU, 20);
    k.eyes(0.11, 0.7, 0.35, 0.04);
    k.smile(0.6, 0.365, 0.07);
    k.blush(0.19, 0.6, 0.33, 0.035);
  },
  sheepcloud(k) {
    for (const [x, y, z, r] of [[0, 0.36, 0, 0.3], [0.3, 0.32, 0, 0.24], [-0.3, 0.32, 0, 0.25], [0.14, 0.52, 0, 0.22], [-0.16, 0.5, 0.02, 0.23], [0.48, 0.26, 0, 0.16], [-0.5, 0.26, 0, 0.17], [0, 0.26, 0.2, 0.2], [0.24, 0.24, 0.16, 0.17], [-0.24, 0.24, 0.16, 0.17]] as const) k.ball(r, '#ffffff', [x, y, z]);
    k.ball(0.15, '#5b4a78', [0, 0.36, 0.36], [1, 1.15, 0.8]);
    k.ball(0.1, '#ffffff', [0, 0.5, 0.36]);
    for (const s of [-1, 1]) k.ball(0.055, '#5b4a78', [s * 0.17, 0.4, 0.34], [1.5, 0.7, 0.7], [0, 0, -s * 0.4]);
    for (const s of [-1, 1]) k.ball(0.036, '#ffffff', [s * 0.06, 0.39, 0.47]);
    k.eyes(0.06, 0.39, 0.495, 0.02);
    k.smile(0.31, 0.48, 0.03, '#ffb3c7');
  },
  islet(k) {
    islandBase(k, '#7ed957', '#5cbf45', '#a9764a', '#7d5a48');
    treeAt(k, -0.2, 0.42, -0.08, 0.26);
    treeAt(k, 0.24, 0.42, -0.16, 0.2);
    k.box(0.16, 0.13, 0.14, '#fff3e0', [0.07, 0.48, 0.05]);
    k.cone(0.15, 0.12, '#ff6f61', [0.07, 0.6, 0.05], [0, Math.PI / 4, 0], 4);
    k.box(0.035, 0.065, 0.01, '#8a5a3b', [0.07, 0.45, 0.123]);
    for (const s of [-1, 1]) k.box(0.03, 0.03, 0.01, '#fff3b0', [0.07 + s * 0.048, 0.5, 0.123]);
    // A brook that falls over the edge.
    k.add(new THREE.PlaneGeometry(0.09, 0.3).rotateX(-Math.PI / 2), '#7fe3f7', [-0.14, 0.424, 0.24]);
    k.box(0.09, 0.3, 0.02, '#9fefff', [-0.14, 0.28, 0.4]);
    ring(7, (a, i) => k.ball(0.016, ['#ff8fc7', '#ffe066', '#ffffff'][i % 3], [Math.cos(a) * 0.32, 0.43, Math.sin(a) * 0.3]));
  },
  rainbow(k) {
    ['#ff5a6e', '#ff9d3d', '#ffe066', '#69db7c', '#4dabf7', '#9a7bff'].forEach((c, i) => k.add(new THREE.TorusGeometry(0.52 - i * 0.05, 0.027, 12, 56, Math.PI), c, [0, 0.12, 0], [1, 1, 2]));
    for (const s of [-1, 1]) for (const [x, y, z, r] of [[0, 0.1, 0, 0.13], [0.12, 0.08, 0.02, 0.1], [-0.12, 0.08, 0, 0.1], [0, 0.07, 0.1, 0.1], [0.03, 0.18, 0, 0.08]] as const) k.ball(r, '#ffffff', [s * 0.4 + x, y, z]);
    for (const s of [-1, 1]) for (const e of [-1, 1]) k.ball(0.018, '#2b2140', [s * 0.4 + e * 0.045, 0.1, 0.195]);
  },
  skycastle(k) {
    for (const [x, y, z, r] of [[0, 0.08, 0, 0.26], [0.3, 0.07, 0.02, 0.2], [-0.3, 0.07, 0, 0.21], [0.12, 0.05, 0.26, 0.17], [-0.14, 0.05, 0.27, 0.17], [0.46, 0.05, 0, 0.13], [-0.47, 0.05, 0, 0.13], [0, 0.06, -0.26, 0.2]] as const) k.ball(r, '#ffffff', [x, y, z], [1, 0.62, 1]);
    const wall = '#fff0f6';
    k.box(0.46, 0.22, 0.34, wall, [0, 0.3, 0]);
    k.box(0.24, 0.26, 0.2, wall, [0, 0.5, -0.02]);
    const tower = (x: number, z: number, h: number, r: number, roof: string) => {
      k.cyl(r, r * 1.08, h, wall, [x, 0.2 + h / 2, z], [0, 0, 0], 18);
      k.torus(r * 1.08, 0.012, '#ffc2dd', [x, 0.2 + h, z], [Math.PI / 2, 0, 0], TAU, 22);
      k.cone(r * 1.35, r * 2.9, roof, [x, 0.2 + h + r * 1.42, z], [0, 0, 0], 20);
      k.ball(0.014, '#ffd23f', [x, 0.2 + h + r * 2.95, z]);
      k.cyl(0.003, 0.003, 0.07, '#8a5a3b', [x, 0.2 + h + r * 2.95 + 0.03, z]);
      k.box(0.05, 0.026, 0.004, '#ffd23f', [x + 0.026, 0.2 + h + r * 2.95 + 0.055, z]);
      for (let i = 0; i < 2; i++) k.ball(r * 0.24, '#fff3b0', [x, 0.2 + h * (0.4 + i * 0.32), z + r * 0.98], [0.8, 1.5, 0.3]);
    };
    tower(-0.25, 0.15, 0.34, 0.062, '#ff7ab8');
    tower(0.25, 0.15, 0.34, 0.062, '#9a7bff');
    tower(-0.25, -0.15, 0.44, 0.066, '#9a7bff');
    tower(0.25, -0.15, 0.44, 0.066, '#ff7ab8');
    tower(0, -0.03, 0.62, 0.082, '#5b8def');
    k.box(0.11, 0.14, 0.02, '#a9764a', [0, 0.27, 0.172]);
    k.ball(0.055, '#a9764a', [0, 0.34, 0.172], [1, 1, 0.2]);
    ring(6, (a, i) => i !== 1 && k.box(0.035, 0.05, 0.012, '#fff3b0', [-0.16 + i * 0.064, 0.36, 0.172]));
    k.eyes(0.055, 0.53, 0.085, 0.022);
    k.smile(0.48, 0.085, 0.032);
  },
  helicopter(k) {
    k.ball(0.25, '#ffb02e', [0, 0.32, 0.08], [0.9, 0.9, 1.15]);
    k.ball(0.2, '#bfe9ff', [0, 0.35, 0.21], [0.92, 0.85, 0.95]);
    k.cyl(0.045, 0.085, 0.46, '#ffb02e', [0, 0.36, -0.36], [Math.PI / 2 + 0.06, 0, 0], 16);
    k.box(0.03, 0.17, 0.1, '#ff5a6e', [0, 0.45, -0.58], [-0.3, 0, 0]);
    k.cyl(0.02, 0.02, 0.14, '#5b6b85', [0, 0.58, 0.05]);
    k.ball(0.035, '#5b6b85', [0, 0.65, 0.05]);
    for (const a of [0.4, 0.4 + Math.PI / 2]) k.box(1.0, 0.012, 0.055, '#e6ecf5', [0, 0.655, 0.05], [0, a, 0]);
    for (const s of [-1, 1]) {
      k.tube([[s * 0.17, 0.06, -0.2], [s * 0.17, 0.04, 0.1], [s * 0.17, 0.05, 0.3], [s * 0.17, 0.1, 0.36]], 0.016, '#5b6b85', 14);
      k.cyl(0.012, 0.012, 0.14, '#5b6b85', [s * 0.15, 0.11, 0.02], [0, 0, s * 0.3]);
      k.cyl(0.012, 0.012, 0.14, '#5b6b85', [s * 0.15, 0.11, 0.17], [0, 0, s * 0.3]);
    }
    k.smile(0.2, 0.345, 0.05);
    k.eyes(0.075, 0.38, 0.385, 0.028);
  },
  ferris(k) {
    const c = ['#ff5a6e', '#ffd23f', '#4dabf7', '#69db7c', '#b197fc', '#ff9d3d'];
    for (const z of [-0.06, 0.06]) {
      k.torus(0.4, 0.013, '#ffffff', [0, 0.52, z], [0, 0, 0], TAU, 64);
      k.torus(0.3, 0.008, '#ffc2dd', [0, 0.52, z], [0, 0, 0], TAU, 48);
      for (let i = 0; i < 6; i++) k.box(0.8, 0.01, 0.008, '#ffffff', [0, 0.52, z], [0, 0, (i / 6) * Math.PI]);
      for (const s of [-1, 1]) k.cyl(0.016, 0.02, 0.56, '#7c8bb0', [s * 0.12, 0.26, z * 1.7], [0, 0, s * 0.45], 10);
    }
    k.cyl(0.05, 0.05, 0.22, '#ffd23f', [0, 0.52, 0], [Math.PI / 2, 0, 0], 20);
    ring(12, (a, i) => {
      const [x, y] = [Math.cos(a) * 0.4, 0.52 + Math.sin(a) * 0.4];
      k.cyl(0.05, 0.036, 0.06, c[i % 6], [x, y - 0.055, 0], [0, 0, 0], 14);
      k.cone(0.06, 0.035, c[(i + 3) % 6], [x, y + 0.01, 0], [0, 0, 0], 14);
      k.ball(0.014, '#fff3b0', [x, y, 0.075]);
    });
    k.box(0.5, 0.05, 0.3, '#8edb74', [0, 0.025, 0]);
    k.box(0.12, 0.1, 0.09, '#ff7ab8', [0.02, 0.09, 0.14]);
    k.cone(0.09, 0.06, '#ffffff', [0.02, 0.17, 0.14], [0, Math.PI / 4, 0], 4);
  },
  stadium(k) {
    k.add(new THREE.CylinderGeometry(0.5, 0.4, 0.2, 48, 1, true), '#e6ecf5', [0, 0.13, 0], [1, 1, 0.8]);
    [['#ff5a6e', 0.47], ['#ffd23f', 0.42], ['#4dabf7', 0.37], ['#ff9d3d', 0.32]].forEach(([c, r], i) => k.add(new THREE.TorusGeometry(r as number, 0.026, 10, 48).rotateX(Math.PI / 2), c as string, [0, 0.21 - i * 0.035, 0], [1, 1, 0.8]));
    k.cyl(0.32, 0.32, 0.02, '#5cbf45', [0, 0.09, 0], [0, 0, 0], 40).scale.set(1, 1, 0.8);
    for (let i = -2; i <= 2; i++) k.box(0.05, 0.004, 0.3, '#7ed957', [i * 0.1, 0.103, 0]);
    k.torus(0.06, 0.004, '#ffffff', [0, 0.106, 0], [Math.PI / 2, 0, 0], TAU, 24);
    ring(4, (a) => {
      const [x, z] = [Math.cos(a + 0.78) * 0.5, Math.sin(a + 0.78) * 0.4];
      k.cyl(0.01, 0.014, 0.4, '#7c8bb0', [x, 0.28, z]);
      k.box(0.11, 0.06, 0.02, '#fff3b0', [x * 0.98, 0.49, z * 0.98], [0, -a - 0.78 + Math.PI / 2, 0]);
    });
    ring(10, (a, i) => k.box(0.05, 0.05, 0.02, i % 2 ? '#8ed8ff' : '#fff3b0', [Math.cos(a) * 0.45, 0.13, Math.sin(a) * 0.36], [0, -a + Math.PI / 2, 0]));
  },
  skytown(k) {
    islandBase(k, '#d8e2ee', '#b4c2d4', '#8b97b5', '#5f6a8f');
    const c = ['#ffc078', '#8ed8ff', '#ffa8c5', '#b9f0c0', '#ffe28a', '#c5b3ff'];
    const place: [number, number, number, number][] = [[0, -0.05, 0.13, 0.46], [-0.17, 0.02, 0.11, 0.3], [0.17, 0, 0.11, 0.34], [-0.3, -0.08, 0.1, 0.2], [0.31, -0.06, 0.1, 0.22], [-0.09, 0.17, 0.1, 0.17], [0.11, 0.18, 0.1, 0.14], [0.02, -0.22, 0.12, 0.28], [-0.22, -0.22, 0.09, 0.16], [0.22, -0.22, 0.09, 0.18]];
    place.forEach(([x, z, w, h], i) => {
      k.box(w, h, w, c[i % 6], [x, 0.42 + h / 2, z]);
      k.box(w * 1.1, 0.014, w * 1.1, '#ffffff', [x, 0.425 + h, z]);
      for (let y = 0; y < Math.floor(h / 0.055); y++) for (const q of [-1, 0, 1]) if ((i + y + q) % 4) k.box(w * 0.18, 0.026, 0.004, '#fff3b0', [x + q * w * 0.28, 0.455 + y * 0.055, z + w / 2 + 0.002]);
    });
    k.cone(0.05, 0.14, '#5b8def', [0, 0.96, -0.05], [0, 0, 0], 16);
    k.ball(0.018, '#ff5a6e', [0, 1.04, -0.05]);
    treeAt(k, -0.3, 0.42, 0.16, 0.12);
    treeAt(k, 0.3, 0.42, 0.17, 0.12);
    k.eyes(0.033, 0.72, 0.022, 0.016);
    k.smile(0.68, 0.02, 0.022);
  },
  liner(k) {
    const hull = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.4, 0), new THREE.Vector2(0.56, 0.2), new THREE.Vector2(-0.53, 0.2)]);
    k.add(new THREE.ExtrudeGeometry(hull, { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.05, bevelSegments: 4 }).translate(0, 0, -0.1).rotateY(-Math.PI / 2), '#33509c', [0, 0.03, 0]);
    k.box(0.27, 0.03, 0.98, '#ff5a6e', [0, 0.05, 0]);
    k.box(0.25, 0.09, 0.74, '#ffffff', [0, 0.29, -0.06]);
    k.box(0.21, 0.08, 0.56, '#ffffff', [0, 0.37, -0.08]);
    k.box(0.16, 0.07, 0.34, '#ffffff', [0, 0.45, -0.02]);
    for (const [z, y] of [[-0.24, 0.52], [-0.08, 0.55]] as const) {
      k.cyl(0.045, 0.05, 0.16, '#ff5a6e', [0, y, z], [-0.12, 0, 0], 18);
      k.cyl(0.047, 0.047, 0.035, '#33405c', [0, y + 0.08, z - 0.01], [-0.12, 0, 0], 18);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 9; i++) k.box(0.004, 0.032, 0.045, '#fff3b0', [s * 0.127, 0.29, -0.38 + i * 0.08]);
      for (let i = 0; i < 7; i++) k.box(0.004, 0.03, 0.045, '#8ed8ff', [s * 0.107, 0.37, -0.32 + i * 0.08]);
      for (let i = 0; i < 6; i++) k.ball(0.018, '#ffffff', [s * 0.152, 0.16, -0.34 + i * 0.12], [0.3, 1, 1]);
    }
    k.eyes(0.06, 0.21, 0.52, 0.026);
    k.smile(0.14, 0.51, 0.045, '#ffffff');
  },
  octopus(k) {
    const c = '#ff7a9e';
    k.ball(0.3, c, [0, 0.58, 0], [1, 1.12, 1]);
    k.ball(0.25, c, [0, 0.36, 0.02], [1.1, 0.75, 1.05]);
    ring(8, (a, i) => {
      const [x, z] = [Math.cos(a + 0.2), Math.sin(a + 0.2)];
      k.tube([[x * 0.18, 0.3, z * 0.18], [x * 0.34, 0.12, z * 0.34], [x * 0.48, 0.06, z * 0.48], [x * (0.56 + (i % 2) * 0.05), 0.18 + (i % 3) * 0.05, z * 0.56]], 0.052, c, 16);
      k.ball(0.053, c, [x * (0.56 + (i % 2) * 0.05), 0.18 + (i % 3) * 0.05, z * 0.56]);
      for (const q of [0.38, 0.47]) k.ball(0.02, '#ffd0de', [x * q, 0.14 - q * 0.1, z * q]);
    });
    for (const [x, y, z] of [[0.16, 0.78, 0.12], [-0.12, 0.82, 0.1], [0.02, 0.88, -0.02], [-0.22, 0.68, 0.06]] as const) k.ball(0.03, '#ffb3c7', [x, y, z]);
    for (const s of [-1, 1]) k.ball(0.075, '#ffffff', [s * 0.11, 0.55, 0.25], [1, 1.15, 0.6]);
    k.eyes(0.11, 0.55, 0.3, 0.04);
    k.smile(0.43, 0.295, 0.06);
    k.blush(0.2, 0.46, 0.25, 0.035);
  },
  treasure(k) {
    islandBase(k, '#ffe3a3', '#f3c877', '#dba96a', '#b98456');
    for (const [x, z, h, l] of [[-0.18, -0.08, 0.34, 0.1], [0.06, -0.2, 0.28, -0.08]] as const) {
      k.tube([[x, 0.42, z], [x + l * 0.4, 0.42 + h * 0.5, z], [x + l, 0.42 + h, z]], 0.02, '#b98450', 10);
      ring(7, (a) => {
        k.tube([[x + l, 0.42 + h, z], [x + l + Math.cos(a) * 0.09, 0.45 + h, z + Math.sin(a) * 0.09], [x + l + Math.cos(a) * 0.17, 0.39 + h, z + Math.sin(a) * 0.17]], 0.014, '#3fbf6a', 8);
        k.ball(0.045, '#57d07f', [x + l + Math.cos(a) * 0.11, 0.435 + h, z + Math.sin(a) * 0.11], [1.5, 0.2, 0.7], [0, -a, 0]);
      });
    }
    k.box(0.17, 0.085, 0.11, '#a9643a', [0.12, 0.465, 0.12]);
    k.add(new THREE.CylinderGeometry(0.055, 0.055, 0.17, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), '#8a4d2b', [0.12, 0.52, 0.08], 1, [-0.9, 0, 0]);
    for (const x of [0.06, 0.18]) k.box(0.014, 0.09, 0.114, '#ffd23f', [x, 0.465, 0.12]);
    ring(9, (a, i) => k.ball(0.018, i % 3 ? '#ffd23f' : ['#ff5a6e', '#4dabf7', '#69db7c'][i / 3], [0.12 + Math.cos(a) * 0.055, 0.515, 0.12 + Math.sin(a) * 0.03]));
    for (const r of [0.78, -0.78]) k.box(0.11, 0.004, 0.022, '#ff5a6e', [-0.1, 0.424, 0.22], [0, r, 0]);
  },
  reef(k) {
    k.ball(0.45, '#5b7fd0', [0, 0.08, 0], [1.05, 0.38, 0.95]);
    const c = ['#ff7a9e', '#ff9d3d', '#b197fc', '#ffe066', '#ff5a6e', '#4fd6c0'];
    ring(11, (a, i) => {
      const [x, z] = [Math.cos(a) * (0.1 + (i % 3) * 0.12), Math.sin(a) * (0.1 + (i % 3) * 0.11)];
      const col = c[i % 6];
      const h = 0.2 + ((i * 7) % 5) * 0.05;
      if (i % 3 === 0) for (const s of [-1, 0, 1]) k.tube([[x, 0.18, z], [x + s * 0.05, 0.2 + h * 0.6, z], [x + s * 0.1, 0.2 + h, z + s * 0.03]], 0.026, col, 10);
      else if (i % 3 === 1) k.ball(0.1, col, [x, 0.25, z], [1, 0.85, 1]);
      else {
        k.cyl(0.02, 0.03, h, col, [x, 0.2 + h / 2, z]);
        k.ball(0.09, col, [x, 0.22 + h, z], [1, 0.4, 1]);
      }
    });
    for (const [x, y, z, col] of [[0.3, 0.55, 0.16, '#ffb02e'], [-0.28, 0.62, 0.1, '#4dabf7'], [0.05, 0.68, -0.12, '#ff7ab8']] as const) {
      k.ball(0.055, col, [x, y, z], [1.4, 1, 0.7]);
      k.cone(0.045, 0.06, col, [x - 0.09, y, z], [0, 0, -Math.PI / 2], 10);
      k.ball(0.012, '#2b2140', [x + 0.045, y + 0.012, z + 0.035]);
    }
    k.ball(0.09, '#fff6e6', [0.24, 0.22, 0.3], [1, 0.7, 1]);
    k.ball(0.03, '#ffffff', [0.24, 0.27, 0.34]);
  },
  pirate(k) {
    const wood = '#a5683c';
    const hull = new THREE.Shape([new THREE.Vector2(-0.36, 0.02), new THREE.Vector2(0.24, 0), new THREE.Vector2(0.46, 0.22), new THREE.Vector2(0.3, 0.2), new THREE.Vector2(-0.2, 0.2), new THREE.Vector2(-0.26, 0.3), new THREE.Vector2(-0.44, 0.32)]);
    k.add(new THREE.ExtrudeGeometry(hull, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.06, bevelSegments: 5 }).translate(0, 0, -0.08).rotateY(-Math.PI / 2), wood, [0, 0.03, 0]);
    for (const y of [0.1, 0.17]) k.box(0.285, 0.012, 0.66, '#c98a52', [0, y, -0.03]);
    k.box(0.29, 0.02, 0.2, '#ffd23f', [0, 0.35, -0.35]);
    k.box(0.21, 0.09, 0.02, '#fff3b0', [0, 0.26, -0.475]);
    for (const [z, h] of [[-0.2, 0.56], [0.06, 0.68], [0.28, 0.48]] as const) {
      k.cyl(0.013, 0.017, h, '#7a4a2b', [0, 0.2 + h / 2, z], [0, 0, 0], 12);
      for (const [q, w] of [[0.44, 0.36], [0.8, 0.25]] as const) {
        k.add(new THREE.CylinderGeometry(0.34, 0.34, w, 14, 1, true, -0.45, 0.9).rotateZ(Math.PI / 2).translate(0, 0, -0.3), q < 0.5 && z === 0.06 ? '#2f2a44' : '#fff6e6', [0, 0.2 + h * q, z + 0.02], [1, h * 0.95, 1]);
        k.cyl(0.008, 0.008, w * 1.08, '#7a4a2b', [0, 0.2 + h * q + h * 0.15, z + 0.005], [0, 0, Math.PI / 2]);
      }
    }
    // A smiling flag: a friendly pirate.
    k.ball(0.06, '#ffffff', [0, 0.51, 0.115], [1, 0.95, 0.15]);
    k.eyes(0.022, 0.52, 0.122, 0.012);
    k.smile(0.495, 0.125, 0.022);
    k.box(0.1, 0.06, 0.005, '#ff5a6e', [0.05, 0.91, 0.06]);
    k.cyl(0.05, 0.04, 0.05, wood, [0, 0.74, 0.06], [0, 0, 0], 16);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      k.cyl(0.022, 0.026, 0.07, '#33405c', [s * 0.155, 0.135, -0.22 + i * 0.13], [0, 0, Math.PI / 2], 14);
      k.box(0.006, 0.055, 0.055, '#ffd23f', [s * 0.143, 0.135, -0.22 + i * 0.13]);
    }
    k.cyl(0.01, 0.016, 0.24, '#7a4a2b', [0, 0.31, 0.5], [1.15, 0, 0]);
    k.ball(0.026, '#ffd23f', [0, 0.24, 0.45]);
  },
  sleigh(k) {
    k.box(0.32, 0.18, 0.5, '#e2453c', [0, 0.24, -0.2]);
    k.box(0.34, 0.26, 0.06, '#e2453c', [0, 0.36, -0.44], [-0.2, 0, 0]);
    k.box(0.35, 0.025, 0.54, '#ffd23f', [0, 0.335, -0.2]);
    for (const s of [-1, 1]) {
      k.tube([[s * 0.15, 0.04, -0.46], [s * 0.15, 0.04, 0.02], [s * 0.15, 0.1, 0.14], [s * 0.15, 0.24, 0.13], [s * 0.15, 0.24, 0.06]], 0.017, '#ffd23f', 20);
      for (const z of [-0.36, -0.08]) k.cyl(0.012, 0.012, 0.12, '#ffd23f', [s * 0.15, 0.1, z]);
      k.tube([[s * 0.12, 0.3, 0.05], [s * 0.1, 0.32, 0.2], [s * 0.08, 0.3, 0.32]], 0.008, '#8a5a3b', 10);
    }
    [['#7c5cff', -0.08, 0.4, -0.24], ['#69db7c', 0.07, 0.4, -0.3], ['#4dabf7', 0, 0.5, -0.28], ['#ff8fc7', 0.05, 0.39, -0.1]].forEach(([c, x, y, z]) => {
      k.box(0.13, 0.12, 0.13, c as string, [x as number, y as number, z as number]);
      k.box(0.135, 0.125, 0.026, '#ffe066', [x as number, y as number, z as number]);
    });
    // The reindeer that pulls it.
    k.ball(0.1, '#b57a48', [0, 0.28, 0.42], [0.85, 0.85, 1.35]);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.cyl(0.018, 0.014, 0.17, '#8a5a35', [x * 0.05, 0.14, 0.42 + z * 0.08], [z * 0.5, 0, 0]);
    k.cyl(0.035, 0.05, 0.13, '#b57a48', [0, 0.38, 0.54], [0.5, 0, 0]);
    k.ball(0.068, '#b57a48', [0, 0.46, 0.59], [0.9, 0.9, 1.2]);
    k.ball(0.028, '#ff4d4d', [0, 0.45, 0.68]);
    k.eyes(0.036, 0.48, 0.645, 0.014);
    for (const s of [-1, 1]) k.tube([[s * 0.025, 0.51, 0.57], [s * 0.06, 0.58, 0.56], [s * 0.11, 0.65, 0.58]], 0.009, '#e8c9a0', 8);
  },
  snowcloud(k) {
    for (const [x, y, z, r] of [[0, 0.55, 0, 0.28], [0.28, 0.5, 0, 0.22], [-0.28, 0.5, 0, 0.23], [0.12, 0.7, 0, 0.2], [-0.14, 0.68, 0, 0.2], [0.44, 0.45, 0, 0.14], [-0.45, 0.45, 0, 0.14], [0, 0.46, 0.17, 0.18]] as const) k.ball(r, '#dfeaff', [x, y, z]);
    ring(9, (a, i) => {
      const [x, y, z] = [-0.36 + i * 0.09, 0.1 + ((i * 5) % 4) * 0.055, Math.sin(a) * 0.12];
      for (let q = 0; q < 3; q++) k.box(0.075, 0.011, 0.011, '#ffffff', [x, y, z], [0, 0, (q / 3) * Math.PI]);
    });
    k.eyes(0.08, 0.55, 0.32, 0.034);
    k.smile(0.45, 0.34, 0.05);
    k.blush(0.16, 0.47, 0.31, 0.03);
  },
  iceberg(k) {
    k.add(new THREE.IcosahedronGeometry(0.36, 1), '#bfe6ff', [0, 0.3, 0], [1.25, 0.9, 1]);
    k.add(new THREE.ConeGeometry(0.24, 0.55, 7), '#dff4ff', [-0.12, 0.62, -0.04], 1, [0, 0.4, 0.08]);
    k.add(new THREE.ConeGeometry(0.17, 0.4, 6), '#cdebff', [0.17, 0.54, 0.02], 1, [0, 0, -0.12]);
    k.add(new THREE.CylinderGeometry(0.44, 0.38, 0.09, 9), '#eefaff', [0, 0.12, 0], [1.1, 1, 0.95]);
    for (const [x, z, s] of [[0.24, 0.3, 1], [0.12, 0.35, 0.8], [-0.26, 0.3, 0.9]] as const) {
      k.ball(0.055 * s, '#2b2f55', [x, 0.22, z], [0.9, 1.35, 0.85]);
      k.ball(0.04 * s, '#ffffff', [x, 0.21, z + 0.022 * s], [0.85, 1.3, 0.7]);
      k.cone(0.012, 0.03, '#ff9d3d', [x, 0.255, z + 0.055 * s], [Math.PI / 2, 0, 0], 8);
    }
    k.eyes(0.09, 0.4, 0.335, 0.036);
    k.smile(0.3, 0.362, 0.055);
  },
  icecastle(k) {
    for (const [x, z, r] of [[0, 0, 0.42], [0.28, 0.12, 0.22], [-0.28, 0.1, 0.24], [0, 0.26, 0.22]] as const) k.ball(r, '#eefaff', [x, 0.06, z], [1, 0.34, 1]);
    const wall = '#a9dcff';
    k.box(0.42, 0.24, 0.3, wall, [0, 0.28, 0]);
    const spire = (x: number, z: number, h: number, r: number) => {
      k.cyl(r, r * 1.15, h, '#c9ebff', [x, 0.16 + h / 2, z], [0, 0.3, 0], 6);
      k.cone(r * 1.35, r * 4.4, '#7fb8ff', [x, 0.16 + h + r * 2.15, z], [0, 0.3, 0], 6);
      k.ball(0.016, '#ffffff', [x, 0.16 + h + r * 4.4, z]);
      for (let i = 0; i < 2; i++) k.box(r * 0.5, 0.05, 0.01, '#fff3b0', [x, 0.16 + h * (0.45 + i * 0.3), z + r * 0.98]);
    };
    spire(-0.23, 0.12, 0.34, 0.055);
    spire(0.23, 0.12, 0.34, 0.055);
    spire(-0.21, -0.14, 0.44, 0.055);
    spire(0.21, -0.14, 0.44, 0.055);
    spire(0, -0.04, 0.54, 0.075);
    k.box(0.1, 0.13, 0.014, '#5b8def', [0, 0.225, 0.153]);
    for (const s of [-1, 1]) k.box(0.05, 0.05, 0.01, '#fff3b0', [s * 0.12, 0.31, 0.153]);
    ring(8, (a) => k.add(new THREE.ConeGeometry(0.03, 0.16, 5), '#dff4ff', [Math.cos(a) * 0.4, 0.17, Math.sin(a) * 0.36], 1, [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4]));
    k.eyes(0.04, 0.52, 0.045, 0.017);
    k.smile(0.475, 0.045, 0.024);
  },
  comet(k) {
    k.ball(0.22, '#ffe066', [0, 0.5, 0.25]);
    ring(5, (a, i) => k.cone(0.075, 0.18, '#ffc414', [Math.cos(a + 0.3) * 0.22, 0.5 + Math.sin(a + 0.3) * 0.22, 0.25], [0, 0, a + 0.3 - Math.PI / 2], 10 + (i % 2)));
    ['#ff7ab8', '#ffb02e', '#6fd3ff', '#b197fc', '#ffffff'].forEach((c, i) => {
      const y = 0.5 + (i - 2) * 0.075;
      k.tube([[0, y, 0.12], [0.02 * (i - 2), y + 0.01, -0.12], [0.05 * (i - 2), y + (i - 2) * 0.05, -0.42 - (i % 2) * 0.1]], 0.036 - (i % 2) * 0.008, c, 16);
      k.ball(0.037 - (i % 2) * 0.008, c, [0.05 * (i - 2), y + (i - 2) * 0.05, -0.42 - (i % 2) * 0.1], 1, [0, 0, 0], 12);
    });
    k.eyes(0.075, 0.54, 0.45, 0.03);
    k.smile(0.45, 0.465, 0.05);
    k.blush(0.14, 0.46, 0.43, 0.026);
  },
  mothership(k) {
    k.add(new THREE.LatheGeometry(new THREE.SplineCurve([[0.02, 0.2], [0.24, 0.22], [0.5, 0.34], [0.5, 0.38], [0.3, 0.46], [0.2, 0.48]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(24), 48), '#9a7bff');
    k.torus(0.5, 0.036, '#ff7ab8', [0, 0.36, 0], [Math.PI / 2, 0, 0], TAU, 56);
    k.ball(0.21, '#9fe8ff', [0, 0.48, 0], [1, 0.9, 1]);
    ring(14, (a, i) => k.ball(0.028, i % 2 ? '#fff3b0' : '#ffffff', [Math.cos(a) * 0.52, 0.36, Math.sin(a) * 0.52]));
    ring(8, (a) => k.ball(0.036, '#fff3b0', [Math.cos(a) * 0.36, 0.44, Math.sin(a) * 0.36], [1, 0.6, 1]));
    for (const s of [-1, 0, 1]) {
      k.ball(0.06, '#7be05a', [s * 0.1, 0.55 - Math.abs(s) * 0.03, 0.12 - Math.abs(s) * 0.03], [1, 1.05, 0.9]);
      for (const e of [-1, 1]) k.ball(0.014, '#2b2140', [s * 0.1 + e * 0.022, 0.565 - Math.abs(s) * 0.03, 0.172 - Math.abs(s) * 0.03]);
    }
    ring(3, (a) => k.cyl(0.014, 0.02, 0.2, '#d9ccff', [Math.cos(a) * 0.27, 0.13, Math.sin(a) * 0.27], [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]));
  },
  donutplanet(k) {
    k.torus(0.36, 0.17, '#e0a560', [0, 0.5, 0], [0.5, 0, 0], TAU, 56);
    k.torus(0.36, 0.163, '#ff8fc7', [0, 0.515, 0.03], [0.5, 0, 0], TAU, 56);
    ring(26, (a, i) => {
      const r = 0.36 + (i % 3 - 1) * 0.08;
      const p = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.185 - Math.abs((i % 3) - 1) * 0.025).applyEuler(new THREE.Euler(0.5, 0, 0));
      k.box(0.05, 0.015, 0.015, ['#ffffff', '#ffe066', '#7cc4ff', '#8ce99a', '#b197fc'][i % 5], [p.x, 0.52 + p.y, p.z + 0.02], [0.5, 0, a * 3]);
    });
    k.ball(0.06, '#ffe28a', [0.56, 0.86, 0]);
    k.ball(0.04, '#9fe8ff', [-0.58, 0.24, 0.1]);
  },
  candyplanet(k) {
    for (let i = 0; i < 12; i++) k.add(new THREE.SphereGeometry(0.34, 5, 24, (i / 12) * TAU, TAU / 12), i % 2 ? '#ffffff' : '#ff6fa5', [0, 0.5, 0], 1, [0.35, 0, 0.3]);
    for (const s of [-1, 1]) {
      k.cone(0.17, 0.24, '#ffb3d1', [s * 0.44, 0.5 + s * 0.13, 0], [0, 0, s * (Math.PI / 2 + 0.3)], 22);
      k.torus(0.13, 0.02, '#ffffff', [s * 0.53, 0.5 + s * 0.16, 0], [0, Math.PI / 2, s * 0.3], TAU, 22);
    }
    ring(12, (a, i) => k.ball(0.028, ['#ffe066', '#6fd3ff', '#8ce99a'][i % 3], [Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.16, Math.sin(a) * 0.46]));
    k.eyes(0.1, 0.56, 0.32, 0.038);
    k.smile(0.45, 0.335, 0.06);
  },
  galaxy(k) {
    k.ball(0.13, '#fff3b0', [0, 0.3, 0], [1, 0.8, 1]);
    const c = ['#ff8fe0', '#9fe8ff', '#b197fc', '#ffffff', '#ffe28a'];
    for (let arm = 0; arm < 4; arm++)
      for (let i = 0; i < 26; i++) {
        const q = i / 26;
        const a = (arm / 4) * TAU + q * 4.2;
        const r = 0.1 + q * 0.42;
        const w = 0.5 + 0.5 * Math.sin(i * 12.9 + arm * 4);
        k.ball(0.048 * (1.15 - q * 0.75) * (0.6 + w * 0.6), c[(i + arm) % 5], [Math.cos(a) * r + (w - 0.5) * 0.04, 0.3 + (w - 0.5) * 0.05, Math.sin(a) * r], 1, [0, 0, 0], 9);
      }
    ring(5, (a, i) => k.cone(0.02, 0.07, '#ffd23f', [Math.cos(a) * 0.34, 0.5 + (i % 2) * 0.09, Math.sin(a) * 0.3], [0, 0, a], 5));
    k.eyes(0.05, 0.34, 0.125, 0.02);
    k.smile(0.28, 0.13, 0.03);
  },
};

export const MODEL_IDS = Object.keys(BUILD);

const GOLD = [new THREE.Color('#ffce3a'), new THREE.Color('#fff0a0'), new THREE.Color('#e09a1c')];

/** Colours of windows and lamps: they light up in the evening. */
const LIT = ['#fff3b0', '#ffe98a', '#fff6b0', '#fff6a8', '#ffe066', '#8ed8ff', '#bfe9ff', '#a5d8ff'].map((c) => new THREE.Color(c));

/**
 * Two things worked out once per model: soft shade where little light goes
 * (near the ground, under roofs and bellies), and `aLit` = 1 on the windows
 * and lamps, which shine at night.
 */
function shade(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const c = g.getAttribute('color') as THREE.BufferAttribute;
  const lit = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const [r, gr, b] = [c.getX(i), c.getY(i), c.getZ(i)];
    if (LIT.some((l) => Math.abs(l.r - r) + Math.abs(l.g - gr) + Math.abs(l.b - b) < 0.02)) lit[i] = 1;
    const low = Math.min(1, Math.max(0, p.getY(i) / 0.3));
    const k = lit[i] ? 1 : (0.74 + 0.26 * low * (2 - low)) * (0.86 + 0.14 * (n.getY(i) * 0.5 + 0.5));
    // Shade is a little warmer and more coloured than black.
    c.setXYZ(i, r * k, gr * (k * 0.98 + 0.005), b * (k * 0.97 + 0.02));
  }
  g.setAttribute('aLit', new THREE.BufferAttribute(lit, 1));
}

/** One geometry, one unit tall, standing on y = 0, vertex colours. `golden`: the same toy, all in gold. */
export function itemGeometry(model: string, golden = false): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry | null = null;
  if (model.startsWith('p:')) {
    const prop = makeProp(model.slice(2) as PropId, 1);
    prop.updateMatrixWorld(true);
    prop.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!geo && m.isMesh && m.geometry.getAttribute('color')) geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
      m.geometry?.dispose?.();
    });
  } else {
    const k = new Kit();
    BUILD[model](k);
    const g = mergeModel(k.g);
    geo = (g.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh).geometry;
  }
  const out = geo as unknown as THREE.BufferGeometry;
  out.computeBoundingBox();
  const b = out.boundingBox!;
  const h = Math.max(b.max.y - b.min.y, (b.max.x - b.min.x) * 0.8, (b.max.z - b.min.z) * 0.7);
  out.translate(-(b.max.x + b.min.x) / 2, -b.min.y, -(b.max.z + b.min.z) / 2);
  out.scale(1 / h, 1 / h, 1 / h);
  shade(out);
  if (golden) {
    const c = out.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < c.count; i++) {
      const l = c.getX(i) * 0.3 + c.getY(i) * 0.59 + c.getZ(i) * 0.11;
      if (l < 0.02) continue; // eyes stay dark
      const g = l > 0.75 ? GOLD[1] : l < 0.2 ? GOLD[2] : GOLD[0];
      c.setXYZ(i, g.r, g.g, g.b);
    }
  }
  out.computeBoundingSphere();
  return out;
}

/** Numbers per corner in `soupOf` and `levels`: position, normal, colour, lit. */
const STRIDE = 10;

/** A model as the engine wants it: triangles one after the other, `STRIDE` numbers per corner. */
export function soupOf(g: THREE.BufferGeometry): Float32Array {
  const [p, n, c, l] = ['position', 'normal', 'color', 'aLit'].map((k) => g.getAttribute(k).array as Float32Array);
  const count = g.getAttribute('position').count;
  const out = new Float32Array(count * STRIDE);
  for (let i = 0, o = 0; i < count; i++, o += STRIDE) {
    const k = i * 3;
    out[o] = p[k];
    out[o + 1] = p[k + 1];
    out[o + 2] = p[k + 2];
    out[o + 3] = n[k];
    out[o + 4] = n[k + 1];
    out[o + 5] = n[k + 2];
    out[o + 6] = c[k];
    out[o + 7] = c[k + 1];
    out[o + 8] = c[k + 2];
    out[o + 9] = l[i];
  }
  return out;
}

/** What the engine's simplifier gives back (`Lods` in rust/zouip-core/src/wasm.rs). */
export interface LevelsOfDetail {
  verts(level: number): Float32Array;
  index(level: number): Uint32Array;
}

/** One level, ready to draw: shared corners, five to six times less work for the graphics chip than a soup. */
export function levelGeometry(l: LevelsOfDetail, level: number): THREE.BufferGeometry {
  const v = new THREE.InterleavedBuffer(l.verts(level), STRIDE);
  const index = l.index(level);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(v, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(v, 3, 3));
  g.setAttribute('color', new THREE.InterleavedBufferAttribute(v, 3, 6));
  g.setAttribute('aLit', new THREE.InterleavedBufferAttribute(v, 1, 9));
  g.setIndex(new THREE.BufferAttribute(v.count < 65535 ? new Uint16Array(index) : index, 1));
  return g;
}

export interface SaucerModel {
  root: THREE.Group;
  /** Squash, tilt and bob happen here (the beam stays straight). */
  body: THREE.Group;
  seat: THREE.Group;
  lights: THREE.Mesh[];
  rim: THREE.Object3D;
  /** Lamps of the rim: places and colours, for the soft light around them. */
  lamps: { at: number[]; colors: number[] };
}

/** Ziggy's saucer, 2 units wide: a curved varnished hull, a cockpit with its dashboard, chasing lamps. */
export function makeSaucer(paint: Paint, light: (color: string, power: number) => THREE.Material = glowMat): SaucerModel {
  const k = new Kit();
  const body = new THREE.Group();
  const lathe = (pts: [number, number][], color: string) => k.add(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(18), 56), color);
  lathe([[0.9, 0.1], [0.84, 0.19], [0.7, 0.29], [0.58, 0.36], [0.54, 0.4]], paint.hull);
  lathe([[0.24, -0.27], [0.42, -0.23], [0.66, -0.13], [0.88, 0.0], [0.92, 0.06]], paint.hull);
  k.torus(0.92, 0.115, paint.rim, [0, 0.07, 0], [Math.PI / 2, 0, 0], TAU, 64).scale.set(1, 1, 0.8);
  k.torus(0.73, 0.012, paint.rim, [0, 0.275, 0], [Math.PI / 2, 0, 0], TAU, 48);
  k.torus(0.54, 0.055, paint.rim, [0, 0.41, 0], [Math.PI / 2, 0, 0], TAU, 48);
  // The cockpit, padded, and what is under the hull.
  k.cyl(0.53, 0.5, 0.05, '#3a2f6b', [0, 0.35, 0], [0, 0, 0], 32);
  k.cyl(0.32, 0.24, 0.1, '#fff6e6', [0, -0.29, 0], [0, 0, 0], 28);
  k.torus(0.3, 0.035, paint.rim, [0, -0.33, 0], [Math.PI / 2, 0, 0], TAU, 32);
  // Portholes and little rivets all around.
  ring(8, (a) => {
    if (Math.abs(Math.sin(a + 0.2) - 1) < 0.1) return;
    const [c, q] = [Math.cos(a + 0.2), Math.sin(a + 0.2)];
    k.ball(0.085, '#ffffff', [c * 0.775, 0.2, q * 0.775], [1, 0.75, 1]);
    k.ball(0.07, '#6fd3ff', [c * 0.8, 0.21, q * 0.8], [1, 0.75, 1]);
  });
  ring(20, (a) => k.ball(0.018, '#ffffff', [Math.cos(a) * 0.62, 0.345, Math.sin(a) * 0.62], 1, [0, 0, 0], 8));
  // A star badge on the front.
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 ? 0.065 : 0.135;
    const a = (i / 10) * TAU + Math.PI / 2;
    if (i) star.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else star.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  k.add(new THREE.ExtrudeGeometry(star, { depth: 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }), paint.lights[0] === '#ffffff' ? '#ffb02e' : paint.lights[0], [0, 0.23, 0.72], 1, [-0.82, 0, 0]);
  // Dashboard: two levers and three buttons in front of the pilot.
  k.box(0.52, 0.1, 0.16, '#fff6e6', [0, 0.45, 0.42], [-0.35, 0, 0]);
  for (const s of [-1, 1]) {
    k.cyl(0.018, 0.022, 0.18, '#8a84ad', [s * 0.3, 0.52, 0.36], [0.3, 0, -s * 0.2]);
    k.ball(0.052, s < 0 ? '#ff5a7a' : '#ffd23f', [s * 0.32, 0.62, 0.39]);
    // Antennas at the back.
    k.tube([[s * 0.6, 0.32, -0.42], [s * 0.76, 0.62, -0.56], [s * 0.84, 0.86, -0.58]], 0.024, paint.rim, 12);
  }
  body.add(mergeModel(k.g));

  const lights: THREE.Mesh[] = [];
  const rim = new THREE.Group();
  const lamp = new THREE.SphereGeometry(0.078, 14, 10);
  ring(10, (a, i) => {
    const m = new THREE.Mesh(lamp, light(paint.lights[i % paint.lights.length], 1.4));
    m.position.set(Math.cos(a) * 1.02, 0.09, Math.sin(a) * 1.02);
    lights.push(m);
    rim.add(m);
  });
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(lamp, light(paint.lights[0], 1.4));
    m.position.set(s * 0.85, 0.9, -0.58);
    body.add(m);
  }
  const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.28, 28).rotateX(Math.PI / 2), light(paint.beam, 1.4));
  hatch.position.y = -0.345;
  body.add(rim, hatch);
  const at: number[] = [];
  const tint: number[] = [];
  const c = new THREE.Color();
  const spot = (x: number, y: number, z: number, color: string) => {
    at.push(x, y, z);
    c.set(color);
    tint.push(c.r, c.g, c.b);
  };
  ring(10, (a, i) => spot(Math.cos(a) * 1.04, 0.09, Math.sin(a) * 1.04, paint.lights[i % paint.lights.length]));
  const seat = new THREE.Group();
  seat.position.set(0, 0.3, -0.02);
  body.add(seat);
  const root = new THREE.Group();
  root.add(body);
  return { root, body, seat, lights, rim, lamps: { at, colors: tint } };
}

/** The floating island: a soft lip, layers of earth, and a rocky point underneath (vertex colours). */
export function makeIsland(world: ZouipWorld, radius: number, r: () => number): THREE.BufferGeometry {
  const under: Record<WorldId, [string, string, string]> = {
    jardin: ['#b98352', '#9a6a45', '#7d5a48'],
    ville: ['#c9a57c', '#a98467', '#806a63'],
    plage: ['#efc987', '#dba96a', '#b98456'],
    neige: ['#bcd8f7', '#8fb4e6', '#7391cc'],
    espace: ['#5a45ad', '#43328c', '#2e2168'],
  };
  const rows: [number, number, string][] = [
    [1, 0.02, world.ground[0]], [1.018, -0.5, world.ground[0]], [1.02, -1.4, world.ground[1]], [1.0, -2.6, world.ground[1]], [0.985, -2.9, under[world.id][0]],
    [0.96, -6, under[world.id][0]], [0.9, -9, under[world.id][1]], [0.78, -15, under[world.id][1]], [0.56, -24, under[world.id][2]], [0.3, -34, under[world.id][2]], [0.02, -42, under[world.id][2]],
  ];
  const n = 96;
  const bump = Array.from({ length: 7 }, () => [2 + Math.floor(r() * 14), r() * 6, 0.35 + r()]);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  rows.forEach(([k, y, color], j) => {
    c.set(color);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      const w = bump.reduce((v, [f, ph, amp]) => v + Math.sin(a * f + ph + j * 0.35) * amp, 0) * Math.min(1, j / 5) * 0.9;
      const lip = j === 3 ? Math.sin(a * 60) * 0.5 : 0;
      pos.push(Math.cos(a) * (radius * k + w), y + lip + w * 0.3, Math.sin(a) * (radius * k + w));
      const v = 0.93 + 0.14 * Math.sin(a * 23 + j);
      col.push(c.r * v, c.g * v, c.b * v);
      if (j && i < n) {
        const q = j * (n + 1) + i;
        idx.push(q - n - 1, q - n, q, q - n, q + 1, q);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A place without grass (path, pond, bed), or a lawn in town. */
export interface BareSpot {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot?: number;
  square?: boolean;
}

/** What lies flat on the ground, painted in order: roads, crossings, flower beds, towels. Paths, lawns and craters are in the ground itself (`ground.ts`). */
export function makeGroundDecor(world: ZouipWorld, radius: number, r: () => number): { group: THREE.Group; ponds: Pond[]; bare: BareSpot[]; lawns: BareSpot[]; craters: [number, number, number][] } {
  const k = new Kit();
  let y = 0.004;
  const ponds: Pond[] = [];
  const bare: BareSpot[] = pathOf(world.id).map(([x, z, w]) => ({ x, z, rx: w * 1.05, rz: w * 1.05 }));
  const lawns: BareSpot[] = [];
  const pond = (x: number, z: number, rad: number) => {
    ponds.push({ x, z, rx: rad, rz: rad * 0.78 });
    bare.push({ x, z, rx: rad * 1.18, rz: rad * 0.94 });
  };
  const strip = (x: number, z: number, w: number, d: number, color: string, rot = 0) => {
    y += 0.0007;
    k.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), color, [x, y, z], 1, [0, rot, 0]);
  };
  const spot = (min: number, max: number): [number, number] => {
    const a = r() * TAU;
    const d = min + Math.sqrt(r()) * (max - min);
    return [Math.cos(a) * d, Math.sin(a) * d];
  };
  /** Far enough from the path and from the other places. */
  const free = (min: number, max: number, rad: number): [number, number] => {
    let best: [number, number] = [0, 0];
    for (let n = 0, room = -1; n < 30 && room < 0; n++) {
      const at = spot(min, max);
      const d = bare.reduce((m, b) => Math.min(m, Math.hypot(at[0] - b.x, at[1] - b.z) - Math.max(b.rx, b.rz) - rad), 99);
      if (n && d <= room) continue;
      [best, room] = [at, d];
    }
    return best;
  };

  if (world.id === 'jardin') {
    for (let i = 0; i < 4; i++) pond(...free(18, 58, 7.5), 6);
    for (let i = 0; i < 6; i++) {
      const [x, z] = free(12, 60, 5);
      const rot = r() * 3;
      bare.push({ x, z, rx: 3.6, rz: 4.6, rot, square: true });
      strip(x, z, 8, 9.6, '#8a5c38', rot);
      for (let j = -2; j <= 2; j++) strip(x + Math.cos(rot) * j * 1.5, z - Math.sin(rot) * j * 1.5, 0.9, 9, j % 2 ? '#b07f52' : '#a37146', rot);
    }
  } else if (world.id === 'ville') {
    // Lawns in the four quarters, between the avenues and the round road.
    for (let i = 0; i < 8; i++) {
      const a = (Math.floor(i / 2) + 0.5) * (TAU / 4) + (i % 2 ? 0.33 : -0.33);
      const d = i % 2 ? 24 + r() * 2 : 58 + r() * 3;
      lawns.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, rx: 8.6, rz: 8.2 });
    }
    const [road, curb] = ['#79869a', '#f8f3ea'];
    k.add(new THREE.RingGeometry(ROAD - 4.05, ROAD + 4.05, 96).rotateX(-Math.PI / 2), curb, [0, 0.1, 0]);
    y = 0.102;
    for (const rot of [0, Math.PI / 2]) strip(0, 0, radius * 2, 8.1, curb, rot);
    k.add(new THREE.RingGeometry(ROAD - 3.5, ROAD + 3.5, 96).rotateX(-Math.PI / 2), road, [0, 0.115, 0]);
    y = 0.12;
    for (const rot of [0, Math.PI / 2]) {
      strip(0, 0, radius * 2, 7, road, rot);
      for (let i = -9; i <= 9; i++) if (i && Math.abs(Math.abs(i * 8) - ROAD) > 4) strip(rot ? 0 : i * 8, rot ? i * 8 : 0, 3, 0.36, '#ffffff', rot);
    }
    for (let i = 0; i < 64; i++) {
      const a = ((i + 0.5) / 64) * TAU;
      if (Math.abs(Math.sin(2 * a)) > 0.2) strip(Math.cos(a) * ROAD, Math.sin(a) * ROAD, 0.32, 2.2, '#ffffff', -a);
    }
    for (const s of [-1, 1])
      for (let j = -3; j <= 3; j++) {
        strip(s * 6, j * 0.95, 2.2, 0.5, '#ffffff');
        strip(j * 0.95, s * 6, 0.5, 2.2, '#ffffff');
      }
  } else if (world.id === 'plage') {
    for (let i = 0; i < 3; i++) pond(...free(26, 52, 12), 10);
    for (let i = 0; i < 26; i++) {
      const [x, z] = free(6, 66, 2);
      const rot = r() * 3;
      const [col, line] = [['#ff8fb8', '#ffd3e4'], ['#7cc4ff', '#d6ecff'], ['#ffd54a', '#fff3c0'], ['#7ddc8e', '#d9f7de']][i % 4];
      strip(x, z, 1.5, 2.8, col, rot);
      for (const q of [-0.95, 0, 0.95]) strip(x + Math.sin(rot) * q, z + Math.cos(rot) * q, 1.5, 0.28, line, rot);
    }
  } else if (world.id === 'neige') for (let i = 0; i < 4; i++) pond(...free(20, 55, 9), 7.4);
  return { group: k.g.children.length ? mergeModel(k.g) : k.g, ponds, bare, lawns, craters: world.id === 'espace' ? cratersOf(r) : [] };
}

/** A tuft of grass: blades cut in paper, dark at the foot, light at the tip, each seen from both sides. */
function grass(): THREE.BufferGeometry {
  const at: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const [foot, tip] = [new THREE.Color('#46ab35'), new THREE.Color('#a3ea72')];
  ring(8, (a, i) => {
    const [out, h, w] = [0.05 + (i % 3) * 0.045, 0.28 + ((i * 5) % 4) * 0.075, 0.036];
    const [c, s] = [Math.cos(a), Math.sin(a)];
    // Two corners on the ground, the tip leaning outwards.
    const p = [[c * out - s * w, 0, s * out + c * w], [c * out + s * w, 0, s * out - c * w], [c * (out + h * 0.38), h, s * (out + h * 0.38)]];
    for (const side of [[0, 1, 2], [1, 0, 2]])
      for (const v of side) {
        at.push(...p[v]);
        nor.push(c * 0.35, 0.94, s * 0.35);
        const q = v === 2 ? tip : foot;
        col.push(q.r, q.g, q.b);
      }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Tiny untouchable things that make the ground feel alive: grass, pebbles, ripples… One geometry, drawn many times. */
export function makeTuft(world: WorldId): THREE.BufferGeometry {
  if (world === 'jardin' || world === 'ville') return grass();
  const k = new Kit();
  switch (world) {
    case 'plage':
      k.ball(0.12, '#ffffff', [0, 0.04, 0], [1.3, 0.5, 1], [0, 0, 0], 6);
      k.ball(0.08, '#ffc9b0', [0.18, 0.03, 0.1], [1.2, 0.5, 1], [0, 0, 0], 5);
      break;
    case 'neige':
      k.ball(0.3, '#ffffff', [0, 0.04, 0], [1.3, 0.5, 1], [0, 0, 0], 8);
      k.ball(0.16, '#eaf3ff', [0.32, 0.03, 0.1], [1.2, 0.6, 1], [0, 0, 0], 6);
      break;
    default:
      k.cone(0.07, 0.42, '#9d7bff', [0, 0.2, 0], [0, 0, 0.1], 5);
      k.cone(0.05, 0.28, '#ff8fe0', [0.1, 0.13, 0.04], [0, 0, -0.35], 5);
  }
  return (mergeModel(k.g).children[0] as THREE.Mesh).geometry;
}
