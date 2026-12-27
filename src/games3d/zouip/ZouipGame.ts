import * as THREE from 'three';
import { weakChip } from '@/lib/device-power';
import { FrameClock } from '../kit/clock';
import { disposeTree } from '../kit/look';
import { makeZiggy, type ZiggyActor } from '../kit/models';
import { rng } from '../kit/rng';
import { Confetti } from '../kart/fx';
import { makeRainbow } from '../kart/scenery';
import { ScarfTail } from '../kart/kart';
import { makeProp } from '../kart/props';
import { LID_STEPS, makeScarf } from '../ziggy/model';
import type { SoundGate } from '../kit/sound-gate';
import { ZouipAudio } from './audio';
import type { Paint, ZouipWorld } from './catalog';
import { Daylight, dayOf } from './day';
import { BEAM, DETAIL, FINALE_TIME, MAX_LEVEL, WORLD_RADIUS, ZouipSim, lighten, loadZouipEngine, type Saucer, type SaucerInput, type Wish, type ZouipEvent, type ZouipStats } from './engine';
import { MAP, dataTexture, groundColors, groundMap } from './ground';
import { scatter, slim } from './fx';
import type { BeamFx, CrowdFx, Look, SparkFx } from './look';
import { makeGlLook } from './look-gl';
import { itemGeometry, levelGeometry, makeGroundDecor, makeIsland, makeSaucer, makeTuft, soupOf, type SaucerModel } from './models';
import { QUALITY, Pace, firstQuality, keepQuality } from './quality';
import type { Band, Question } from './questions';

/**
 * Ziggy Zouip ! — the 3D scene. It only draws `ZouipSim`: the things (only
 * what the camera sees is sent, `Look.crowd`), saucers with their light beams,
 * soap bubbles with numbers, the fountain of the end. The flight lives in the
 * engine: if the graphics chip gives up, a new scene goes on with it.
 */

export interface ZouipState {
  phase: 'fly' | 'finale' | 'end';
  level: number;
  progress: number;
  energy: number;
  mega: boolean;
  caught: number;
  /** Rings left in the race, or 0. */
  rings: number;
  ringN: number;
  /** Stars caught in the shower, or -1 when there is none. */
  stars: number;
  wish: Wish | null;
  question: Question | null;
  paused: boolean;
  /** The child has steered for a moment: the gesture is understood. */
  steered: boolean;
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
  /** 'auto': WebGPU when the device has it. */
  graphics?: 'auto' | 'webgpu' | 'webgl';
  sound: SoundGate;
  /** 0–1 while the world is being built. */
  onProgress?: (done: number) => void;
  /** Go on with this flight (after `onGraphicsLost`). */
  flight?: Flight;
  /** The graphics chip gave up (another app took it…): go on with this flight on a new canvas. */
  onGraphicsLost?: (flight: Flight) => void;
}

/** A flight without its picture. */
export interface Flight {
  sim: ZouipSim;
  t: number;
  dayT: number;
  steered: number;
  paused: boolean;
}

/** The picture cannot be made this way: try again on a new canvas, more simply. */
export class GraphicsTrouble extends Error {
  override name = 'GraphicsTrouble';
}

/** One kind of thing: its levels of detail, and the width of its shadow. */
interface Model {
  levels: THREE.BufferGeometry[];
  foot: number;
}

/** An arrow with round corners, lying on the ground and pointing to +z; `grow` makes it fatter all around. */
function arrowShape(grow: number): THREE.BufferGeometry {
  const right: [number, number][] = [[0.56, 0.02], [0.22, 0.02], [0.22, -0.62]];
  const ring = [[0, 0.66] as [number, number], ...right, ...right.map(([x, y]) => [-x, y] as [number, number]).reverse()];
  const n = ring.length;
  // Every corner moves out along its two edges.
  const fat = ring.map(([x, y], i) => {
    const [ax, ay] = ring[(i + n - 1) % n];
    const [bx, by] = ring[(i + 1) % n];
    const [la, lb] = [Math.hypot(x - ax, y - ay), Math.hypot(bx - x, by - y)];
    const [ux, uy, vx, vy] = [-(y - ay) / la, (x - ax) / la, -(by - y) / lb, (bx - x) / lb];
    const k = grow / (1 + ux * vx + uy * vy);
    return new THREE.Vector2(x + (ux + vx) * k, y + (uy + vy) * k);
  });
  const shape = new THREE.Shape();
  fat.forEach((c, i) => {
    const near = (to: THREE.Vector2) => c.clone().lerp(to, Math.min(0.45, (0.09 + grow * 0.6) / c.distanceTo(to)));
    const [a, b] = [near(fat[(i + n - 1) % n]), near(fat[(i + 1) % n])];
    if (i) shape.lineTo(a.x, a.y);
    else shape.moveTo(a.x, a.y);
    shape.quadraticCurveTo(c.x, c.y, b.x, b.y);
  });
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 5).rotateX(Math.PI / 2);
}

/** Lets the page breathe (the loading picture keeps moving, a tap is heard). */
const breathe = () =>
  new Promise<void>((done) => {
    const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (s?.yield) void s.yield().then(done);
    else setTimeout(done, 0);
  });

/** Every model of a world, in small slices of work. */
async function buildModels(world: ZouipWorld, tell: (done: number) => void): Promise<Model[]> {
  const out: Model[] = [];
  let since = performance.now();
  for (const t of world.items) {
    const full = itemGeometry(t.model, t.golden);
    const b = full.boundingBox!;
    const light = lighten(soupOf(full));
    out.push({ levels: DETAIL.map((_, level) => levelGeometry(light, level)), foot: Math.min(1.25, ((b.max.x - b.min.x + b.max.z - b.min.z) / 2) * 0.95) });
    light.free();
    full.dispose();
    if (performance.now() - since < 14) continue;
    tell(out.length / world.items.length);
    await breathe();
    since = performance.now();
  }
  return out;
}

interface Ship {
  model: SaucerModel;
  beam: BeamFx;
  ribbon: ReturnType<Look['ribbon']>;
  halo: ReturnType<Look['halo']>;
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
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(46, 1, 0.3, 900);
  private clock = new FrameClock();
  private raf = 0;
  private running = false;
  private paused = false;
  private wantMusic = true;
  private gone = false;
  private bound = 0;
  private lowPower: boolean;
  private audio: ZouipAudio;
  private resize: ResizeObserver;

