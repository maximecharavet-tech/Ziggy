import type * as THREE from 'three';
import type { Fall, Pond, Shared, SparkOptions, ToyOptions } from './fx';
import type { BareSpot } from './models';

/** One kind of thing: its models from the full one to the simplest, and its place in the engine's matrices. */
export interface CrowdKind {
  levels: THREE.BufferGeometry[];
  first: number;
  places: number;
  golden: boolean;
}
/** Every thing of the world, drawn straight from the engine's matrices. */
export interface CrowdFx {
  objects: THREE.Object3D[];
  /** After each `sim.draw`: how many of each kind and level, and how many shadows. */
  update(counts: Uint32Array, blobs: number): void;
  /** The engine's memory moved: the matrices are read there from now on. */
  bind(matrices: Float32Array): void;
  dispose(): void;
}

/**
 * Everything the scene needs from the graphics side. Two versions:
 * `look-gpu.ts` (WebGPU: particles simulated on the chip, a meadow that bends
 * under the saucer) and `look-gl.ts`
 * (WebGL 2, for all the other devices).
 */
export interface Look {
  readonly kind: 'webgpu' | 'webgl';
  readonly renderer: LookRenderer;
  readonly shared: Shared;
  /** Rich version of the models, reflections, shadows. */
  readonly rich: boolean;
  toy(o?: Omit<ToyOptions, 'shared' | 'shiny'> & { plain?: boolean; still?: boolean }): THREE.Material;
  /** All the things. `places`: how many matrices in each part of `matrices` (the levels, then the shadows). */
  crowd(kinds: CrowdKind[], places: number, matrices: Float32Array): CrowdFx;
  /** A lamp: shines by itself. */
  lamp(color: string, power: number): THREE.Material;
  sky(): THREE.Object3D;
  clouds(radius: number, count: number, r: () => number): THREE.Group;
  water(ponds: Pond[], colors: { deep: string; light: string }, opts: { y: number; foam?: boolean; scale?: number; shore?: number }): THREE.Mesh;
  sparks(): SparkFx;
  waves(): { group: THREE.Group; open(x: number, y: number, z: number, radius: number, color: THREE.ColorRepresentation, dur?: number, power?: number): void; update(dt: number): void };
  beam(color: string): BeamFx;
  ribbon(color: string): { mesh: THREE.Object3D; update(head: THREE.Vector3, width: number, power: number, mega: number, dt: number): void };
  /** Water that falls from the edge of the island. */
  falls(falls: Fall[], radius: number): THREE.Mesh;
  halo(at: number[], colors: number[]): { object: THREE.Object3D; size(world: number): void };
  /** Snow, floating lights, fireflies. `strength` 0–1 fades them. */
  flakes(color: string, fall: number, size?: number): { object: THREE.Object3D; update(center: THREE.Vector3, span: number, dt: number, motion: number, strength?: number): void };
  /** Real grass (WebGPU only). */
  meadow?(bare: BareSpot[], lawns: BareSpot[] | null): { object: THREE.Object3D; update(center: THREE.Vector3, span: number): void };
  /** Reflections for the toys and for Ziggy's felt. */
  environment(scene: THREE.Scene, ziggy: THREE.Object3D): void;
  /** Prepares every shader before the first image: no hiccup at the start. */
  warmUp(scene: THREE.Scene, camera: THREE.PerspectiveCamera): Promise<void>;
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number): void;
  /** Called once if the graphics chip gives up (another app took it, the driver restarted…). */
  onLost?: () => void;
  /** After a resize: height of the picture in pixels. */
  resized(pixelHeight: number, fov: number): void;
  /** 2 = everything, 1 = without the glow, 0 = fewer sparks and less grass. */
  effects(level: number): void;
  info(): { calls: number; triangles: number };
  dispose(): void;
}

export interface LookRenderer {
  setPixelRatio(r: number): void;
  getPixelRatio(): number;
  setSize(w: number, h: number, style?: boolean): void;
  shadowMap: { enabled: boolean; type: THREE.ShadowMapType; needsUpdate: boolean };
  toneMapping: THREE.ToneMapping;
  toneMappingExposure: number;
}

export interface SparkFx {
  object: THREE.Object3D;
  emit(x: number, y: number, z: number, now: number, o: SparkOptions): void;
}

export interface BeamFx {
  cone: THREE.Object3D;
  spot: THREE.Object3D;
  uniforms: { uPower: { value: number }; uMega: { value: number }; uSize: { value: number } };
}
