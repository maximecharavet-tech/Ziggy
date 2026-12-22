import * as THREE from 'three';
import { FrameClock } from '../kit/clock';
import { createRenderer, disposeTree, glowTex, prefersLowPower, studioEnvironment } from '../kit/look';
import { makeZiggy, type ZiggyActor } from '../kit/models';
import { rng } from '../kit/rng';
import { Confetti } from '../kart/fx';
import { makeRainbow } from '../kart/scenery';
import { ScarfTail } from '../kart/kart';
import { makeProp } from '../kart/props';
import { makeScarf } from '../ziggy/model';
import { ZouipAudio } from './audio';
import type { ItemType, Paint, ZouipWorld } from './catalog';
import { BEAM, FINALE_TIME, MAX_LEVEL, WORLD_RADIUS, ZouipSim, homeFlight, type Item, type Saucer, type SaucerInput, type Wish, type ZouipEvent, type ZouipStats } from './logic';
import { Ribbon, Sparks, Waves, makeBeam, makeClouds, makeShared, makeSky, makeWater, toyMaterial, worldEnvironment, type Beam, type Shared } from './fx';
import { farGeometry, itemGeometry, makeGroundDecor, makeIsland, makeSaucer, makeTuft, type SaucerModel } from './models';
import type { Band, Question } from './questions';

/**
 * Ziggy Zouip ! — the 3D scene. It only draws `ZouipSim`: one InstancedMesh
 * per kind of thing (only what the camera sees is sent), saucers with their
 * light beams, soap bubbles with numbers, the fountain of the end.
 */

export interface ZouipState {
  phase: 'fly' | 'finale' | 'end';
  level: number;
  progress: number;
  energy: number;
  mega: boolean;
  caught: number;
  wish: Wish | null;
  question: Question | null;
  paused: boolean;
}

export interface ZouipCallbacks {
  onState: (s: ZouipState) => void;
  onEvent: (e: ZouipEvent) => void;
  onFinish: (stats: ZouipStats, found: string[]) => void;
}

export interface ZouipGameOptions {
  world: ZouipWorld;
  band: Band;
  level: number;
  players: 1 | 2;
  album: ReadonlySet<string>;
  paint: Paint;
  font: string;
  reduceMotion: boolean;
  seed: number;
}

interface Kind {
  type: ItemType;
  mesh: THREE.InstancedMesh;
  /** The simple version, for the ones that look small. */
  far: THREE.InstancedMesh;
  items: Item[];
  /** Width on the ground of a one-unit-tall one (its shadow). */
  foot: number;
}

interface Ship {
  model: SaucerModel;
  beam: Beam;
  ribbon: Ribbon;
  /** Where it is drawn (between two steps of the simulation). */
  x: number;
  z: number;
  /** Drawn size (follows the level with a bounce). */
  size: number;
  vel: number;
  tilt: THREE.Vector2;
}

const TAU = Math.PI * 2;
const ALT = 1.75;
/** Seconds of the opening shot: from Ziggy's face up to the flying view. */
const OPENING = 2.6;
const PARTY = ['#ffc414', '#ff3d8b', '#22b8ff', '#3ddc6a', '#9a63ff'];

export class ZouipGame {
  readonly sim: ZouipSim;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(46, 1, 0.3, 900);
  private clock = new FrameClock();
  private raf = 0;
  private running = false;
  private paused = false;
  private lowPower = prefersLowPower();
  private audio = new ZouipAudio();
  private dropEnv: () => void = () => {};
  private resize: ResizeObserver;

  private kinds: Kind[] = [];
  private blobs: THREE.InstancedMesh;
  private ships: Ship[] = [];
  private ziggy: ZiggyActor;
  private scarf = new ScarfTail();
  private shiny: boolean;
  private shared: Shared;
  private env: { texture: THREE.Texture; dispose: () => void } | null = null;
  private sparks: Sparks;
  private waves = new Waves();
  private sky: THREE.Mesh;
  private rainbow: THREE.Group | null = null;
  /** Opening shot 0–1 (1 = flying view), closing shot 0–1 (1 = close to Ziggy). */
  private opening = 0;
  private closing = 0;
  private roll = 0;
  private lead = new THREE.Vector2();
  private lastTry = 0;
  private boom = 0;
  private partyAt = 0;
  private quality = 3;
  private sun = new THREE.DirectionalLight('#fff4dc', 2.3);
  private confetti: Confetti;
  private bubbleGroup = new THREE.Group();
  private bubbleMeshes: { root: THREE.Group; value: number }[] = [];
  private arrow: THREE.Group;
  private clouds: THREE.Group | null = null;