  private crowd: CrowdFx;
  private ships: Ship[] = [];
  private ziggy: ZiggyActor;
  private scarf = new ScarfTail();
  private shared: Look['shared'];
  private sparks: SparkFx;
  private waves: ReturnType<Look['waves']>;
  private flakes: ReturnType<Look['flakes']> | null = null;
  private meadow: ReturnType<NonNullable<Look['meadow']>> | null = null;
  private rainbow: THREE.Group;
  private day: Daylight;
  private dayT = 0;
  private hemi = new THREE.HemisphereLight();
  private hemiPower = 1;
  private front = new THREE.DirectionalLight('#fff6ea', 0.5);
  private fireflies: ReturnType<Look['flakes']> | null = null;
  private rings: { m: THREE.Mesh; core: THREE.Mesh; pop: number }[] = [];
  private stars: THREE.InstancedMesh;
  private groundTex: THREE.Texture | null = null;
  private tufts: THREE.InstancedMesh[] = [];
  private wings: [THREE.InstancedMesh, THREE.InstancedMesh] | null = null;
  /** The look at the horizon when the sky opens, 1 → 0. */
  private vista = 0;
  private starTmp = { x: 0, z: 0, y: 0, seen: false };
  private shower = false;
  private falling = 0;
  /** Opening shot 0–1 (1 = flying view), closing shot 0–1 (1 = close to Ziggy). */
  private opening = 0;
  private closing = 0;
  /** 0 → 1: the saucer goes back above the island for the end. */
  private homing = 0;
  private roll = 0;
  private lead = new THREE.Vector2();
  private lastTry = 0;
  private boom = 0;
  private partyAt = 0;

  private sun = new THREE.DirectionalLight('#fff4dc', 2.3);
  private confetti: Confetti;
  private bubbles: ReturnType<ZouipGame['makeBubble']>[];
  private arrow: THREE.Group;
  /** Where the arrow is around the saucer (an angle), and on which side it waits when the thing is straight ahead. */
  private arrowAt = 0;
  private arrowSide = 1;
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
  private finished = false;
  /** Seconds during which the child really steered. */
  private steered = 0;
  private quality = 0;
  private pace = new Pace();
  private frame = 0;
  private touch = false;
  private buzzed = 0;
  private o = new THREE.Object3D();
  private planes = new Float32Array(24);
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private tint = new THREE.Color();

  /** Loads the engine (Rust) and the best graphics of this device, builds the world, and prepares every shader. */
  static async create(canvas: HTMLCanvasElement, opts: ZouipGameOptions, cb: ZouipCallbacks): Promise<ZouipGame> {
    const tell = (done: number) => opts.onProgress?.(done);
    await loadZouipEngine();
    tell(0.1);
    let look: Look | null = null;
    let game: ZouipGame | null = null;
    let lost = false;
    try {
      const strong = !weakChip();
      const want = opts.graphics ?? 'auto';
      if (want === 'webgpu' || (want === 'auto' && strong)) look = 'gpu' in navigator ? await (await import('./look-gpu')).makeGpuLook(canvas, opts.world, want === 'webgpu') : null;
      look ??= makeGlLook(canvas, opts.world, strong);
      look.onLost = () => (lost = true);
      tell(0.18);
      const models = await buildModels(opts.world, (done) => tell(0.18 + done * 0.42));
      game = new ZouipGame(canvas, look, models, opts, cb);
      tell(0.62);
      await game.tuneUp();
      tell(0.72);
      game.follow();
      game.draw(1 / 60); // the camera, the lights and the saucer in their first place
      await look.warmUp(game.scene, game.camera);
      if (lost) throw new Error('lost');
    } catch (e) {
      // The flight of a broken picture stays good for the next one.
      if (game) game.dispose(Boolean(opts.flight));
      else look?.dispose();
      throw new GraphicsTrouble(e instanceof Error ? e.message : String(e));
    }
    const ready = game;
    look.onLost = () => ready.lose();
    tell(1);
    if (!game.gone) game.begin();
    return game;
  }

  private constructor(private canvas: HTMLCanvasElement, readonly look: Look, models: Model[], private opts: ZouipGameOptions, private cb: ZouipCallbacks) {
    const { world, seed, flight } = opts;
    this.lowPower = !look.rich;
    const { renderer } = look;
    renderer.toneMapping = THREE.NeutralToneMapping;
    // No full-screen bloom in WebGL: it veiled the colours in white and halved the frame rate. Lamps, sparks and the beam carry their own glow.
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = look.rich;
    this.shared = look.shared;
    this.shared.uBeamColor.value.set(opts.paint.beam);
    this.audio = new ZouipAudio(opts.sound, world.id);
    this.sparks = look.sparks();
    this.waves = look.waves();

    const sunColor = world.id === 'neige' ? '#e6f0ff' : world.id === 'ville' ? '#ffe2bd' : world.id === 'espace' ? '#e9dcff' : '#fff1d4';
    this.day = new Daylight(world, sunColor);
    const r = rng(seed + 5);
    this.buildWorld(world, r);
    this.confetti = new Confetti(this.lowPower ? 140 : 280);
    this.scene.add(look.sky(), this.confetti.mesh, this.sparks.object, this.waves.group);

    // The saucers: Ziggy in the first, a friend in the second.
    this.ziggy = makeZiggy({ lowPower: this.lowPower });
    this.trueGreen();
    this.ziggy.userData.model.body.add(makeScarf(this.lowPower), this.scarf.mesh);
    const rig = this.ziggy.userData.rig;
    rig.seated = true;
    rig.mood = 'excited';
    rig.energy = opts.reduceMotion ? 0.4 : 1;
    rig.heartGain = 0.55;
    for (let i = 0; i < (flight?.sim.saucers.length ?? opts.players); i++) this.ships.push(this.makeShip(i));
    look.environment(this.scene, this.ziggy);

    // The engine comes last: making models lighter may move its memory.
    this.sim = flight?.sim ?? new ZouipSim(world, { seed, band: opts.band, level: opts.level, players: opts.players, album: opts.album, foot: models.map((m) => m.foot) });
    this.sim.refresh();
    const { first, count, matrices, version } = this.sim;
    this.crowd = look.crowd(
      models.map(({ levels }, i) => ({ levels, first: first[i], places: first[i + 1] - first[i], golden: Boolean(world.items[i].golden) })),
      count,
      matrices
    );
    this.bound = version;
    this.scene.add(...this.crowd.objects);

    // Everything that shows up later is here from the start, hidden: its shaders are prepared with the others.
    this.stars = this.makeStars();
    this.makeRings();
    this.arrow = this.makeArrow();
    this.bubbles = [0, 1, 2].map(() => this.makeBubble());
    this.rainbow = makeRainbow(76);
    this.rainbow.position.set(0, -14, -86);
    this.rainbow.visible = false;
    this.scene.add(this.arrow, this.rainbow);

    this.quality = firstQuality(look.kind, look.rich);
    this.resize = new ResizeObserver(() => {
      if (this.gone) return;
      this.fit();
      // A new size wipes the picture: drawn again at once (a turned phone, even during a pause).
      if (this.paused || this.running) this.look.render(this.scene, this.camera, 0);
    });
    this.resize.observe(canvas.parentElement ?? canvas);
    this.applyQuality();
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('pointerleave', this.onLeave);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    if (flight) this.takeOver(flight);
    else rig.cue('wave');
    this.camD = this.wantedDistance();
    const s0 = this.sim.saucers[0];
    this.camT.set(flight ? s0.x : 0, BEAM[this.sim.level], flight ? s0.z : 1.5);
    if (opts.reduceMotion || flight) this.opening = 1;
  }

