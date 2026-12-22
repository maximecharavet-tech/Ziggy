import * as THREE from 'three';
import { glowMat } from '../kit/look';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Kit as BaseKit, makeProp, mergeModel } from '../kart/props';
import type { PropId } from '../kart/logic';
import type { Paint, WorldId, ZouipWorld } from './catalog';
import type { Pond } from './fx';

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
    return super.ball(r, color, p, s, rot, seg);
  }
}

const TAU = Math.PI * 2;
const ring = (n: number, f: (a: number, i: number) => void) => {
  for (let i = 0; i < n; i++) f((i / n) * TAU, i);
};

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
};

export const MODEL_IDS = Object.keys(BUILD);

const GOLD = [new THREE.Color('#ffce3a'), new THREE.Color('#fff0a0'), new THREE.Color('#e09a1c')];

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

/**
 * The same thing seen from far away: corners are snapped to a coarse grid and
 * the triangles that collapse are dropped (3 to 6 times fewer).
 */
export function farGeometry(src: THREE.BufferGeometry, cells = 12): THREE.BufferGeometry {
  const p = src.getAttribute('position');
  const c = src.getAttribute('color');
  const pos: number[] = [];
  const col: number[] = [];
  const snap = (v: number) => Math.round(v * cells) / cells;
  for (let i = 0; i < p.count; i += 3) {
    const t = [0, 1, 2].map((k) => [snap(p.getX(i + k)), snap(p.getY(i + k)), snap(p.getZ(i + k))]);
    const same = (a: number[], b: number[]) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
    if (same(t[0], t[1]) || same(t[1], t[2]) || same(t[0], t[2])) continue;
    for (let k = 0; k < 3; k++) {
      pos.push(...t[k]);
      col.push(c.getX(i + k), c.getY(i + k), c.getZ(i + k));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Shared corners: smooth, and lighter to draw.
  const merged = mergeVertices(g, 1e-3);
  g.dispose();
  merged.computeVertexNormals();
  return merged;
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

/** Flat colours on the ground (paths, ponds, streets…), one merged mesh. */
export function makeGroundDecor(world: ZouipWorld, radius: number, r: () => number): { group: THREE.Group; ponds: Pond[]; bare: BareSpot[]; lawns: BareSpot[] } {
  const k = new Kit();
  let y = 0.004;
  const ponds: Pond[] = [];
  const bare: BareSpot[] = [];
  const lawns: BareSpot[] = [];
  /** Water with its bank; the water itself is a living material (`makeWater`). */
  const pond = (x: number, z: number, rad: number, bank: string) => {
    y += 0.0007;
    k.add(new THREE.CircleGeometry(rad * 1.16, 40).rotateX(-Math.PI / 2), bank, [x, y, z], [1, 1, 0.78]);
    ponds.push({ x, z, rx: rad, rz: rad * 0.78 });
    bare.push({ x, z, rx: rad * 1.14, rz: rad * 0.9 });
  };
  const patch = (x: number, z: number, rad: number, color: string, sz = 0.6 + r() * 0.4) => {
    y += 0.0007;
    k.add(new THREE.CircleGeometry(rad, 30).rotateX(-Math.PI / 2), color, [x, y, z], [1, 1, sz], [0, r() * 3, 0]);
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
  const tint: Record<WorldId, string[]> = {
    jardin: ['#8fe36b', '#6fcd4f', '#a5ec82', '#79d458'],
    ville: ['#f3e6d2', '#e0ceb4', '#eddcc3'],
    plage: ['#fff0c4', '#f7d391', '#ffe9b0'],
    neige: ['#ffffff', '#d8e6fa', '#e8f1ff'],
    espace: ['#4a3792', '#35266c', '#5a45ad'],
  };
  const c = tint[world.id];
  for (let i = 0; i < 130; i++) patch(...spot(0, radius - 5), 0.8 + r() * r() * 9, c[i % c.length]);

  if (world.id === 'jardin') {
    // A winding path, ponds, and ploughed beds.
    for (let i = 0; i < 90; i++) {
      const t = i / 90;
      const [x, z, w] = [-70 + t * 140, Math.sin(t * 9) * 13 + 5, 2.3 + r() * 0.5];
      patch(x, z, w, i % 2 ? '#f0d9a0' : '#ead091', 0.9);
      bare.push({ x, z, rx: w * 0.9, rz: w * 0.85 });
    }
    for (let i = 0; i < 4; i++) {
      const [x, z] = spot(18, 58);
      pond(x, z, 6, '#d9f3a8');
    }
    for (let i = 0; i < 6; i++) {
      const [x, z] = spot(12, 60);
      const rot = r() * 3;
      bare.push({ x, z, rx: 3.6, rz: 4.6, rot, square: true });
      for (let j = -2; j <= 2; j++) strip(x + Math.cos(rot) * j * 1.5, z - Math.sin(rot) * j * 1.5, 0.9, 9, j % 2 ? '#a9764a' : '#96653c', rot);
    }
  } else if (world.id === 'ville') {
    for (let i = 0; i < 7; i++) {
      const [x, z] = spot(20, 60);
      patch(x, z, 9, '#8edb74', 0.95);
      lawns.push({ x, z, rx: 8.6, rz: 8.2 });
    }
    // Two avenues, a ring road, dashes and crossings.
    k.add(new THREE.RingGeometry(38, 45, 72).rotateX(-Math.PI / 2), '#7d8a99', [0, 0.115, 0]);
    y = 0.12;
    for (const rot of [0, Math.PI / 2]) {
      strip(0, 0, radius * 2, 7, '#7d8a99', rot);
      for (let i = -9; i <= 9; i++) if (i) strip(rot ? 0 : i * 8, rot ? i * 8 : 0, 3, 0.4, '#ffffff', rot);
    }
    for (let i = 0; i < 48; i++) strip(Math.cos((i / 48) * TAU) * 41.5, Math.sin((i / 48) * TAU) * 41.5, 0.35, 2.4, '#ffffff', -(i / 48) * TAU);
    for (const s of [-1, 1]) for (let j = -3; j <= 3; j++) {
      strip(s * 6, j * 0.95, 2.2, 0.5, '#ffffff');
      strip(j * 0.95, s * 6, 0.5, 2.2, '#ffffff');
    }
  } else if (world.id === 'plage') {
    // A lagoon, wet sand and towels.
    for (let i = 0; i < 3; i++) {
      const [x, z] = spot(26, 52);
      pond(x, z, 10, '#e6c07a');
    }
    for (let i = 0; i < 26; i++) {
      const [x, z] = spot(6, 66);
      const rot = r() * 3;
      const col = ['#ff8fb8', '#7cc4ff', '#ffe066', '#8ce99a'][i % 4];
      strip(x, z, 1.5, 2.8, col, rot);
      strip(x, z, 1.5, 0.35, '#ffffff', rot);
    }
  } else if (world.id === 'neige') {
    for (let i = 0; i < 4; i++) {
      const [x, z] = spot(20, 55);
      pond(x, z, 7.4, '#ffffff');
    }
    for (let i = 0; i < 70; i++) {
      const t = i / 70;
      patch(Math.sin(t * 8) * 16, -68 + t * 136, 2.2, '#dbe5f6', 0.9);
    }
  } else {
    // Craters and glowing cracks.
    for (let i = 0; i < 34; i++) {
      const [x, z] = spot(5, 68);
      const q = 1.2 + r() * r() * 5;
      patch(x, z, q * 1.22, '#6a55c4', 0.9);
      patch(x, z, q, '#241a52', 0.9);
      patch(x, z + q * 0.12, q * 0.72, '#2f2368', 0.9);
    }
  }
  return { group: mergeModel(k.g), ponds, bare, lawns };
}

/** Tiny untouchable things that make the ground feel alive: grass, pebbles, ripples… One geometry, drawn many times. */
export function makeTuft(world: WorldId): THREE.BufferGeometry {
  const k = new Kit();
  switch (world) {
    case 'jardin':
      for (const [x, z, h, rz, c] of [[0, 0, 0.5, 0, '#5cc542'], [0.12, 0.05, 0.38, -0.35, '#4fb63a'], [-0.12, 0.03, 0.4, 0.35, '#6fd552'], [0.03, -0.1, 0.34, 0.1, '#4fb63a'], [-0.05, 0.1, 0.3, -0.15, '#6fd552']] as const) k.cone(0.05, h, c, [x, h / 2, z], [0, 0, rz], 4);
      break;
    case 'ville':
      // Flat little paving stones: nothing that looks like it could be lifted.
      k.box(0.42, 0.012, 0.26, '#dccbad', [0, 0.012, 0]);
      k.box(0.2, 0.012, 0.26, '#f2e6d1', [0.34, 0.012, 0]);
      break;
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
