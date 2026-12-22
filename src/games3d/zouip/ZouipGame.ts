import * as THREE from 'three';
import { FrameClock } from '../kit/clock';
import { createRenderer, disposeTree, glowTex, prefersLowPower, studioEnvironment } from '../kit/look';
import { makeZiggy, type ZiggyActor } from '../kit/models';
import { rng } from '../kit/rng';
import { Confetti } from '../kart/fx';
import { makeProp } from '../kart/props';
import { ZouipAudio } from './audio';
import type { ItemType, Paint, ZouipWorld } from './catalog';
import { BEAM, FINALE_TIME, MAX_LEVEL, WORLD_RADIUS, ZouipSim, homeFlight, type Item, type Saucer, type SaucerInput, type Wish, type ZouipEvent, type ZouipStats } from './logic';
import { farGeometry, itemGeometry, makeGroundDecor, makeSaucer, makeTuft, type SaucerModel } from './models';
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
  beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  spot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Drawn size (follows the level with a bounce). */
  size: number;
  vel: number;
  tilt: THREE.Vector2;
}

const TAU = Math.PI * 2;
const ALT = 1.75;
const BEAM_VERT = `varying float vY; varying float vA; void main() { vY = uv.y; vA = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BEAM_FRAG = `uniform vec3 uColor; uniform float uTime; uniform float uPower; varying float vY; varying float vA;
void main() {
  float rings = 0.5 + 0.5 * sin((vY * 5.0 - uTime * 2.2) * 6.2831);
  float a = (0.2 + 0.26 * smoothstep(0.55, 1.0, rings)) * mix(1.0, 0.75, vY) * uPower;
  gl_FragColor = vec4(uColor, a);
}`;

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
  private sun = new THREE.DirectionalLight('#fff4dc', 2.3);
  private confetti: Confetti;
  private bubbleGroup = new THREE.Group();
  private bubbleMeshes: { root: THREE.Group; value: number }[] = [];
  private arrow: THREE.Group;
  private clouds: THREE.Group[] = [];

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

    const r = rng(seed + 5);
    this.buildWorld(world, r);
    this.confetti = new Confetti(this.lowPower ? 140 : 280);
    this.scene.add(this.confetti.mesh, this.bubbleGroup);

    // One draw call per kind of thing.
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    if (world.id === 'espace') mat.emissive = new THREE.Color('#251b45');
    world.items.forEach((type, kind) => {
      const items = this.sim.items.filter((i) => i.kind === kind);
      if (!items.length) return;
      const geo = itemGeometry(type.model, type.golden);
      const bb = geo.boundingBox!;
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      const far = new THREE.InstancedMesh(farGeometry(geo), mat, items.length);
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
    const rig = this.ziggy.userData.rig;
    rig.seated = true;
    rig.mood = 'excited';
    rig.energy = opts.reduceMotion ? 0.4 : 1;
    this.sim.saucers.forEach((_, i) => this.ships.push(this.makeShip(i)));
    this.dropEnv = studioEnvironment(this.renderer, this.ziggy, 0.5);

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
    this.camD = this.wantedDistance() * (opts.reduceMotion ? 1 : 2.2);
    this.emit(true);
    this.start();
  }

  /* ───────────── World ───────────── */

  private buildWorld(world: ZouipWorld, r: () => number) {
    const s = this.scene;
    s.background = this.skyTexture(world.sky);
    s.fog = new THREE.Fog(world.fog, 60, 260);
    s.add(new THREE.HemisphereLight('#ffffff', world.ground[1], world.id === 'espace' ? 1.5 : 1.35));
    if (world.id === 'neige') this.sun.color.set('#e6f0ff');
    this.sun.castShadow = !this.lowPower;
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.05;
    s.add(this.sun, this.sun.target);

    // A round island of the world's colour, with a thick soft edge.
    const R = WORLD_RADIUS + 5;
    const top = new THREE.Mesh(new THREE.CircleGeometry(R, 72).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: world.ground[0], polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 }));
    top.receiveShadow = true;
    top.renderOrder = -2;
    const side = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.8, 16, 72, 1, true), new THREE.MeshLambertMaterial({ color: world.ground[1], side: THREE.DoubleSide }));
    side.position.y = -8.02;
    s.add(top, side);
    const decor = makeGroundDecor(world, WORLD_RADIUS, r);
    // Painted in order on the ground, without depth: no flicker from high above.
    decor.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.renderOrder = -1; // on the mesh only: on a Group it would sort the whole group first
        (m.material as THREE.Material).depthWrite = false;
      }
      o.castShadow = false;
      o.receiveShadow = true;
    });
    s.add(decor);

    const n = this.lowPower ? 420 : 900;
    const tufts = new THREE.InstancedMesh(makeTuft(world.id), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), n);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU;
      const d = r() ** 0.65 * (WORLD_RADIUS + 2);
      this.o.position.set(Math.cos(a) * d, 0.02, Math.sin(a) * d);
      // No paving stones on the streets.
      const { x, z } = this.o.position;
      if (world.id === 'ville' && (Math.min(Math.abs(x), Math.abs(z)) < 4.4 || Math.abs(d - 41.5) < 4.4)) this.o.position.y = -3;
      this.o.rotation.set(0, r() * TAU, 0);
      this.o.scale.setScalar((0.7 + r() * 0.8) * (0.8 + d / 45));
      this.o.updateMatrix();
      tufts.setMatrixAt(i, this.o.matrix);
    }
    tufts.receiveShadow = true;
    s.add(tufts);
    if (world.id === 'plage') {
      const sea = new THREE.Mesh(new THREE.CircleGeometry(420, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#35c3de' }));
      sea.position.y = -1.6;
      const foam = new THREE.Mesh(new THREE.RingGeometry(R - 2, R + 5, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#d9fbff' }));
      foam.position.y = -1.2;
      s.add(sea, foam);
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

    // Clouds (or stars) below and around the island.
    const puff = new THREE.SpriteMaterial({ map: glowTex(), color: world.id === 'espace' ? '#8f6bff' : '#ffffff', transparent: true, opacity: world.id === 'espace' ? 0.35 : 0.8, depthWrite: false, fog: false });
    for (let i = 0; i < (world.id === 'plage' ? 0 : this.lowPower ? 14 : 26); i++) {
      const g = new THREE.Group();
      const a = (i / 26) * TAU * (this.lowPower ? 26 / 14 : 1);
      const d = R + 14 + r() * 50;
      for (let k = 0; k < 3; k++) {
        const sp = new THREE.Sprite(puff);
        sp.scale.set(26 + r() * 20, 13 + r() * 8, 1);
        sp.position.set((r() - 0.5) * 22, r() * 4, (r() - 0.5) * 12);
        g.add(sp);
      }
      g.position.set(Math.cos(a) * d, -14 - r() * 10, Math.sin(a) * d);
      this.clouds.push(g);
      s.add(g);
    }
  }

  private skyTexture([a, b]: [string, string]): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, a);
    grad.addColorStop(1, b);
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private makeShip(i: number): Ship {
    const paint = i === 0 ? this.opts.paint : { ...this.opts.paint, hull: '#ffb3d1', rim: '#7cc4ff', beam: '#ffe3f0' };
    const model = makeSaucer(paint);
    if (i === 0) {
      this.ziggy.scale.setScalar(0.62);
      // Seated inside: his legs would poke through the hull.
      for (const l of this.ziggy.userData.model.legs) l.hip.visible = false;
      model.seat.add(this.ziggy);
    } else {
      const cat = makeProp('cat', 0.75);
      model.seat.add(cat);
    }
    model.body.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = !this.lowPower && !((o as THREE.Mesh).material as THREE.Material).transparent;
    });
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 1, 1, 40, 1, true).translate(0, 0.5, 0),
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(paint.beam).lerp(new THREE.Color('#ffffff'), 0.45) }, uTime: { value: 0 }, uPower: { value: 1 } },
        vertexShader: BEAM_VERT,
        fragmentShader: BEAM_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    beam.renderOrder = 3;
    const spot = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false }));
    spot.renderOrder = 2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: paint.beam, transparent: true, opacity: 0.28, depthWrite: false }));
    disc.renderOrder = 2;
    spot.add(disc);
    this.scene.add(model.root, beam, spot);
    return { model, beam, spot, size: BEAM[1], vel: 0, tilt: new THREE.Vector2() };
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
    for (const p of this.pointers.values()) {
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
  duck(on: boolean) {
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
    if (fps < 26 && p.ratio > 0.56) {
      p.ratio = Math.max(0.55, p.ratio - 0.15);
      this.renderer.setPixelRatio(p.ratio);
      this.fit();
    }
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
    const s0 = this.sim.saucers[0];
    const at = (s: { x: number; z: number }, h: number) => this.v.set(s.x, h, s.z).clone();
    const R = BEAM[this.sim.level];
    switch (e.kind) {
      case 'zouip':
        a.zouip(e.combo, e.item.type.cls);
        if (e.item.type.alive || e.item.type.cls >= 4 || e.combo % 4 === 0) a.voice(e.item.type.voice);
        if (e.item.type.golden) {
          a.fx('gold');
          this.confetti.burst(at(this.sim.saucers[e.item.by], R * 2.4), 60, R * 1.5, R * 2.5);
        } else if (e.fresh) a.fx('found');
        break;
      case 'toobig':
        a.fx('toobig');
        break;
      case 'grow':
        a.fx('grow');
        a.layers = e.level;
        rig.cue('cheer');
        this.shake = 0.5;
        this.confetti.burst(at(s0, R * 1.6), 36, R, R * 1.6);
        break;
      case 'wish':
        a.fx('wish');
        break;
      case 'question':
        this.bubbleMeshes = this.sim.bubbles.map((b) => ({ root: this.bubble(b.value), value: b.value }));
        this.bubbleMeshes.forEach((b) => this.bubbleGroup.add(b.root));
        break;
      case 'right':
        a.fx('right');
        rig.cue('cheer');
        this.confetti.burst(at(s0, R * 1.5), 80, R * 1.4, R * 2.2);
        this.clearBubbles();
        break;
      case 'wrong':
        a.fx('wrong');
        break;
      case 'megaready':
        a.fx('ready');
        break;
      case 'mega':
        a.fx('mega');
        this.shake = 0.5;
        rig.cue('cheer');
        break;
      case 'giant':
        a.fx('giant');
        this.shake = 0.8;
        break;
      case 'home':
        a.fx('home');
        rig.cue('cheer');
        this.clearBubbles();
        this.landed = 0;
        this.confetti.burst(at(s0, R * 1.8), 140, R * 1.6, R * 2.4);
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
    const n = sim.saucers.length;
    const cx = sim.saucers.reduce((v, s) => v + s.x, 0) / n;
    let cz = sim.saucers.reduce((v, s) => v + s.z, 0) / n;
    // Look between the saucer and the bubbles, so that the question never hides an answer.
    if (sim.question && sim.bubbles.length) cz += (sim.bubbles[0].z - cz) * (this.canvas.clientHeight < 500 ? 1.05 : 0.6);
    const R = BEAM[sim.level];

    // Camera: above and behind, further away as the saucer grows.
    const finale = sim.phase !== 'fly';
    const k = 1 - Math.exp(-dt * (finale ? 1.6 : 4));
    const kd = 1 - Math.exp(-dt * 1.9);
    this.camT.x += ((finale ? cx * 0.5 : cx) - this.camT.x) * k;
    this.camT.z += ((finale ? cz * 0.5 : cz) - this.camT.z) * k;
    this.camT.y += (R * (finale ? 1.4 : 1.05) - this.camT.y) * kd;
    this.camD += (this.wantedDistance() - this.camD) * kd;
    this.shake = Math.max(0, this.shake - dt * 1.5);
    const el = finale ? 0.62 : 0.86;
    const sh = this.shake * this.shake * R * 0.35 * motion;
    this.camera.position.set(
      this.camT.x + Math.sin(this.t * 41) * sh,
      this.camT.y + Math.sin(el) * this.camD + Math.sin(this.t * 53) * sh,
      this.camT.z + Math.cos(el) * this.camD
    );
    this.camera.lookAt(this.camT);
    this.camera.near = Math.max(0.3, this.camD * 0.06);
    this.camera.far = this.camD * 4 + 260;
    this.camera.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.camD * 1.5;
    fog.far = this.camD * 4 + 120;

    const span = this.camD * 0.95;
    this.sun.position.set(this.camT.x + span * 0.5, span * 1.3, this.camT.z + span * 0.35);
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
    this.clouds.forEach((c, i) => (c.position.y += Math.sin(this.t * 0.4 + i) * dt * 0.4 * motion));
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
    const rig = this.ziggy.userData.rig;
    const s0 = sim.saucers[0];
    rig.lookAt(Math.max(-1, Math.min(1, s0.vx / (sim.speed + 0.01))) * 0.7, -0.15);
    rig.update(dt);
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
      ship.vel += ((want - ship.size) * 60 - ship.vel * 9) * dt;
      ship.size = Math.max(0.5, ship.size + ship.vel * dt);
      const y = this.shipY(ship, s) + Math.sin(this.t * 2.2 + i * 2) * ship.size * 0.05 * motion;
      const { root, body, rim, lights } = ship.model;
      root.position.set(s.x, y, s.z);
      root.scale.setScalar(ship.size * 0.78);
      const kt = 1 - Math.exp(-dt * 8);
      const v = sim.speed + 0.01;
      ship.tilt.x += ((s.vz / v) * 0.3 - ship.tilt.x) * kt;
      ship.tilt.y += ((-s.vx / v) * 0.34 - ship.tilt.y) * kt;
      body.rotation.set(ship.tilt.x, 0, ship.tilt.y);
      const b = Math.sin(s.bump * Math.PI) * 0.14 * (motion || 0.4);
      body.scale.set(1 + b, 1 - b, 1 + b);
      rim.rotation.y = this.t * (sim.mega > 0 ? 5 : 1.1) * (motion || 0.3);
      if (motion) lights.forEach((l, j) => l.scale.setScalar(1 + 0.35 * Math.max(0, Math.sin(this.t * 6 + j * 1.9))));

      const R = sim.beam;
      const u = ship.beam.material.uniforms;
      u.uTime.value = this.t * (motion ? (sim.mega > 0 ? 1.8 : 1) : 0.2);
      const target = flying ? (sim.mega > 0 ? 1.7 : 1) : 0;
      u.uPower.value += (target - u.uPower.value) * kt;
      ship.beam.visible = u.uPower.value > 0.02;
      const wide = ship.beam.scale.x + (R - ship.beam.scale.x) * kt;
      ship.beam.scale.set(wide, y - ship.size * 0.12, wide);
      ship.beam.position.set(s.x, 0.02, s.z);
      ship.spot.position.set(s.x, 0.1, s.z);
      ship.spot.scale.set(wide, 1, wide);
      ship.spot.visible = ship.beam.visible;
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
          if (it.wobble > 0) {
            const w = Math.sin(it.wobble * 22) * it.wobble * 0.16 * (motion || 0.4);
            rz = w;
            sy = 1 + Math.abs(w) * 0.5;
          }
        } else if (it.state === 'lift') {
          // Up the beam: a squash, then a spiral into the saucer.
          const s = sim.saucers[it.by];
          const e = it.t * it.t * (3 - 2 * it.t);
          const a = it.t * 5 + it.id;
          const wide = (1 - e) * 0.35 * it.size * (motion || 0.2);
          x = it.px + (s.x - it.px) * Math.min(1, e * 1.3) + Math.cos(a) * wide * it.t;
          z = it.pz + (s.z - it.pz) * Math.min(1, e * 1.3) + Math.sin(a) * wide * it.t;
          y += (this.shipY(this.ships[it.by], s) - this.ships[it.by].size * 0.4 - y) * e;
          size *= 1 - e * (it.type.cls === 7 ? 0.93 : 0.8);
          ry += it.t * 7 * (motion || 0.2);
          rx = Math.sin(it.t * 6) * 0.5 * motion;
          sy = 1 + Math.sin(it.t * Math.PI) * 0.35;
        } else {
          if (sim.phase === 'fly') continue;
          // The fountain: everybody flies home and lands with a bounce.
          const f = homeFlight(it.order, gone, sim.finaleT);
          if (f <= 0) continue;
          const s = sim.saucers[it.by];
          const y0 = this.shipY(this.ships[it.by], s);
          x = s.x + (it.hx - s.x) * f;
          z = s.z + (it.hz - s.z) * f;
          y += y0 * (1 - f) * (1 - f) + Math.sin(f * Math.PI) * (14 + it.size * 1.4);
          // Seen from far away, the little ones are drawn a bit bigger while they fly.
          size *= Math.min(1, f * 4) * (1 + Math.sin(f * Math.PI) * Math.max(0, 2.6 / it.size - 0.4));
          ry += (1 - f) * 9 * motion;
          rx = (1 - f) * 5 * motion;
          if (f >= 1) landed++;
        }
        o.position.set(x, y, z);
        o.rotation.set(rx, ry, rz);
        o.scale.set(size / Math.sqrt(sy), size * sy, size / Math.sqrt(sy));
        o.updateMatrix();
        if (size < this.camD * (this.lowPower ? 0.05 : 0.03)) k.far.setMatrixAt(nf++, o.matrix);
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
    const s = this.sim.saucers[0];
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
    (this.scene.background as THREE.Texture | null)?.dispose?.();
    for (const k of this.kinds) {
      k.mesh.dispose();
      k.far.dispose();
    }
    this.blobs.dispose();
    disposeTree(this.scene);
    this.dropEnv();
    this.renderer.dispose();
  }
}

export { FINALE_TIME, MAX_LEVEL };