  /** What would make the flight stutter later is worked out now, in small slices: the instruments, the animals' voices, every blink of Ziggy. */
  private async tuneUp() {
    const { audio, opts } = this;
    const { eyes } = this.ziggy.userData.model;
    function* work() {
      yield* audio.prepare(opts.world.items.map((i) => i.voice));
      for (const eye of eyes) {
        for (let q = 0; q <= LID_STEPS; q++) {
          eye.setOpen(q / LID_STEPS, false);
          yield;
        }
        eye.setOpen(1, true);
        // Half closed for the hidden first image: the eyelids' shader is prepared too.
        eye.setOpen(0.5, false);
      }
    }
    await breathe();
    let since = performance.now();
    for (const _ of work()) {
      if (performance.now() - since < 14) continue;
      await breathe();
      since = performance.now();
    }
  }

  /** The engine's memory may have moved: the picture reads it where it is now. */
  private follow() {
    this.sim.refresh();
    if (this.sim.version === this.bound) return;
    this.bound = this.sim.version;
    this.crowd.bind(this.sim.matrices);
  }

  /** Goes on exactly where the lost picture stopped. */
  private takeOver(f: Flight) {
    this.t = f.t;
    this.dayT = f.dayT;
    this.steered = f.steered;
    const { sim } = this;
    this.shower = sim.starN > 0;
    this.falling = sim.starCount;
    this.audio.layers = sim.level;
    if (sim.question) this.showBubbles();
    this.ships.forEach((sh, i) => {
      sh.size = BEAM[sim.level];
      [sh.x, sh.z] = [sim.saucers[i].x, sim.saucers[i].z];
    });
    if (sim.phase !== 'fly') {
      this.homing = 1;
      this.rainbow.visible = true;
    }
    if (sim.phase === 'end') {
      this.finished = true;
      this.closing = 1;
    }
  }

  /** The graphics chip gave up: the flight goes on elsewhere. */
  private lose() {
    if (this.gone) return;
    const flight: Flight = { sim: this.sim, t: this.t, dayT: this.dayT, steered: this.steered, paused: this.paused };
    this.dispose(true);
    this.opts.onGraphicsLost?.(flight);
  }

  /** After the shaders are ready: listens, waves, and off we go. */
  private begin() {
    this.emit(true);
    if (!document.hidden) this.start();
    this.audio.startMusic();
    if (!this.wantMusic) this.audio.stopMusic();
  }

  /* ───────────── World ───────────── */