  private keys = new Set<string>();
  private pointers = new Map<number, { x: number; y: number; ship: number }>();
  private ray = new THREE.Raycaster();
  private camT = new THREE.Vector3();
  private camD = 14;
  private shake = 0;
  private acc = 0;
  private t = 0;
  private hudT = 0;
  private hudKey = '';
  private landed = 0;
  private finished = false;
  private perf = { frames: 0, time: 0, ratio: 0 };
  private o = new THREE.Object3D();
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();
  private ball = new THREE.Sphere();
  private snow: THREE.Points | null = null;
  private v = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement, private opts: ZouipGameOptions, private cb: ZouipCallbacks) {
    const { world, seed } = opts;
    this.sim = new ZouipSim(world, { seed, band: opts.band, level: opts.level, players: opts.players, album: opts.album });
    this.renderer = createRenderer(canvas, { lowPower: this.lowPower });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = !this.lowPower;
    this.shiny = !this.lowPower;
    // Crisp on good screens; `adapt` steps down if the device needs it.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.shiny ? 2 : 1));
    this.shared = makeShared(world);
    this.shared.uBeamColor.value.set(opts.paint.beam);
    if (this.shiny) {
      this.env = worldEnvironment(this.renderer, world);
      this.scene.environment = this.env.texture;
      this.scene.environmentIntensity = 0.24;
    }
    // No full-screen bloom: it veiled the colours in white and halved the frame rate. Lamps, sparks and the beam carry their own glow.
    this.sparks = new Sparks(this.lowPower ? 420 : 1100, this.shared, 1.25);
    this.sky = makeSky(world, this.shared);

    const r = rng(seed + 5);
    this.buildWorld(world, r);
    this.confetti = new Confetti(this.lowPower ? 140 : 280);
    this.scene.add(this.sky, this.confetti.mesh, this.bubbleGroup, this.sparks.points, this.waves.group);

    // One draw call per kind of thing.
    const mat = toyMaterial({ shared: this.shared, shiny: this.shiny, extra: world.id === 'espace' ? { emissive: '#251b45' } : {} });
    const gold = toyMaterial({ shared: this.shared, shiny: this.shiny, roughness: 0.2, metalness: 0.85, extra: { emissive: '#7a4a00', emissiveIntensity: 0.5 } });
    world.items.forEach((type, kind) => {
      const items = this.sim.items.filter((i) => i.kind === kind);
      if (!items.length) return;
      const geo = itemGeometry(type.model, type.golden);
      const bb = geo.boundingBox!;
      const mesh = new THREE.InstancedMesh(geo, type.golden ? gold : mat, items.length);
      const far = new THREE.InstancedMesh(farGeometry(geo), type.golden ? gold : mat, items.length);
      for (const m of [mesh, far]) {
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.frustumCulled = false;
        m.castShadow = !this.lowPower;
      }
      this.scene.add(far);
      this.kinds.push({ type, mesh, far, items, foot: Math.min(1.25, ((bb.max.x - bb.min.x + bb.max.z - bb.min.z) / 2) * 0.95) });
      this.scene.add(mesh);
    });
    this.blobs = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.5, 14).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#1c1440', transparent: true, opacity: this.lowPower ? 0.17 : 0.08, depthWrite: false }),
      this.sim.items.length
    );
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    this.scene.add(this.blobs);

    // The saucers: Ziggy in the first, a friend in the second.
    this.ziggy = makeZiggy({ lowPower: this.lowPower });
    this.trueGreen();
    this.ziggy.userData.model.body.add(makeScarf(this.lowPower), this.scarf.mesh);
    const rig = this.ziggy.userData.rig;
    rig.seated = true;
    rig.mood = 'excited';
    rig.energy = opts.reduceMotion ? 0.4 : 1;
    rig.heartGain = 0.55;
    this.sim.saucers.forEach((_, i) => this.ships.push(this.makeShip(i)));
    this.dropEnv = studioEnvironment(this.renderer, this.ziggy, 0.85);

    this.arrow = this.makeArrow();
    this.scene.add(this.arrow);

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas.parentElement ?? canvas);
    this.fit();
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('pointerleave', this.onLeave);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    rig.cue('wave');
    this.camD = this.wantedDistance();
    this.camT.set(0, BEAM[1], 1.5);
    if (opts.reduceMotion) this.opening = 1;
    this.emit(true);
    this.start();
  }

  /* ───────────── World ───────────── */

  private buildWorld(world: ZouipWorld, r: () => number) {
    const s = this.scene;
    const space = world.id === 'espace';
    s.fog = new THREE.Fog(world.fog, 60, 260);
    s.add(new THREE.HemisphereLight(space ? '#cbb8ff' : '#ffffff', world.ground[1], this.shiny ? (space ? 1 : 0.6) : space ? 1.5 : 1.15));
    this.sun.color.set(world.id === 'neige' ? '#e6f0ff' : world.id === 'ville' ? '#ffe2bd' : space ? '#e9dcff' : '#fff1d4');
    this.sun.intensity = 2.15;
    // A soft light from the front: faces are never in the shade.
    const front = new THREE.DirectionalLight('#fff6ea', this.shiny ? 0.55 : 0.4);
    front.position.set(-0.25, 0.7, 1);
    s.add(front);
    this.sun.castShadow = !this.lowPower;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 5;
    s.add(this.sun, this.sun.target);

    // A floating island of the world's colour, with its layers of earth.
    const R = WORLD_RADIUS + 5;
    const flat = { shared: this.shared, shiny: false, ground: true };
    const top = new THREE.Mesh(new THREE.CircleGeometry(R + 0.2, 96).rotateX(-Math.PI / 2), toyMaterial({ ...flat, extra: { vertexColors: false, color: world.ground[0], polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 } }));
    top.receiveShadow = true;
    top.renderOrder = -2;
    s.add(top);
    if (world.id !== 'plage') s.add(new THREE.Mesh(makeIsland(world, R, r), toyMaterial({ shared: this.shared, shiny: false, extra: { side: THREE.DoubleSide } })));
    // Painted in order on the ground, without depth: no flicker from high above.
    const { group: decor, ponds } = makeGroundDecor(world, WORLD_RADIUS, r);
    decor.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      (m.material as THREE.Material).dispose();
      m.material = toyMaterial({ ...flat, extra: { depthWrite: false } });
      m.renderOrder = -1; // on the mesh only: on a Group it would sort the whole group first
      m.castShadow = false;
      m.receiveShadow = true;
    });
    s.add(decor);
    if (ponds.length) {
      const ice = world.id === 'neige';
      const water = makeWater(ponds, this.shared, ice ? { deep: '#5aa7ea', light: '#bfe8ff' } : { deep: '#1597d4', light: '#7fe9f2' }, { y: 0.14 });
      water.renderOrder = -0.5;
      s.add(water);
    }
    const n = this.lowPower ? 420 : world.id === 'jardin' ? 2200 : 900;
    const tufts = new THREE.InstancedMesh(makeTuft(world.id), toyMaterial({ shared: this.shared, shiny: false, wind: world.id === 'jardin' }), n);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU;
      const d = r() ** 0.65 * (WORLD_RADIUS + 2);
      this.o.position.set(Math.cos(a) * d, 0.02, Math.sin(a) * d);
      const { x, z } = this.o.position;
      if (ponds.some((q) => Math.hypot((x - q.x) / q.rx, (z - q.z) / q.rz) < 1.2)) this.o.position.y = -3;
      // No paving stones on the streets.
      if (world.id === 'ville' && (Math.min(Math.abs(x), Math.abs(z)) < 4.4 || Math.abs(d - 41.5) < 4.4)) this.o.position.y = -3;
      this.o.rotation.set(0, r() * TAU, 0);
      this.o.scale.setScalar((0.7 + r() * 0.8) * (0.8 + d / 45));
      this.o.updateMatrix();
      tufts.setMatrixAt(i, this.o.matrix);
    }
    tufts.receiveShadow = true;
    s.add(tufts);
    if (world.id === 'plage') {
      const sea = makeWater([{ x: 0, z: 0, rx: 460, rz: 460 }], this.shared, { deep: '#12a5cf', light: '#6fe6ea' }, { y: -1.3, foam: false, scale: 0.35 });
      const lagoon = makeWater([{ x: 0, z: 0, rx: R + 9, rz: R + 9 }], this.shared, { deep: '#3fd0dd', light: '#c4fbf6' }, { y: -0.7, scale: 0.6, shore: 0.09 });
      sea.renderOrder = -4;
      lagoon.renderOrder = -3;
      s.add(sea, lagoon);
    }
    if (world.id === 'neige' || world.id === 'espace') {
      // Snowflakes, or stars floating around.
      const count = this.lowPower ? 260 : 600;
      const p = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) p.set([(r() - 0.5) * 2, r(), (r() - 0.5) * 2], i * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      this.snow = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex(), color: world.id === 'neige' ? '#ffffff' : '#ffe9a8', size: 0.02, transparent: true, depthWrite: false, fog: false }));
      this.snow.frustumCulled = false;
      this.snow.renderOrder = 5;
      s.add(this.snow);
    }

    // Puffy clouds below and around the island.
    if (world.id !== 'plage') {
      this.clouds = makeClouds(world, R, this.lowPower ? 16 : 34, r, this.shared);
      s.add(this.clouds);
    }
  }

  /** Ziggy's felt as green as the plush: the velvet sheen is white by default and paled him. */
  private trueGreen() {
    this.ziggy.traverse((o) => {
      const mats = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
        if (!(m instanceof THREE.MeshPhysicalMaterial) || !m.normalMap || m.sheen <= 0) continue;
        const green = m.color.g > m.color.r * 1.2 && m.color.g > m.color.b * 1.2;
        m.sheen = green ? 0.35 : 0.5;
        if (green) m.sheenColor.copy(m.color).lerp(new THREE.Color('#d8ffb0'), 0.35);
      }
    });
  }

  private makeShip(i: number): Ship {
    const paint = i === 0 ? this.opts.paint : { ...this.opts.paint, hull: '#ffb3d1', rim: '#7cc4ff', beam: '#ffe3f0' };
    const model = makeSaucer(paint);
    const hull = model.body.children[0].children[0] as THREE.Mesh;
    (hull.material as THREE.Material).dispose();
    hull.material = toyMaterial({ shared: { ...this.shared, uCloud: { value: 0 }, uBeam: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] } }, shiny: this.shiny, varnish: true, roughness: paint.id === 'or' ? 0.18 : 0.32, metalness: paint.id === 'or' ? 0.8 : 0.1 });
    if (i === 0) {
      // Big enough to see his face from the sky, leaning back to look at the child.
      this.ziggy.scale.setScalar(0.94);
      this.ziggy.position.set(0, -0.28, 0);
      model.seat.rotation.x = -0.4;
      // Seated inside: his legs would poke through the hull.
      for (const l of this.ziggy.userData.model.legs) l.hip.visible = false;
      model.seat.add(this.ziggy);
    } else {
      const cat = makeProp('cat', 1.25);
      cat.rotation.x = -0.35;
      cat.position.y = -0.1;
      cat.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry.getAttribute('color')) m.material = toyMaterial({ shared: this.shared, shiny: this.shiny });
      });
      model.seat.add(cat);
    }
    model.body.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = !this.lowPower && !((o as THREE.Mesh).material as THREE.Material).transparent;
    });
    const beam = makeBeam(paint.beam, this.shared, this.lowPower ? 40 : 90);
    const ribbon = new Ribbon(paint.lights[0] === '#ffffff' ? paint.beam : paint.lights[0]);
    this.scene.add(model.root, beam.cone, beam.spot, ribbon.mesh);
    return { model, beam, ribbon, x: 0, z: 1.5, size: BEAM[1], vel: 0, tilt: new THREE.Vector2() };
  }

  private makeArrow(): THREE.Group {
    const g = new THREE.Group();
    const m = new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.95, depthTest: false });
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 4).rotateX(Math.PI / 2), m);
    tip.scale.y = 0.35;
    tip.renderOrder = 6;
    g.add(tip);
    g.visible = false;
    return g;
  }

  private bubble(value: number): THREE.Group {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(100, 90, 10, 128, 128, 124);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.65, '#eef7ff');
    grad.addColorStop(1, '#b9a2ff');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(128, 128, 122, 0, TAU);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.fillStyle = '#2b2150';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const dots = this.opts.band === 'little' && value <= 10;
    g.font = `bold ${value > 99 ? 96 : 128}px ${this.opts.font}`;
    g.fillText(String(value), 128, dots ? 104 : 136);
    if (dots) {
      // Little ones count the dots under the figure.
      const per = Math.min(5, value);
      const rows = Math.ceil(value / 5);
      g.fillStyle = '#ff5a8a';
      for (let i = 0; i < value; i++) {
        const row = Math.floor(i / 5);
        const inRow = row === rows - 1 ? value - row * 5 : per;
        g.beginPath();
        g.arc(128 + ((i % 5) - (inRow - 1) / 2) * 28, 184 + row * 25, 10, 0, TAU);
        g.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
    sp.renderOrder = 8;
    const root = new THREE.Group();
    const ringM = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false }));
    ringM.renderOrder = 2;
    root.add(sp, ringM);
    return root;
  }

  /* ───────────── Controls ───────────── */

  private fit() {
    const el = this.canvas.parentElement ?? this.canvas;
    const w = el.clientWidth || 800;
    const h = el.clientHeight || 600;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const px = h * this.renderer.getPixelRatio();
    this.sparks.setScale(px, this.camera.fov);
    for (const sh of this.ships) sh.beam.uniforms.uH.value = px / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
  }

  private onDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture?.(e.pointerId);
    let ship = 0;
    if (this.ships.length === 2) {
      // Each finger takes the nearest free saucer.
      const taken = [...this.pointers.values()].filter((p) => p.ship >= 0).map((p) => p.ship);
      const d = this.sim.saucers.map((s) => {
        const q = this.v.set(s.x, 0, s.z).project(this.camera);
        const r = this.canvas.getBoundingClientRect();
        return Math.hypot(((q.x + 1) / 2) * r.width + r.left - e.clientX, ((1 - q.y) / 2) * r.height + r.top - e.clientY);
      });
      ship = d[0] <= d[1] ? 0 : 1;
      if (taken.includes(ship)) ship = 1 - ship;
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, ship });
  };

  private onMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (p) {
      p.x = e.clientX;
      p.y = e.clientY;
    } else if (e.pointerType === 'mouse' && this.ships.length === 1) {
      // A mouse steers without pressing.
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, ship: 0 });
    }
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || this.ships.length === 2) this.pointers.delete(e.pointerId);
  };
  private onLeave = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
  };
  private onBlur = () => {
    this.keys.clear();
    this.pointers.clear();
  };

  private onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || this.paused || this.finished) return;
    const a = document.activeElement as HTMLElement | null;
    // TV remote: the arrows fly only from the game controls (elsewhere they move the focus).
    if (document.documentElement.hasAttribute('data-tv') && a && a !== document.body && !a.closest('[data-tv-own-keys]')) return;
    const k = e.key.toLowerCase();
    if (k === ' ') {
      if (a && a !== document.body && a.matches('button, a, input')) return;
      this.mega();
    } else if (/^(arrow(up|down|left|right)|[wasdzq])$/.test(k)) {
      this.keys.add(k);
      this.pointers.clear();
    } else return;
    e.preventDefault();
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());

  private onVisibility = () => {
    if (document.hidden) {
      this.stop();
      this.audio.setPaused(true);
      this.onBlur();
    } else {
      if (!this.paused) this.audio.setPaused(false);
      this.start();
    }
  };

  private inputs(): SaucerInput[] {
    const k = this.keys;
    const n = (...names: string[]) => (names.some((x) => k.has(x)) ? 1 : 0);
    const arrows = { dx: n('arrowright') - n('arrowleft'), dz: n('arrowdown') - n('arrowup') };
    const letters = { dx: n('d') - n('a', 'q'), dz: n('s') - n('w', 'z') };
    const out: SaucerInput[] =
      this.ships.length === 2 ? [arrows, letters] : [{ dx: arrows.dx || letters.dx, dz: arrows.dz || letters.dz }];
    const r = this.canvas.getBoundingClientRect();
    // During the opening shot the finger waits for the flying view.
    for (const p of this.opening < 0.7 ? [] : this.pointers.values()) {
      const s = this.sim.saucers[p.ship];
      this.ray.setFromCamera(new THREE.Vector2(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1), this.camera);
      const { origin: o, direction: d } = this.ray.ray;
      // A finger above the horizon still means "far that way".
      const t = d.y < -0.05 ? -o.y / d.y : 400;
      const dx = o.x + d.x * t - s.x;
      const dz = o.z + d.z * t - s.z;
      const l = Math.hypot(dx, dz);
      const R = BEAM[this.sim.level];
      if (l < R * 0.25) continue;
      const f = Math.min(1, l / (R * 1.6)) / l;
      out[p.ship] = { dx: dx * f, dz: dz * f };
    }
    return out;
  }

  /* ───────────── Public ───────────── */

  mega() {
    if (!this.paused) this.sim.useMega();
  }
  setMusic(on: boolean) {
    if (on) this.audio.startMusic();
    else this.audio.stopMusic();
  }
  /** Ziggy is talking: his mouth moves and the music steps back. */
  duck(on: boolean) {
    this.ziggy.userData.rig.talking = on;
    this.audio.duck(on);
  }
  setPaused(p: boolean) {
    this.paused = p;
    this.audio.setPaused(p);
    this.onBlur();
    this.emit(true);
  }

  /* ───────────── Loop ───────────── */

  private start() {
    if (this.running) return;
    this.running = true;
    this.clock.getDelta();
    this.raf = requestAnimationFrame(this.loop);
  }
  private stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private loop = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const raw = this.clock.getDelta();
    const dt = Math.min(0.1, raw);
    if (!this.paused) {
      this.t += dt;
      // Fixed steps: the same game at 30 or 120 images per second.
      this.acc += dt;
      const inputs = this.inputs();
      while (this.acc >= 1 / 60) {
        this.acc -= 1 / 60;
        this.sim.step(1 / 60, inputs);
      }
      for (const e of this.sim.drain()) this.react(e);
      this.draw(dt);
      this.hudT -= dt;
      if (this.hudT <= 0) this.emit();
    }
    this.renderer.render(this.scene, this.camera);
    this.adapt(raw);
  };

  private adapt(raw: number) {
    const p = this.perf;
    p.frames++;
    p.time += raw;
    if (p.time < 2.5) return;
    const fps = p.frames / p.time;
    p.frames = p.time = 0;
    p.ratio ||= this.renderer.getPixelRatio();
    // The first seconds compile the shaders: not a measure. (Also skipped while paused.)
    if (this.t < 5 || this.paused) return;
    if (fps < 42 && this.quality === 3 && p.ratio > 1.2) {
      p.ratio = Math.max(1.2, p.ratio * 0.8);
    } else if (fps < 40 && this.quality === 3) {
      this.quality = 2;
      this.sun.shadow.mapSize.set(1024, 1024);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      p.ratio = Math.min(p.ratio, 1);
    } else if (fps < 30 && p.ratio > 0.62) {
      p.ratio = Math.max(0.6, p.ratio - 0.15);
    } else return;
    this.renderer.setPixelRatio(p.ratio);
    this.fit();
  }

  private emit(force = false) {
    this.hudT = 0.1;
    const s = this.sim;
    const st: ZouipState = {
      phase: s.phase,
      level: s.level,
      progress: Math.round(s.progress * 50) / 50,
      energy: Math.round(s.energy * 20) / 20,
      mega: s.mega > 0,
      caught: s.caught,
      wish: s.wish ? { ...s.wish } : null,
      question: s.question,
      paused: this.paused,
    };
    const key = JSON.stringify(st);
    if (!force && key === this.hudKey) return;
    this.hudKey = key;
    this.cb.onState(st);
  }

  private react(e: ZouipEvent) {
    const a = this.audio;
    const rig = this.ziggy.userData.rig;
    const s0 = this.ships[0];
    const at = (s: { x: number; z: number }, h: number) => this.v.set(s.x, h, s.z).clone();
    const R = BEAM[this.sim.level];
    const now = this.shared.uTime.value;
    const party = this.lowPower ? 0.5 : 1;
    switch (e.kind) {
      case 'zouip': {
        a.zouip(e.combo, e.item.type.cls);
        if (e.item.type.alive || e.item.type.cls >= 4 || e.combo % 4 === 0) a.voice(e.item.type.voice);
        const sh = this.ships[e.item.by];
        const y = sh.size * (ALT - 0.3);
        const big = Math.min(1.4, e.item.size / R + 0.45);
        // Stars burst out of the hatch.
        this.sparks.emit(sh.x, y, sh.z, now, { color: e.item.type.golden ? ['#ffd23f', '#fff6c9'] : PARTY, n: Math.round((5 + big * 6) * party), size: R * 0.26 * big, speed: R * 2.2, up: R * 0.8, gravity: R * 3, life: 0.7, kind: 1 });
        this.sparks.emit(sh.x, y, sh.z, now, { color: this.opts.paint.beam, n: Math.round(6 * party), size: R * 0.5, speed: R * 1.6, life: 0.4 });
        if (e.item.type.cls >= this.sim.level) this.waves.open(sh.x, y, sh.z, R * 1.5, this.opts.paint.beam, 0.45, 1);
        if (e.combo > 0 && e.combo % 10 === 0) {
          if (!rig.busy) rig.cue('giggle');
          this.waves.open(sh.x, 0.3, sh.z, R * 2.4, PARTY[(e.combo / 10) % PARTY.length], 0.7);
        }
        if (e.item.type.golden) {
          a.fx('gold');
          rig.cue('love');
          this.confetti.burst(at(sh, R * 2.4), 60, R * 1.5, R * 2.5);
          this.sparks.emit(sh.x, y, sh.z, now, { color: ['#ffd23f', '#fff6c9', '#ffb02e'], n: 60 * party, size: R * 0.35, speed: R * 4, gravity: R * 2, life: 1.5, kind: 1 });
          this.waves.open(sh.x, 0.3, sh.z, R * 4, '#ffd23f', 1.1, 2);
        } else if (e.fresh) a.fx('found');
        break;
      }
      case 'toobig':
        a.fx('toobig');
        // Little puffs around its feet: it did not move.
        this.sparks.emit(e.item.x, 0.2, e.item.z, now, { color: '#ffffff', n: Math.round(10 * party), size: e.item.size * 0.2, speed: e.item.size * 0.8, ring: e.item.size * 0.4, flat: true, life: 0.6, kind: 2 });
        break;
      case 'grow':
        a.fx('grow');
        a.layers = e.level;
        rig.cue('cheer');
        this.shake = 0.55;
        this.boom = 1;
        this.confetti.burst(at(s0, R * 1.6), 36, R, R * 1.6);
        for (const sh of this.ships) {
          this.waves.open(sh.x, 0.3, sh.z, R * 3.4, '#ffe066', 0.9, 1.8);
          this.waves.open(sh.x, R * ALT, sh.z, R * 2.4, '#ff8fc7', 0.65, 1.6);
          this.sparks.emit(sh.x, R * ALT, sh.z, now, { color: PARTY, n: Math.round(46 * party), size: R * 0.34, speed: R * 3.6, up: R, gravity: R * 2.4, life: 1.2, kind: 1, ring: R * 0.8 });
          this.sparks.emit(sh.x, 0.3, sh.z, now, { color: '#fff6e0', n: Math.round(18 * party), size: R * 0.8, speed: R * 2.4, ring: R, flat: true, life: 0.8, kind: 2 });
        }
        break;
      case 'wish':
        a.fx('wish');
        if (!rig.busy) rig.cue('think');
        break;
      case 'question':
        this.bubbleMeshes = this.sim.bubbles.map((b) => ({ root: this.bubble(b.value), value: b.value }));
        this.bubbleMeshes.forEach((b) => this.bubbleGroup.add(b.root));
        break;
      case 'right':
        a.fx('right');
        rig.cue('love');
        this.boom = 0.6;
        this.confetti.burst(at(s0, R * 1.5), 80, R * 1.4, R * 2.2);
        this.waves.open(s0.x, 0.3, s0.z, R * 4, '#8ce99a', 1, 1.8);
        this.sparks.emit(s0.x, R * ALT, s0.z, now, { color: PARTY, n: Math.round(70 * party), size: R * 0.4, speed: R * 4, up: R, gravity: R * 2, life: 1.5, kind: 1 });
        this.clearBubbles();
        break;
      case 'wrong': {
        a.fx('wrong');
        const b = this.sim.bubbles.find((q) => q.gone && q.value === e.value);
        // A soap bubble that pops in many small ones: pretty, never a punishment.
        if (b) this.sparks.emit(b.x, b.r, b.z, now, { color: ['#ffffff', '#cfe6ff', '#e6d4ff'], n: Math.round(26 * party), size: R * 0.4, speed: R * 1.6, up: R * 0.6, life: 1.1, kind: 3 });
        break;
      }
      case 'megaready':
        a.fx('ready');
        break;
      case 'mega':
        a.fx('mega');
        this.shake = 0.6;
        this.boom = 1;
        rig.cue('cheer');
        for (const sh of this.ships) PARTY.slice(0, 3).forEach((c, i) => this.waves.open(sh.x, 0.3 + i * 0.05, sh.z, R * (2.6 + i * 1.1), c, 0.7 + i * 0.2, 1.8));
        break;
      case 'giant':
        a.fx('giant');
        this.shake = 1;
        this.waves.open(e.item.x, 0.3, e.item.z, R * 2.6, '#ffffff', 1.4, 1.6);
        this.sparks.emit(e.item.x, 0.4, e.item.z, now, { color: '#fff3dc', n: Math.round(50 * party), size: R * 0.32, speed: R * 1.4, ring: e.item.size * 0.45, flat: true, up: 1, life: 1.6, kind: 2 });
        break;
      case 'home':
        a.fx('home');
        rig.cue('cheer');
        this.clearBubbles();
        this.landed = 0;
        this.boom = 1;
        this.confetti.burst(at(s0, R * 1.8), 140, R * 1.6, R * 2.4);
        PARTY.slice(0, 4).forEach((c, i) => this.waves.open(s0.x, R * ALT, s0.z, R * (2 + i), c, 0.9 + i * 0.25, 1.8));
        this.rainbow = makeRainbow(76);
        this.rainbow.position.set(0, -14, -86);
        this.scene.add(this.rainbow);
        break;
      case 'end':
        this.finished = true;
        rig.cue('wave');
        this.cb.onFinish(this.sim.result(), [...this.sim.found]);
        break;
    }
    this.cb.onEvent(e);
    if (e.kind !== 'zouip' && e.kind !== 'toobig') this.emit();
  }

  private clearBubbles() {
    for (const b of this.bubbleMeshes) {
      this.bubbleGroup.remove(b.root);
      disposeTree(b.root);
    }
    this.bubbleMeshes = [];
  }

  /* ───────────── Drawing ───────────── */

  private wantedDistance(): number {
    const R = BEAM[this.sim.level];
    let d = R * 8 + 4;
    if (this.camera.aspect < 0.9) d *= 1.18;
    const [a, b] = this.sim.saucers;
    if (b) d = Math.max(d, (Math.hypot(a.x - b.x, a.z - b.z) * 1.5 + R * 6) / Math.min(1, this.camera.aspect));
    // The three bubbles must fit, even on a narrow phone.
    if (this.sim.question) d = Math.max(d * 1.3, (R * 3) / (Math.tan((23 * Math.PI) / 180) * this.camera.aspect));
    if (this.sim.phase !== 'fly') d = this.camera.aspect < 0.9 ? 190 : 150;
    return d;
  }

  private draw(dt: number) {
    const sim = this.sim;
    const motion = this.opts.reduceMotion ? 0 : 1;
    const n = this.ships.length;
    this.shared.uTime.value = this.t;
    // Between two steps of the simulation: movements stay silky on every screen.
    const mix = Math.min(1, this.acc * 60);
    this.ships.forEach((sh, i) => {
      const s = sim.saucers[i];
      sh.x = s.px + (s.x - s.px) * mix;
      sh.z = s.pz + (s.z - s.pz) * mix;
    });
    const s0 = sim.saucers[0];
    const lead = this.ships[0];
    const cx = this.ships.reduce((v, s) => v + s.x, 0) / n;
    let cz = this.ships.reduce((v, s) => v + s.z, 0) / n;
    // Look between the saucer and the bubbles, so that the question never hides an answer.
    if (sim.question && sim.bubbles.length) cz += (sim.bubbles[0].z - cz) * (this.canvas.clientHeight < 500 ? 1.05 : 0.6);
    const R = BEAM[sim.level];

    // Camera: above and behind, further away as the saucer grows, a little ahead of it.
    const finale = sim.phase !== 'fly';
    const k = 1 - Math.exp(-dt * (finale ? 1.6 : 5));
    const kd = 1 - Math.exp(-dt * 1.9);
    const kl = 1 - Math.exp(-dt * 2.2);
    this.lead.x += ((finale || sim.question || n > 1 ? 0 : s0.vx * 0.22 * motion) - this.lead.x) * kl;
    this.lead.y += ((finale || sim.question || n > 1 ? 0 : s0.vz * 0.16 * motion) - this.lead.y) * kl;
    this.camT.x += ((finale ? cx * 0.5 : cx + this.lead.x) - this.camT.x) * k;
    this.camT.z += ((finale ? cz * 0.5 : cz + this.lead.y) - this.camT.z) * k;
    this.camT.y += (R * (finale ? 1.4 : 1.05) - this.camT.y) * kd;
    this.camD += (this.wantedDistance() - this.camD) * kd;
    this.shake = Math.max(0, this.shake - dt * 1.5);
    this.boom = Math.max(0, this.boom - dt * 1.8);
    if (this.opening < 1) this.opening = Math.min(1, this.opening + dt / OPENING);
    this.closing += ((sim.phase === 'end' ? 1 : 0) - this.closing) * (1 - Math.exp(-dt * 1.7));
    const el = finale ? 0.6 : 0.78;
    // The close-up on Ziggy, blended in at the start and at the end.
    const o = 1 - this.opening;
    const near = Math.max(o * o * (3 - 2 * o), motion ? this.closing : 0);
    const y0 = lead.size * ALT;
    const portrait = this.camera.aspect < 0.9;
    const closeD = lead.size * (portrait ? (this.closing > 0.01 ? 7.6 : 5.6) : this.closing > 0.01 ? 4.8 : 4.1);
    const mixTo = (a: number, b: number) => a + (b - a) * near;
    const d = mixTo(this.camD, closeD);
    const e = mixTo(el, this.closing > 0.01 ? 0.3 : 0.2);
    const az = near * (this.closing > 0.01 ? Math.sin(this.t * 0.35) * 0.35 : 0.75 * o);
    const drop = this.closing > 0.01 ? (portrait ? 0.95 : -0.5) : -0.55;
    // On a wide screen the results are on the right: Ziggy dances on the left.
    const tx = mixTo(this.camT.x, lead.x + (this.closing > 0.01 && !portrait ? lead.size * 1.25 : 0));
    const ty = mixTo(this.camT.y, y0 - lead.size * drop);
    const tz = mixTo(this.camT.z, lead.z);
    const sh = this.shake * this.shake * R * 0.3 * motion;
    this.camera.position.set(tx + Math.sin(az) * Math.cos(e) * d + Math.sin(this.t * 41) * sh, ty + Math.sin(e) * d + Math.sin(this.t * 53) * sh, tz + Math.cos(az) * Math.cos(e) * d);
    this.roll += ((-s0.vx / (sim.speed + 0.01)) * 0.022 * motion - this.roll) * kl;
    this.camera.up.set(Math.sin(this.roll), Math.cos(this.roll), 0);
    this.camera.lookAt(tx, ty, tz);
    // A breath of the lens on big moments.
    const fov = 46 + (Math.sin(this.boom * Math.PI) * 5 + (sim.mega > 0 ? 4 : 0)) * motion;
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 10));
    this.camera.near = Math.max(0.15, d * 0.05);
    this.camera.far = this.camD * 4 + 460;
    this.camera.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.camD * 1.6;
    fog.far = this.camD * 4.5 + 140;

    const span = this.camD * 0.95;
    this.sun.position.set(this.camT.x + span * 0.6, span * 1.25, this.camT.z + span * 0.75);
    this.sun.target.position.copy(this.camT);
    const sc = this.sun.shadow.camera;
    if (!this.lowPower && Math.abs(sc.right - span) > span * 0.04) {
      Object.assign(sc, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: span * 4 });
      sc.updateProjectionMatrix();
    }

    this.drawShips(dt, motion);
    this.drawItems(motion);
    this.drawBubbles(motion);
    this.drawArrow(motion);
    this.waves.update(dt);
    if (this.clouds) this.clouds.rotation.y += dt * 0.006 * motion;
    if (this.rainbow) {
      const g = this.rainbow;
      const q = Math.min(1, g.scale.x + dt * 0.8);
      g.scale.setScalar(g.userData.on ? q : 0.05);
      g.userData.on = true;
    }
    if (finale && sim.phase === 'finale' && this.t > this.partyAt) {
      // Fireworks behind the island while everybody flies home.
      this.partyAt = this.t + (this.lowPower ? 0.75 : 0.38);
      const c = PARTY[Math.floor(Math.random() * PARTY.length)];
      const x = (Math.random() - 0.5) * 130;
      const y = 26 + Math.random() * 34;
      const z = -50 - Math.random() * 30;
      this.sparks.emit(x, y, z, this.t, { color: [c, c, '#ffe9a8'], n: this.lowPower ? 22 : 54, size: 4.2, speed: 26, gravity: 9, life: 1.5, kind: 0 });
      this.sparks.emit(x, y, z, this.t, { color: c, n: this.lowPower ? 6 : 14, size: 4, speed: 16, gravity: 8, life: 1.3, kind: 1 });
    }
    if (this.snow) {
      // The same flakes around the camera, at any size.
      const w = this.camD;
      this.snow.scale.setScalar(w);
      this.snow.position.set(this.camT.x, 0, this.camT.z);
      (this.snow.material as THREE.PointsMaterial).size = w * 0.02;
      if (motion) {
        const pos = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute;
        const fall = this.opts.world.id === 'neige' ? 0.12 : -0.02;
        for (let i = 0; i < pos.count; i++) pos.setY(i, (pos.getY(i) - fall * dt + 1) % 1);
        pos.needsUpdate = true;
      }
    }
    this.confetti.update(dt);
    this.drawZiggy(dt, motion);
  }

  /** Ziggy looks where he flies, at the child when he rests, and dances at the end. */
  private drawZiggy(dt: number, motion: number) {
    const rig = this.ziggy.userData.rig;
    const s = this.sim.saucers[0];
    const v = this.sim.speed + 0.01;
    const fast = Math.min(1, Math.hypot(s.vx, s.vz) / v);
    if (fast > 0.2 && this.opening >= 1 && this.closing < 0.1) rig.lookAt(Math.max(-1, Math.min(1, s.vx / v)) * 0.75, -(s.vz / v) * 0.35);
    else if (this.opening < 1 || this.closing > 0.1) rig.lookAt(0, 0.05);
    if (this.closing > 0.3 && !rig.busy && motion && this.t > this.lastTry) {
      rig.cue((['cheer', 'love', 'wave', 'giggle'] as const)[Math.floor(this.t / 2.8) % 4]);
      this.lastTry = this.t + 2.8;
    }
    rig.update(dt);
    this.scarf.update(this.t, 0.25 + fast * 0.7, motion || 0.2);
  }

  private shipY(ship: Ship, s: Saucer): number {
    return ship.size * ALT * (1 + s.bump * 0.02);
  }

  private drawShips(dt: number, motion: number) {
    const sim = this.sim;
    const flying = sim.phase === 'fly' || sim.finaleT < 0.6;
    this.ships.forEach((ship, i) => {
      const s = sim.saucers[i];
      // A springy growth.
      const want = BEAM[sim.level] * (sim.mega > 0 ? 1.12 : 1);
      const h = dt / 4;
      for (let q = 0; q < 4; q++) {
        ship.vel += ((want - ship.size) * 70 - ship.vel * 9) * h;
        ship.size = Math.max(0.5, ship.size + ship.vel * h);
      }
      const y = this.shipY(ship, s) + Math.sin(this.t * 2.2 + i * 2) * ship.size * 0.06 * motion;
      const { root, body, rim, lights } = ship.model;
      root.position.set(ship.x, y, ship.z);
      root.scale.setScalar(ship.size * 0.8);
      const kt = 1 - Math.exp(-dt * 7);
      const v = sim.speed + 0.01;
      ship.tilt.x += ((s.vz / v) * 0.3 - ship.tilt.x) * kt;
      ship.tilt.y += ((-s.vx / v) * 0.36 - ship.tilt.y) * kt;
      body.rotation.set(ship.tilt.x + Math.sin(this.t * 1.3 + i) * 0.03 * motion, 0, ship.tilt.y + Math.sin(this.t * 1.7 + i) * 0.03 * motion);
      const b = Math.sin(s.bump * Math.PI) * 0.13 * (motion || 0.4);
      body.scale.set(1 + b, 1 - b, 1 + b);
      rim.rotation.y = this.t * (sim.mega > 0 ? 5 : 1.1) * (motion || 0.3);
      if (motion) lights.forEach((l, j) => l.scale.setScalar(0.9 + 0.5 * Math.max(0, Math.sin(this.t * 7 - j * 1.26)) ** 3));

      const halo = ship.model.halo.material as THREE.PointsMaterial;
      halo.size = ship.size * (0.62 + 0.1 * Math.sin(this.t * 5) * motion);

      const R = sim.beam;
      const { cone, spot, uniforms: u } = ship.beam;
      const target = flying ? (sim.mega > 0 ? 1.7 : 1) : 0;
      u.uPower.value += (target - u.uPower.value) * kt;
      u.uMega.value += ((sim.mega > 0 ? 1 : 0) - u.uMega.value) * kt;
      u.uSize.value = ship.size * 0.17;
      const wide = cone.scale.x + (R - cone.scale.x) * kt;
      cone.scale.set(wide, y - ship.size * 0.26, wide);
      cone.position.set(ship.x, 0.02, ship.z);
      spot.position.set(ship.x, 0.17, ship.z);
      spot.scale.set(wide, 1, wide);
      cone.visible = spot.visible = u.uPower.value > 0.02;
      this.shared.uBeam.value[i].set(ship.x, ship.z, wide, Math.min(1.3, u.uPower.value));

      const fast = Math.min(1, Math.hypot(s.vx, s.vz) / v);
      this.v.set(ship.x, y - ship.size * 0.04, ship.z);
      ship.ribbon.update(this.v, ship.size * 0.74, (sim.mega > 0 ? 1 : 0.75) * fast * (motion || 0.3), u.uMega.value, dt);
    });
  }

  private drawItems(motion: number) {
    const sim = this.sim;
    const o = this.o;
    const t = this.t;
    let blob = 0;
    let landed = 0;
    // Too small to be seen from up here: not drawn.
    const tiny = sim.phase === 'fly' ? this.camD * 0.0065 : 0;
    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    // A shadow can enter the picture before the thing itself.
    const margin = this.lowPower ? 0.75 : 1.4;
    const gone = sim.caught;
    for (const k of this.kinds) {
      let n = 0;
      let nf = 0;
      for (const it of k.items) {
        let x = it.x;
        let z = it.z;
        let y = (it.type.float ?? 0) * it.size * (1 + 0.25 * Math.sin(t * 1.4 + it.id) * motion);
        let size = it.size;
        let rx = 0;
        let ry = it.rot;
        let rz = 0;
        let sy = 1;
        if (it.state === 'idle') {
          this.ball.center.set(x, y + size / 2, z);
          this.ball.radius = size * margin;
          if (size < tiny || !this.frustum.intersectsSphere(this.ball)) continue;
          if (it.type.alive) {
            // They look around, and hop from time to time.
            ry += Math.sin(t * 0.6 + it.id * 1.7) * 0.7 * motion;
            const hop = Math.sin(t * 1.1 + it.id * 2.3);
            if (hop > 0.72) y += Math.abs(Math.sin(t * 9)) * size * 0.2 * (hop - 0.72) * 3.5 * motion;
          }
          if (it.pull > 0) {
            // It feels the beam: it leans and stretches towards the light.
            const sh = this.ships[0];
            const dx = sh.x - x;
            const dz = sh.z - z;
            const l = Math.hypot(dx, dz) || 1;
            const q = it.pull * 0.45 * (motion || 0.3);
            rx = (dz / l) * q;
            rz = (-dx / l) * q;
            sy = 1 + q * 0.4;
            y += Math.abs(Math.sin(t * 16 + it.id)) * size * 0.08 * it.pull * motion;
          }
          if (it.wobble > 0) {
            const w = Math.sin(it.wobble * 22) * it.wobble * 0.16 * (motion || 0.4);
            rz = w;
            sy = 1 + Math.abs(w) * 0.5;
          }
        } else if (it.state === 'lift') {
          // Up the beam: a squash, then a spiral into the saucer.
          const s = this.ships[it.by];
          const e = it.t * it.t * (3 - 2 * it.t);
          const a = it.t * 5 + it.id;
          const wide = (1 - e) * 0.35 * it.size * (motion || 0.2);
          x = it.px + (s.x - it.px) * Math.min(1, e * 1.3) + Math.cos(a) * wide * it.t;
          z = it.pz + (s.z - it.pz) * Math.min(1, e * 1.3) + Math.sin(a) * wide * it.t;
          y += (s.size * (ALT - 0.4) - y) * e;
          size *= 1 - e * (it.type.cls === 7 ? 0.93 : 0.8);
          ry += it.t * 7 * (motion || 0.2);
          rx = Math.sin(it.t * 6) * 0.5 * motion;
          sy = 1 + Math.sin(it.t * Math.PI) * 0.35;
        } else {
          if (sim.phase === 'fly') continue;
          // The fountain: everybody flies home and lands with a bounce.
          const f = homeFlight(it.order, gone, sim.finaleT);
          if (f <= 0) continue;
          const s = this.ships[it.by];
          const y0 = s.size * ALT;
          x = s.x + (it.hx - s.x) * f;
          z = s.z + (it.hz - s.z) * f;
          y += y0 * (1 - f) * (1 - f) + Math.sin(f * Math.PI) * (14 + it.size * 1.4);
          // Seen from far away, the little ones are drawn a bit bigger while they fly.
          size *= Math.min(1, f * 4) * (1 + Math.sin(f * Math.PI) * Math.max(0, 2.6 / it.size - 0.4));
          ry += (1 - f) * 9 * motion;
          rx = (1 - f) * 5 * motion;
          if (f >= 1) landed++;
          else if (f > 0.93 && !it.wobble) {
            it.wobble = 1; // landing dust, once
            if (it.size > 1.5) this.sparks.emit(it.hx, 0.2, it.hz, t, { color: '#ffffff', n: this.lowPower ? 4 : 8, size: it.size * 0.6, speed: it.size * 1.1, ring: it.size * 0.3, flat: true, life: 0.6, kind: 2 });
          }
        }
        o.position.set(x, y, z);
        o.rotation.set(rx, ry, rz);
        o.scale.set(size / Math.sqrt(sy), size * sy, size / Math.sqrt(sy));
        o.updateMatrix();
        if (size < this.camD * (this.lowPower ? 0.03 : 0.024)) k.far.setMatrixAt(nf++, o.matrix);
        else k.mesh.setMatrixAt(n++, o.matrix);
        if (y < it.size * 2) {
          o.position.set(x, 0.11 + (it.id % 7) * 0.003, z);
          o.rotation.set(0, 0, 0);
          o.scale.setScalar(it.size * k.foot);
          o.updateMatrix();
          this.blobs.setMatrixAt(blob++, o.matrix);
        }
      }
      k.mesh.count = n;
      k.mesh.visible = n > 0;
      k.mesh.instanceMatrix.needsUpdate = true;
      k.far.count = nf;
      k.far.visible = nf > 0;
      k.far.instanceMatrix.needsUpdate = true;
    }
    this.blobs.count = blob;
    this.blobs.instanceMatrix.needsUpdate = true;
    if (landed > this.landed) {
      this.audio.fx('land');
      this.landed = landed;
    }
  }

  private drawBubbles(motion: number) {
    for (let i = 0; i < this.bubbleMeshes.length; i++) {
      const b = this.sim.bubbles[i];
      const m = this.bubbleMeshes[i];
      if (!b) continue;
      m.root.visible = !b.gone;
      m.root.position.set(b.x, 0.14, b.z);
      const right = this.sim.hint && this.sim.hint.x === b.x && this.sim.hint.z === b.z;
      const s = b.r * (right ? 1.12 + 0.1 * Math.sin(this.t * 6) * motion : 1);
      m.root.children[0].position.y = b.r * (0.95 + 0.12 * Math.sin(this.t * 2 + i) * motion);
      m.root.children[0].scale.setScalar(s * 2);
      m.root.children[1].scale.setScalar(b.r);
    }
  }

  /** A yellow arrow around the saucer, pointing to something to lift (when it is not on the screen centre). */
  private drawArrow(motion: number) {
    const h = this.sim.hint;
    const s = this.ships[0];
    const R = BEAM[this.sim.level];
    const d = h ? Math.hypot(h.x - s.x, h.z - s.z) : 0;
    this.arrow.visible = Boolean(h) && d > R * 1.3 && this.sim.phase === 'fly';
    if (!h || !this.arrow.visible) return;
    const a = Math.atan2(h.x - s.x, h.z - s.z);
    const reach = R * (1.8 + 0.12 * Math.sin(this.t * 6) * motion);
    this.arrow.position.set(s.x + Math.sin(a) * reach, 0.4, s.z + Math.cos(a) * reach);
    this.arrow.rotation.y = a;
    this.arrow.scale.setScalar(R * 0.75);
  }

  /** Test hook: numbers about the last image. */
  info() {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, lowPower: this.lowPower };
  }

  dispose() {
    this.stop();
    this.resize.disconnect();
    const c = this.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onUp);
    c.removeEventListener('pointerleave', this.onLeave);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.audio.dispose();
    for (const k of this.kinds) {
      k.mesh.dispose();
      k.far.dispose();
    }
    this.blobs.dispose();
    disposeTree(this.scene);
    this.dropEnv();
    this.env?.dispose();
    this.renderer.dispose();
  }
}

export { FINALE_TIME, MAX_LEVEL };