  private buildWorld(world: ZouipWorld, r: () => number) {
    const s = this.scene;
    const space = world.id === 'espace';
    s.fog = new THREE.Fog(world.fog, 60, 260);
    this.hemi.color.set(space ? '#cbb8ff' : '#ffffff');
    this.hemi.groundColor.set(world.ground[1]);
    this.hemiPower = this.look.rich ? (space ? 1 : 0.6) : space ? 1.5 : 1.15;
    // A soft light from the front: faces are never in the shade.
    this.front.position.set(-0.25, 0.7, 1);
    s.add(this.hemi, this.front);
    this.sun.castShadow = !this.lowPower;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 5;
    s.add(this.sun, this.sun.target);

    // A floating island: its painted ground, and layers of earth below.
    const R = WORLD_RADIUS + 5;
    const { look } = this;
    const { group: decor, ponds, bare, lawns, craters } = makeGroundDecor(world, WORLD_RADIUS, r);
    if (world.id === 'jardin' || world.id === 'neige') {
      // Springs near the edge, falling into the clouds.
      const falls = [1.15, 2.2, 3.9, 5.6].map((angle, i) => ({ angle: angle + (r() - 0.5) * 0.3, width: 5 + (i % 2) * 2.5 }));
      for (const f of falls) {
        const [x, z] = [Math.cos(f.angle) * (WORLD_RADIUS - 1), Math.sin(f.angle) * (WORLD_RADIUS - 1)];
        ponds.push({ x, z, rx: f.width * 0.75, rz: f.width * 0.75 });
        bare.push({ x, z, rx: f.width * 0.9, rz: f.width * 0.9 });
      }
      s.add(look.falls(falls, R));
    }
    this.groundTex = dataTexture(groundMap(world, { ponds, lawns, craters }, r), MAP, false);
    const top = new THREE.Mesh(
      new THREE.CircleGeometry(R + 0.2, 96).rotateX(-Math.PI / 2),
      look.toy({ plain: true, ground: { world: world.id, map: this.groundTex, colors: groundColors(world), rich: look.rich }, extra: { vertexColors: false, color: '#ffffff', polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 } })
    );
    top.receiveShadow = true;
    top.renderOrder = -2;
    s.add(top);
    if (world.id !== 'plage') s.add(new THREE.Mesh(makeIsland(world, R, r), look.toy({ plain: true, extra: { side: THREE.DoubleSide } })));
    // Painted in order on the ground, without depth: no flicker from high above.
    decor.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      (m.material as THREE.Material).dispose();
      m.material = look.toy({ plain: true, grain: true, extra: { depthWrite: false } });
      m.renderOrder = -1; // on the mesh only: on a Group it would sort the whole group first
      m.castShadow = false;
      m.receiveShadow = true;
    });
    s.add(decor);
    if (ponds.length) {
      const ice = world.id === 'neige';
      const water = look.water(ponds, ice ? { deep: '#5aa7ea', light: '#bfe8ff' } : { deep: '#1597d4', light: '#7fe9f2' }, { y: 0.14 });
      water.renderOrder = -0.5;
      s.add(water);
    }
    if (look.meadow && (world.id === 'jardin' || world.id === 'ville')) {
      this.meadow = look.meadow(bare, world.id === 'ville' ? lawns : null);
      s.add(this.meadow.object);
    }
    // Tufts of grass, shells, lumps of snow, crystals. In town, grass on the lawns only.
    const town = world.id === 'ville';
    const n = this.meadow ? 0 : this.lowPower ? 420 : world.id === 'jardin' ? 2200 : 900;
    const places: THREE.Matrix4[] = [];
    for (let i = 0; i < n; i++) {
      const a = r() * TAU;
      const lawn = town ? lawns[i % lawns.length] : null;
      const d = lawn ? Math.sqrt(r()) * lawn.rx * 0.95 : r() ** 0.65 * (WORLD_RADIUS + 2);
      const [x, z] = [(lawn?.x ?? 0) + Math.cos(a) * d, (lawn?.z ?? 0) + Math.sin(a) * d];
      if (!lawn && bare.some((q) => Math.hypot((x - q.x) / q.rx, (z - q.z) / q.rz) < 1.05)) continue;
      this.o.position.set(x, 0.02, z);
      this.o.rotation.set(0, r() * TAU, 0);
      this.o.scale.setScalar((0.7 + r() * 0.8) * (0.8 + Math.hypot(x, z) / 45));
      this.o.updateMatrix();
      places.push(this.o.matrix.clone());
    }
    const cell = look.kind === 'webgl' ? 30 : 400;
    this.tufts = scatter(makeTuft(world.id), look.toy({ plain: true, wind: town || world.id === 'jardin' }), places, (p) => `${Math.floor(p.x / cell)} ${Math.floor(p.z / cell)}`);
    for (const t of this.tufts) t.receiveShadow = true;
    if (n) s.add(...this.tufts);
    if (world.id === 'plage') {
      const sea = look.water([{ x: 0, z: 0, rx: 460, rz: 460 }], { deep: '#12a5cf', light: '#6fe6ea' }, { y: -1.3, foam: false, scale: 0.35 });
      const lagoon = look.water([{ x: 0, z: 0, rx: R + 9, rz: R + 9 }], { deep: '#3fd0dd', light: '#c4fbf6' }, { y: -0.7, scale: 0.6, shore: 0.09 });
      sea.renderOrder = -4;
      lagoon.renderOrder = -3;
      s.add(sea, lagoon);
    }
    if (world.id === 'neige' || world.id === 'espace') {
      // Snowflakes, or little lights floating around.
      this.flakes = world.id === 'neige' ? look.flakes('#ffffff', 0.12) : look.flakes('#ffe9a8', -0.02);
      s.add(this.flakes.object);
    }

    // Puffy clouds below and around the island.
    if (world.id !== 'plage') {
      this.clouds = look.clouds(R, this.lowPower ? 36 : 96, r);
      s.add(this.clouds);
    }
    if (world.id !== 'espace') {
      this.fireflies = look.flakes('#ffd84a', -0.012, 0.55);
      s.add(this.fireflies.object);
      this.makeBirds();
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
    const { look } = this;
    const model = makeSaucer(paint, (c, p) => look.lamp(c, p));
    const hull = model.body.children[0].children[0] as THREE.Mesh;
    hull.geometry = slim(hull.geometry, 0);
    (hull.material as THREE.Material).dispose();
    hull.material = look.toy({ still: true, varnish: true, roughness: paint.id === 'or' ? 0.18 : 0.32, metalness: paint.id === 'or' ? 0.8 : 0.1 });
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
        if (m.isMesh && m.geometry.getAttribute('color')) m.material = look.toy();
      });
      model.seat.add(cat);
    }
    // The shadow only needs the big shapes: the hull (a plain disc does it), the head, the body, the antennas.
    model.root.updateMatrixWorld(true);
    model.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry.getAttribute('position')) return;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      m.castShadow = !this.lowPower && m !== hull && !(m.material as THREE.Material).transparent && m.geometry.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis() > 0.17;
    });
    if (!this.lowPower) {
      const disc = new THREE.Mesh(new THREE.SphereGeometry(1.17, 28, 6).scale(1, 0.2, 1), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
      disc.castShadow = true;
      model.body.add(disc);
    }
    const beam = look.beam(paint.beam);
    const halo = look.halo(model.lamps.at, model.lamps.colors);
    model.rim.add(halo.object);
    const ribbon = look.ribbon(paint.lights[0] === '#ffffff' ? paint.beam : paint.lights[0]);
    this.scene.add(model.root, beam.cone, beam.spot, ribbon.mesh);
    return { model, beam, ribbon, halo, x: 0, z: 1.5, size: BEAM[1], vel: 0, tilt: new THREE.Vector2() };
  }

  /** Falling stars of the showers. */
  private makeStars(): THREE.InstancedMesh {
    const g = itemGeometry('p:star');
    g.translate(0, -0.5, 0);
    const m = new THREE.InstancedMesh(g, this.look.toy({ roughness: 0.25, extra: { emissive: '#ffb300', emissiveIntensity: 0.75 } }), 40);
    m.frustumCulled = false;
    m.visible = false;
    this.scene.add(m);
    return m;
  }

  /** The rings of a race: a golden hoop and a veil of light in it. */
  private makeRings() {
    const hoop = new THREE.TorusGeometry(1, 0.075, 14, 56);
    const veil = new THREE.RingGeometry(0.72, 0.95, 48);
    for (let i = 0; i < 8; i++) {
      const c = PARTY[i % PARTY.length];
      const m = new THREE.Mesh(hoop, this.look.lamp(c, 1.15));
      const core = new THREE.Mesh(veil, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, fog: false }));
      core.renderOrder = 3;
      m.add(core);
      m.visible = false;
      this.scene.add(m);
      this.rings.push({ m, core, pop: 0 });
    }
  }

  /** A few birds around the island; they sleep at night. */
  private makeBirds() {
    const n = this.lowPower ? 7 : 16;
    const wing = (side: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.42, 0, 0, -0.3, side * 0.62, 0.02, 0, side * 1.25, 0, -0.42], 3));
      g.setIndex(side > 0 ? [0, 2, 1, 2, 3, 1] : [0, 1, 2, 2, 1, 3]);
      g.computeVertexNormals();
      const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#8fa6c8', emissiveIntensity: 0.4, side: THREE.DoubleSide }), n);
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    };
    this.wings = [wing(-1), wing(1)];
  }

  /** The arrow that shows the way: a flat sticker with a thick outline, like the letters of "ZOUIP", drawn over everything. */
  private makeArrow(): THREE.Group {
    const g = new THREE.Group();
    const spin = new THREE.Group();
    const layers: [grow: number, color: string][] = [
      [0.13, '#4a2a9c'],
      [0.055, '#ffffff'],
      [0, '#ffc81f'],
    ];
    layers.forEach(([grow, color], i) => {
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
      const layer = new THREE.Mesh(arrowShape(grow), m);
      layer.renderOrder = 6 + i;
      spin.add(layer);
    });
    // Leaning towards the camera: a flat arrow would be squashed when the saucer is small and the camera low.
    g.rotation.x = 0.6;
    g.add(spin);
    g.visible = false;
    return g;
  }

  /** A soap bubble for a number. Three are made at the start and painted again for each question. */
  private makeBubble() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const ball = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
    ball.renderOrder = 8;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false }));
    ring.renderOrder = 2;
    const root = new THREE.Group();
    root.add(ball, ring);
    root.visible = false;
    this.scene.add(root);
    this.paintBubble({ canvas: c, tex }, 0); // an empty canvas cannot be sent to the graphics chip
    return { root, ball, ring, tex, canvas: c };
  }

  private paintBubble(b: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }, value: number) {
    const g = b.canvas.getContext('2d')!;
    g.clearRect(0, 0, 256, 256);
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
    b.tex.needsUpdate = true;
  }

  private showBubbles() {
    this.sim.bubbles.forEach((b, i) => this.paintBubble(this.bubbles[i], b.value));
  }

  /* ───────────── Controls ───────────── */

  private fit() {
    const el = this.canvas.parentElement ?? this.canvas;
    const w = el.clientWidth || 800;
    const h = el.clientHeight || 600;
    this.look.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.look.resized(h * this.look.renderer.getPixelRatio(), this.camera.fov);
  }

  private applyQuality() {
    const q = QUALITY[this.quality];
    this.look.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    this.look.effects(q.effects);
    // Shadows fade out rather than being switched off: every shader would have to be prepared again.
    const { shadow } = this.sun;
    shadow.autoUpdate = q.shadows === 1;
    shadow.intensity = q.shadows ? 1 : 0;
    this.fit();
  }

  private onDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture?.(e.pointerId);
    this.touch = e.pointerType === 'touch';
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
    } else if (!this.paused) {
      this.audio.setPaused(false);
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
    this.wantMusic = on;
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
    // Nothing moves: the picture stays, the battery rests.
    if (p) this.stop();
    else this.start();
  }
  /** A tiny buzz in the hand (Android), never with reduced motion. */
  private buzz(pattern: number | number[], gap = 0) {
    if (!this.touch || this.opts.reduceMotion || this.t - this.buzzed < gap) return;
    this.buzzed = this.t;
    navigator.vibrate?.(pattern);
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
    // Before the picture: changing its size wipes it.
    if (this.opening >= 1) this.adapt(raw);
    this.t += dt;
    // Fixed steps: the same game at 30 or 120 images per second.
    this.acc += dt;
    const inputs = this.inputs();
    if (inputs.some((d) => Math.hypot(d.dx, d.dz) > 0.25)) this.steered += dt;
    const n = Math.floor(this.acc * 60);
    if (n) {
      this.acc -= n / 60;
      this.sim.step(n, inputs);
    }
    for (const e of this.sim.drain()) this.react(e);
    if (this.gone) return;
    this.draw(dt);
    this.hudT -= dt;
    if (this.hudT <= 0) this.emit();
    if (++this.frame % 2 === 0 && QUALITY[this.quality].shadows === 2) this.sun.shadow.needsUpdate = true;
    this.look.render(this.scene, this.camera, dt);
  };

  private adapt(raw: number) {
    const step = this.pace.tick(raw);
    if (!step) return;
    const q = Math.min(QUALITY.length - 1, Math.max(0, this.quality + step));
    if (q === this.quality) return;
    this.quality = q;
    keepQuality(this.look.kind, q);
    this.applyQuality();
  }

  private emit(force = false) {
    this.hudT = 0.1;
    const s = this.sim;
    const gates = s.gates;
    const st: ZouipState = {
      phase: s.phase,
      level: s.level,
      progress: Math.round(s.progress * 50) / 50,
      energy: Math.round(s.energy * 20) / 20,
      mega: s.mega > 0,
      caught: s.caught,
      rings: gates.filter((g) => !g.done).length,
      ringN: gates.length,
      stars: this.shower ? this.falling : -1,
      wish: s.wish ? { ...s.wish } : null,
      question: s.question,
      paused: this.paused,
      steered: this.steered > 0.9,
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
        if (e.item.type.alive || e.item.type.cls >= 4 || e.combo % 4 === 0) a.voice(e.item.type.voice, e.item.type.cls);
        const sh = this.ships[e.by];
        const y = sh.size * (ALT - 0.3);
        const big = Math.min(1.4, e.item.size / R + 0.45);
        // Stars burst out of the hatch.
        this.sparks.emit(sh.x, y, sh.z, now, { color: e.item.type.golden ? ['#ffd23f', '#fff6c9'] : PARTY, n: Math.round((5 + big * 6) * party), size: R * 0.26 * big, speed: R * 2.2, up: R * 0.8, gravity: R * 3, life: 0.7, kind: 1 });
        this.sparks.emit(sh.x, y, sh.z, now, { color: this.opts.paint.beam, n: Math.round(6 * party), size: R * 0.5, speed: R * 1.6, life: 0.4 });
        this.buzz(e.item.type.cls >= this.sim.level ? 14 : 7, 0.09);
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
        this.buzz([20, 30, 35]);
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
        this.showBubbles();
        break;
      case 'right':
        a.fx('right');
        rig.cue('love');
        this.boom = 0.6;
        this.confetti.burst(at(s0, R * 1.5), 80, R * 1.4, R * 2.2);
        this.waves.open(s0.x, 0.3, s0.z, R * 4, '#8ce99a', 1, 1.8);
        this.sparks.emit(s0.x, R * ALT, s0.z, now, { color: PARTY, n: Math.round(70 * party), size: R * 0.4, speed: R * 4, up: R, gravity: R * 2, life: 1.5, kind: 1 });
        this.buzz([15, 40, 15]);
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
        this.buzz([60, 40, 90]);
        this.shake = 1;
        this.waves.open(e.item.x, 0.3, e.item.z, R * 2.6, '#ffffff', 1.4, 1.6);
        this.sparks.emit(e.item.x, 0.4, e.item.z, now, { color: '#fff3dc', n: Math.round(50 * party), size: R * 0.32, speed: R * 1.4, ring: e.item.size * 0.45, flat: true, up: 1, life: 1.6, kind: 2 });
        break;
      case 'sky':
        // Up we go: the horizon, the first stars, and the islands of the sky.
        a.fx('sky');
        a.mood = 'night';
        this.vista = 1;
        this.shake = 0.7;
        this.boom = 1;
        PARTY.forEach((c, i) => this.waves.open(s0.x, 0.4 + i * 0.2, s0.z, R * (2 + i * 1.3), c, 1 + i * 0.25, 1.7));
        this.confetti.burst(at(s0, R * 1.8), 120, R * 1.4, R * 2);
        this.sparks.emit(s0.x, R * ALT, s0.z, now, { color: PARTY, n: Math.round(80 * party), size: R * 0.34, speed: R * 4, up: R * 1.4, gravity: R * 1.6, life: 1.8, kind: 1 });
        break;
      case 'race':
        a.fx('wish');
        if (!rig.busy) rig.cue('jump');
        break;
      case 'gate': {
        a.gate(e.left);
        // The one that was just passed is the closed one nearest to a saucer.
        const g = this.sim.gates.map((q, i) => ({ ...q, i })).filter((q) => q.done && !this.rings[q.i].pop);
        for (const q of g) {
          this.rings[q.i].pop = 1;
          this.waves.open(q.x, R * ALT, q.z, R * 2.2, PARTY[q.i % PARTY.length], 0.5, 1.5);
          this.sparks.emit(q.x, R * ALT, q.z, now, { color: ['#ffffff', PARTY[q.i % PARTY.length]], n: Math.round(26 * party), size: R * 0.28, speed: R * 2.6, ring: R, up: R * 0.4, gravity: R, life: 0.9, kind: 1 });
        }
        break;
      }
      case 'racewon':
        a.fx('right');
        rig.cue('cheer');
        this.boom = 0.6;
        this.rings.forEach((q) => (q.pop = 1));
        this.confetti.burst(at(s0, R * 1.5), 90, R * 1.4, R * 2.2);
        break;
      case 'shower':
        this.shower = true;
        this.falling = 0;
        a.fx('gold');
        if (!rig.busy) rig.cue('cheer');
        break;
      case 'star':
        this.falling = e.count;
        a.star(e.count);
        this.sparks.emit(s0.x, R * 0.8, s0.z, now, { color: ['#ffd23f', '#fff6c9'], n: Math.round(10 * party), size: R * 0.3, speed: R * 2, up: R, gravity: R * 2, life: 0.7, kind: 1 });
        break;
      case 'showerend':
        this.shower = false;
        break;
      case 'home':
        a.fx('home');
        rig.cue('cheer');
        a.mood = 'home';
        this.shower = false;
        this.buzz([40, 60, 40, 60, 80]);
        this.boom = 1;
        this.confetti.burst(at(s0, R * 1.8), 140, R * 1.6, R * 2.4);
        PARTY.slice(0, 4).forEach((c, i) => this.waves.open(s0.x, R * ALT, s0.z, R * (1.2 + i * 0.6), c, 0.9 + i * 0.25, 0.8));
        this.rainbow.visible = true;
        this.rainbow.scale.setScalar(0.05);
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

  /* ───────────── Drawing ───────────── */

  private wantedDistance(): number {
    const R = BEAM[this.sim.level];
    let d = R * 8 + 4;
    if (this.camera.aspect < 0.9) d *= 1.18;
    const [a, b] = this.sim.saucers;
    if (b) d = Math.max(d, (Math.hypot(a.x - b.x, a.z - b.z) * 1.5 + R * 6) / Math.min(1, this.camera.aspect));
    // The three bubbles must fit, even on a narrow phone.
    if (this.sim.question) d = Math.max(d * 1.3, (R * 3) / (Math.tan((23 * Math.PI) / 180) * this.camera.aspect));
    if (this.sim.gates.length) d *= 1.3;
    if (this.sim.phase !== 'fly') d = this.camera.aspect < 0.9 ? 330 : 250;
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
      if (sim.phase !== 'fly') {
        // For the big fountain, the saucer comes back above the island.
        const q = Math.min(1, this.homing);
        const e = q * q * (3 - 2 * q);
        sh.x *= 1 - e;
        sh.z = sh.z * (1 - e) + 6 * e;
        if (n > 1) sh.x += (i ? 20 : -20) * e;
      }
    });
    if (sim.phase !== 'fly') this.homing += dt / 2.4;
    this.light(dt);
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
    // On a phone held sideways, a little higher: Ziggy's antennas stay under the bar.
    const high = this.canvas.clientHeight < 480 && !sim.question ? 1.8 : 1.05;
    this.camT.y += (R * (finale ? 1.4 : high) - this.camT.y) * kd;
    this.camD += (this.wantedDistance() - this.camD) * kd;
    this.shake = Math.max(0, this.shake - dt * 1.5);
    this.boom = Math.max(0, this.boom - dt * 1.8);
    if (this.opening < 1) this.opening = Math.min(1, this.opening + dt / OPENING);
    this.closing += ((sim.phase === 'end' ? 1 : 0) - this.closing) * (1 - Math.exp(-dt * 1.7));
    this.vista = Math.max(0, this.vista - dt / 4.2);
    const wide = Math.sin(Math.min(1, this.vista) * Math.PI) ** 0.8 * motion;
    const el = (finale ? 0.5 : 0.78) - wide * 0.52;
    // The close-up on Ziggy, blended in at the start and at the end.
    const op = 1 - this.opening;
    const near = Math.max(op * op * (3 - 2 * op), motion ? this.closing : 0);
    const y0 = lead.size * ALT;
    const portrait = this.camera.aspect < 0.9;
    const closeD = lead.size * (portrait ? (this.closing > 0.01 ? 7.6 : 5.6) : this.closing > 0.01 ? 4.8 : 4.1);
    const mixTo = (a: number, b: number) => a + (b - a) * near;
    const d = mixTo(this.camD * (1 + wide * 0.35), closeD);
    const e = mixTo(el, this.closing > 0.01 ? 0.3 : 0.2);
    const az = near * (this.closing > 0.01 ? Math.sin(this.t * 0.35) * 0.35 : 0.75 * op);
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
    this.camera.far = this.camD * 4 + 900;
    this.camera.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.camD * 1.6;
    fog.far = this.camD * 4.5 + 240;

    const span = this.camD * 0.95;
    // A low sun in the evening: long shadows.
    const low = this.day.light.gold;
    this.sun.position.set(this.camT.x + span * (0.6 + low * 0.55), span * (1.25 - low * 0.6), this.camT.z + span * (0.75 + low * 0.15));
    this.sun.target.position.copy(this.camT);
    const sc = this.sun.shadow.camera;
    if (!this.lowPower && Math.abs(sc.right - span) > span * 0.04) {
      Object.assign(sc, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: span * 4 });
      sc.updateProjectionMatrix();
    }

    this.drawShips(dt, motion);
    this.drawItems(motion);
    this.drawBubbles(motion);
    this.drawRings(dt, motion);
    this.drawStars(motion);
    this.drawBirds();
    this.drawArrow(motion, dt);
    this.waves.update(dt);
    if (this.clouds) this.clouds.rotation.y += dt * 0.006 * motion;
    if (this.rainbow.visible) this.rainbow.scale.setScalar(Math.min(1, this.rainbow.scale.x + dt * 0.8));
    if (finale && sim.phase === 'finale' && this.t > this.partyAt) {
      // Fireworks behind the island while everybody flies home.
      this.partyAt = this.t + (this.lowPower ? 0.75 : 0.38);
      const c = PARTY[Math.floor(Math.random() * PARTY.length)];
      const x = (Math.random() - 0.5) * 240;
      const y = 40 + Math.random() * 60;
      const z = -70 - Math.random() * 60;
      this.sparks.emit(x, y, z, this.t, { color: [c, c, '#ffe9a8'], n: this.lowPower ? 22 : 54, size: 7, speed: 42, gravity: 12, life: 1.5, kind: 0 });
      this.sparks.emit(x, y, z, this.t, { color: c, n: this.lowPower ? 6 : 14, size: 6, speed: 26, gravity: 10, life: 1.3, kind: 1 });
    }
    this.flakes?.update(this.camT, this.camD, dt, motion);
    const dark = this.day.light.night;
    this.fireflies?.update(this.camT, this.camD, dt, motion, Math.max(0, dark - 0.25) * 0.9);
    this.meadow?.update(this.camT, this.camD);
    // From high above, a tuft is smaller than a pixel.
    for (const t of this.tufts) t.visible = this.camD < 135;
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
      const want = sim.phase === 'fly' ? BEAM[sim.level] * (sim.mega > 0 ? 1.12 : 1) : 17;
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

      ship.halo.size(ship.size * (0.62 + 0.1 * Math.sin(this.t * 5) * motion));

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
    const { sim } = this;
    this.camera.updateMatrixWorld();
    const gpu = this.look.kind === 'webgpu';
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse), gpu ? THREE.WebGPUCoordinateSystem : THREE.WebGLCoordinateSystem);
    this.frustum.planes.forEach((p, i) => this.planes.set([p.normal.x, p.normal.y, p.normal.z, p.constant], i * 4));
    // The engine chooses what is visible and how detailed, and writes every matrix. A lighter model is used when its
    // difference is smaller than about half a pixel.
    const perUnit = (this.canvas.clientHeight || 600) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const enough = (level: number) => (0.6 * QUALITY[this.quality].lod) / (DETAIL[level] * perUnit);
    const blobs = sim.draw({
      t: this.t,
      motion,
      tiny: sim.phase === 'fly' ? this.camD * 0.0065 : 0,
      cam: this.camera.position,
      steps: [enough(1), enough(2), enough(3)],
      margin: this.lowPower ? 0.75 : 1.4,
      floor: this.opts.world.id === 'plage',
      ships: this.ships.map((s) => ({ x: s.x, z: s.z, hatch: s.size * (ALT - 0.4) })),
      planes: this.planes,
    });
    this.follow();
    this.crowd.update(sim.counts, blobs);
    const down = sim.landings();
    if (down.length) this.audio.fx('land');
    for (const d of down.slice(0, 6))
      if (d.size > 1.5) this.sparks.emit(d.x, 0.2, d.z, this.t, { color: '#ffffff', n: this.lowPower ? 4 : 8, size: d.size * 0.6, speed: d.size * 1.1, ring: d.size * 0.3, flat: true, life: 0.6, kind: 2 });
  }

  /** The hour of the day: morning on the island, evening, night in the sky, sunrise at the end. */
  private light(dt: number) {
    const { sim } = this;
    const want = sim.phase === 'fly' ? dayOf(sim.level, sim.progress) : 1 + Math.min(1, sim.finaleT / (FINALE_TIME * 0.8));
    // Never a jump: the light always glides.
    this.dayT = sim.phase === 'fly' ? this.dayT + (want - this.dayT) * (1 - Math.exp(-dt * 0.55)) : Math.max(want, Math.min(1, this.dayT + dt * 0.5));
    const L = this.day.at(this.dayT);
    const u = this.shared;
    u.uNight.value = L.night;
    u.uGold.value = L.gold;
    u.uSkyA.value.copy(L.skyA);
    u.uSkyB.value.copy(L.skyB);
    this.sun.color.copy(L.sun);
    this.sun.intensity = 2.15 * L.sunPower;
    this.hemi.intensity = this.hemiPower * L.hemi;
    this.front.intensity = (this.look.rich ? 0.55 : 0.4) * (1 - L.night * 0.25);
    this.front.color.set('#fff6ea').lerp(this.tint.set('#c9d6ff'), L.night);
    (this.scene.fog as THREE.Fog).color.copy(L.fog);
    this.scene.environmentIntensity = 0.24 * (1 - L.night * 0.45);
  }

  private drawRings(dt: number, motion: number) {
    const gates = this.sim.gates;
    const R = BEAM[this.sim.level];
    const next = gates.findIndex((g) => !g.done);
    this.rings.forEach((q, i) => {
      const g = gates[i];
      if (g && !g.done) {
        q.pop = 0;
        const to = gates[i + 1] ?? gates[i - 1];
        q.m.visible = true;
        q.m.position.set(g.x, R * ALT * (1 + 0.05 * Math.sin(this.t * 2 + i) * motion), g.z);
        q.m.rotation.set(0, Math.atan2(to.x - g.x, to.z - g.z), this.t * 0.6 * motion);
        q.m.scale.setScalar(R * 1.35 * (i === next ? 1.08 + 0.07 * Math.sin(this.t * 7) * motion : 1));
        (q.core.material as THREE.MeshBasicMaterial).opacity = i === next ? 0.5 : 0.22;
      } else if (q.m.visible) {
        // It opens like a flower and is gone.
        q.pop = Math.max(0.001, q.pop - dt * 3);
        q.m.scale.setScalar(R * 1.35 * (1 + (1 - q.pop) * 0.7));
        (q.core.material as THREE.MeshBasicMaterial).opacity = q.pop * 0.5;
        if (q.pop <= 0.002) q.m.visible = false;
      }
    });
  }

  private drawStars(motion: number) {
    const n = this.sim.starN;
    this.stars.visible = n > 0;
    if (!n) return;
    const R = BEAM[this.sim.level];
    const { o } = this;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = this.sim.star(i, this.starTmp);
      if (!s.seen) continue;
      const lands = s.y <= 0;
      o.position.set(s.x, (0.55 + s.y) * R + (lands ? Math.abs(Math.sin(this.t * 3 + i)) * R * 0.3 * motion : 0), s.z);
      o.rotation.set(0.25, this.t * (lands ? 1.6 : 6) * (motion || 0.2) + i, 0);
      o.scale.setScalar(R * (lands ? 0.75 + 0.08 * Math.sin(this.t * 6 + i) * motion : 0.75));
      o.updateMatrix();
      this.stars.setMatrixAt(k++, o.matrix);
      // A tail of light while it falls.
      if (!lands && Math.random() < (this.lowPower ? 0.1 : 0.3)) this.sparks.emit(s.x, (0.8 + s.y) * R, s.z, this.t, { color: ['#ffd23f', '#fff6c9'], n: 1, size: R * 0.5, speed: R * 0.2, life: 0.8 });
    }
    this.stars.count = k;
    this.stars.visible = k > 0;
    this.stars.instanceMatrix.needsUpdate = true;
  }

  private drawBirds() {
    if (!this.wings) return;
    const day = this.day.light.night < 0.6;
    const { o } = this;
    const [l, r] = this.wings;
    l.visible = r.visible = day;
    if (!day) return;
    for (let i = 0; i < l.count; i++) {
      // Two flocks that turn slowly around the island.
      const team = i % 2;
      const a = this.t * (team ? 0.07 : -0.055) + team * 2.6 + (i >> 1) * 0.055;
      const d = 62 + team * 30 + ((i * 37) % 7) * 1.6;
      const y = 17 + team * 7 + ((i * 13) % 5) * 1.3 + Math.sin(this.t * 0.8 + i) * 1.2;
      const heading = team ? -a : -a + Math.PI;
      const flap = Math.sin(this.t * 7 + i * 1.3) * 0.55 * (0.55 + 0.45 * Math.sin(this.t * 0.9 + i));
      for (const [m, s] of [[l, -1], [r, 1]] as const) {
        o.position.set(Math.cos(a) * d, y, Math.sin(a) * d);
        o.rotation.set(0, heading, s * (0.12 + flap), 'YXZ');
        o.scale.setScalar(1.7);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      }
    }
    o.rotation.order = 'XYZ';
    l.instanceMatrix.needsUpdate = r.instanceMatrix.needsUpdate = true;
  }

  private drawBubbles(motion: number) {
    const list = this.sim.question ? this.sim.bubbles : [];
    const { hint } = this.sim;
    this.bubbles.forEach(({ root, ball, ring }, i) => {
      const b = list[i];
      root.visible = Boolean(b) && !b.gone;
      if (!root.visible) return;
      root.position.set(b.x, 0.14, b.z);
      const right = hint && hint.x === b.x && hint.z === b.z;
      ball.position.y = b.r * (0.95 + 0.12 * Math.sin(this.t * 2 + i) * motion);
      ball.scale.setScalar(b.r * 2 * (right ? 1.12 + 0.1 * Math.sin(this.t * 6) * motion : 1));
      ring.scale.setScalar(b.r);
    });
  }

  /** A yellow arrow around the saucer, pointing to something to lift (when it is not on the screen centre). */
  private drawArrow(motion: number, dt: number) {
    const h = this.sim.hint;
    const s = this.ships[0];
    const R = BEAM[this.sim.level];
    const d = h ? Math.hypot(h.x - s.x, h.z - s.z) : 0;
    const seen = this.arrow.visible;
    this.arrow.visible = Boolean(h) && d > R * 1.3 && this.sim.phase === 'fly' && this.opening >= 1;
    if (!h || !this.arrow.visible) return;
    const a = Math.atan2(h.x - s.x, h.z - s.z);
    // Straight ahead, it would be in front of Ziggy: it waits beside the saucer (and does not jump from side to side).
    if (Math.abs(a) < Math.PI - 0.3) this.arrowSide = a < 0 ? -1 : 1;
    const at = Math.abs(a) > Math.PI - 1 ? this.arrowSide * (Math.PI - 1) : a;
    const way = ((at - this.arrowAt + Math.PI * 5) % (Math.PI * 2)) - Math.PI;
    this.arrowAt += way * (seen ? 1 - Math.exp(-dt * 10) : 1);
    // It hops towards the thing.
    const hop = Math.abs(Math.sin(this.t * 4)) * motion;
    // Closer on a narrow phone, or it would leave the picture.
    const reach = R * (this.camera.aspect < 0.75 ? 1.5 + 0.18 * hop : 1.75 + 0.3 * hop);
    this.arrow.position.set(s.x + Math.sin(this.arrowAt) * reach, 0.4, s.z + Math.cos(this.arrowAt) * reach);
    this.arrow.children[0].rotation.y = a;
    this.arrow.scale.setScalar(R * (0.82 + 0.08 * hop));
  }

  /** Test hook: numbers about the last image. */
  info() {
    return { ...this.look.info(), kind: this.look.kind, lowPower: this.lowPower, things: this.sim.count, quality: this.quality };
  }

  /** `keepFlight`: the engine goes on with another picture. */
  dispose(keepFlight = false) {
    if (this.gone) return;
    this.gone = true;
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
    this.crowd.dispose();
    this.groundTex?.dispose();
    disposeTree(this.scene);
    this.look.dispose();
    if (!keepFlight) this.sim.dispose();
  }
}

export { FINALE_TIME, MAX_LEVEL };
