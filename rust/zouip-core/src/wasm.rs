//! The WebAssembly interface: numbers only. Matrices, events and saucers are
//! read straight from the wasm memory (pointer + length), never copied.

use crate::draw::{Drawing, View};
use crate::mesh::{lods, Lod};
use crate::robot::Robot;
use crate::sim::{Band, Event, Phase, Sim};
use crate::world::{Kind, State, BEAM};
use wasm_bindgen::prelude::*;

/// Numbers per event: code, then up to four values.
const EVENT: usize = 5;
const EVENTS: usize = 512;
/// Numbers per kind.
const KIND: usize = 7;
/// Bytes kept free for the small needs of a flight.
const RESERVE: usize = 2 << 20;

#[wasm_bindgen]
pub struct Zouip {
    sim: Sim,
    drawing: Drawing,
    robot: Robot,
    events: Vec<f32>,
    event_n: u32,
    /// Page → engine: the view (see `draw`). Engine → page: the state of the flight (see `publish`).
    io: Vec<f32>,
    state: Vec<f32>,
    landings: Vec<f32>,
}

#[wasm_bindgen]
impl Zouip {
    /// `kinds`: seven numbers per kind (class, float, shadow width, alive, golden, turn, road). `band`: 0 little, 1 middle, 2 big.
    #[wasm_bindgen(constructor)]
    pub fn new(kinds: &[f32], seed: u32, band: u32, skill: u32, players: u32) -> Zouip {
        let kinds: Vec<Kind> = kinds
            .chunks_exact(KIND)
            .take(64)
            .map(|k| Kind {
                cls: (k[0] as u8).clamp(1, 10),
                float: k[1],
                foot: k[2],
                alive: k[3] > 0.0,
                golden: k[4] > 0.0,
                turn: k[5],
                road: k[6],
            })
            .collect();
        let band = [Band::Little, Band::Middle, Band::Big][(band as usize).min(2)];
        // The memory grows now, while the world opens, and never again during the flight: the page and the graphics
        // chip keep reading the same place.
        drop(std::hint::black_box(Vec::<u8>::with_capacity(RESERVE)));
        let sim = Sim::new(kinds, seed, band, skill, players as usize);
        let drawing = Drawing::new(&sim);
        let mut z = Zouip {
            sim,
            drawing,
            robot: Robot::new(seed, 1.0),
            events: vec![0.0; EVENT * EVENTS],
            event_n: 0,
            io: vec![0.0; 64],
            state: vec![0.0; 288],
            landings: vec![0.0; 64 * 3],
        };
        z.publish();
        z
    }

    /// `n` steps of 1/60 s with the same directions (two saucers: x0, z0, x1, z1).
    pub fn step(&mut self, n: u32, x0: f32, z0: f32, x1: f32, z1: f32) {
        for _ in 0..n.min(600) {
            self.sim.step(&[[x0, z0], [x1, z1]]);
        }
        self.publish();
    }

    /// Plays by itself (tests and demonstrations). Stops when a question must be written.
    pub fn auto(&mut self, n: u32) {
        for _ in 0..n.min(100_000) {
            if self.sim.phase == Phase::End || self.sim.events.iter().any(|e| matches!(e, Event::Ask { .. })) {
                break;
            }
            if self.robot.mega {
                self.sim.use_mega();
            }
            let d = self.robot.steer(&self.sim);
            self.sim.step(&d);
        }
        self.publish();
    }
    pub fn robot(&mut self, skill: f32, clumsy: bool, mega: bool) {
        self.robot.skill = skill;
        self.robot.clumsy = clumsy;
        self.robot.mega = mega;
    }

    pub fn use_mega(&mut self) -> bool {
        let ok = self.sim.use_mega();
        self.publish();
        ok
    }
    pub fn set_question(&mut self, answer: i32, a: i32, b: i32, c: i32) {
        self.sim.set_question(answer, [a, b, c]);
        self.publish();
    }

    /// Moves the events out; returns how many (read them at `events_ptr`, five numbers each).
    pub fn take_events(&mut self) -> u32 {
        let mut n = 0;
        for e in self.sim.events.drain(..).take(EVENTS) {
            let v: [f32; EVENT] = match e {
                Event::Zouip { item, combo } => [0.0, item as f32, combo as f32, self.sim.items[item].by as f32, 0.0],
                Event::TooBig { item, first } => [1.0, item as f32, f32::from(u8::from(first)), 0.0, 0.0],
                Event::Grow { level } => [2.0, level as f32, 0.0, 0.0, 0.0],
                Event::Wish { wish, index } => {
                    [3.0, wish.kind as f32, wish.need as f32, wish.have as f32, index as f32]
                }
                Event::WishStep { wish } => [4.0, wish.kind as f32, wish.need as f32, wish.have as f32, 0.0],
                Event::Ask { kind, n, index } => [5.0, kind as f32, n as f32, index as f32, 0.0],
                Event::Right { first_try } => [6.0, f32::from(u8::from(first_try)), 0.0, 0.0, 0.0],
                Event::Wrong { value, tries } => [7.0, value as f32, tries as f32, 0.0, 0.0],
                Event::MegaReady => [8.0, 0.0, 0.0, 0.0, 0.0],
                Event::Mega => [9.0, 0.0, 0.0, 0.0, 0.0],
                Event::Giant { item } => [10.0, item as f32, 0.0, 0.0, 0.0],
                Event::Home => [11.0, 0.0, 0.0, 0.0, 0.0],
                Event::End => [12.0, 0.0, 0.0, 0.0, 0.0],
                Event::Sky => [13.0, 0.0, 0.0, 0.0, 0.0],
                Event::Race { n } => [14.0, n as f32, 0.0, 0.0, 0.0],
                Event::Gate { left } => [15.0, left as f32, 0.0, 0.0, 0.0],
                Event::RaceWon => [16.0, 0.0, 0.0, 0.0, 0.0],
                Event::RaceGone => [17.0, 0.0, 0.0, 0.0, 0.0],
                Event::Shower => [18.0, 0.0, 0.0, 0.0, 0.0],
                Event::Star { count } => [19.0, count as f32, 0.0, 0.0, 0.0],
                Event::ShowerEnd { count } => [20.0, count as f32, 0.0, 0.0, 0.0],
            };
            self.events[n * EVENT..(n + 1) * EVENT].copy_from_slice(&v);
            n += 1;
        }
        self.event_n = n as u32;
        self.event_n
    }

    /// Writes the matrices of what is visible, from the view in `io`: t, motion, tiny, –, margin, two ships (x, z, hatch), floor, –, camera (x, y, z), six planes from 16, steps from 40.
    pub fn draw(&mut self) {
        let v = &self.io;
        let mut planes = [[0.0; 4]; 6];
        for (i, p) in planes.iter_mut().enumerate() {
            p.copy_from_slice(&v[16 + i * 4..20 + i * 4]);
        }
        let view = View {
            t: v[0],
            motion: v[1],
            tiny: v[2],
            margin: v[4],
            floor: v[11] > 0.0,
            steps: [v[40], v[41], v[42]],
            cam: [v[13], v[14], v[15]],
            ships: [[v[5], v[6], v[7]], [v[8], v[9], v[10]]],
            planes,
        };
        self.drawing.update(&mut self.sim, &view);
        for (i, l) in self.drawing.landings.iter().enumerate() {
            self.landings[i * 3..i * 3 + 3].copy_from_slice(l);
        }
    }

    /// The state of the flight, in this order (see `engine.ts`).
    fn publish(&mut self) {
        let s = &self.sim;
        let o = &mut self.state;
        let head = [
            s.level as f32,
            s.progress(),
            s.energy,
            s.mega,
            match s.phase {
                Phase::Fly => 0.0,
                Phase::Finale => 1.0,
                Phase::End => 2.0,
            },
            s.finale_t,
            s.time,
            s.caught as f32,
            s.beam(),
            s.speed(),
            s.power() as f32,
            f32::from(u8::from(s.hint.is_some())),
            s.hint.map_or(0.0, |h| h.0),
            s.hint.map_or(0.0, |h| h.1),
            s.wish.map_or(-1.0, |w| w.kind as f32),
            s.wish.map_or(0.0, |w| w.need as f32),
            s.wish.map_or(0.0, |w| w.have as f32),
            s.correct as f32,
            s.mistakes as f32,
            s.asked as f32,
            s.answer.map_or(0.0, |a| a as f32),
            s.bubbles.len() as f32,
            BEAM[s.level],
        ];
        o[..head.len()].copy_from_slice(&head);
        for (i, q) in s.saucers.iter().enumerate() {
            o[24 + i * 7..31 + i * 7].copy_from_slice(&[q.x, q.z, q.vx, q.vz, q.px, q.pz, q.bump]);
        }
        // Rings from 64 (count, then x, z, done), stars from 96 (count, then x, z, height, visible).
        o[64] = s.gates.len() as f32;
        for (i, g) in s.gates.iter().enumerate() {
            o[65 + i * 3..68 + i * 3].copy_from_slice(&[g.x, g.z, f32::from(u8::from(g.done))]);
        }
        o[96] = s.stars.len() as f32;
        for (i, q) in s.stars.iter().enumerate() {
            let seen = f32::from(u8::from(!q.got && q.wait <= 0.0));
            o[97 + i * 4..101 + i * 4].copy_from_slice(&[q.x, q.z, q.y, seen]);
        }
        o[90] = s.races_won as f32;
        o[91] = s.star_count as f32;
        for (i, b) in s.bubbles.iter().enumerate() {
            o[40 + i * 5..45 + i * 5].copy_from_slice(&[b.x, b.z, b.r, b.value as f32, f32::from(u8::from(b.gone))]);
        }
    }

    /* Memory: pointers and lengths (in numbers). */
    pub fn io_ptr(&self) -> *const f32 {
        self.io.as_ptr()
    }
    pub fn state_ptr(&self) -> *const f32 {
        self.state.as_ptr()
    }
    pub fn events_ptr(&self) -> *const f32 {
        self.events.as_ptr()
    }
    /// `(levels + 1) × item_count` matrices: the levels of detail, then the shadows.
    pub fn matrices_ptr(&self) -> *const f32 {
        self.drawing.matrices.as_ptr()
    }
    /// `levels × kinds` numbers of matrices used.
    pub fn counts_ptr(&self) -> *const u32 {
        self.drawing.counts.as_ptr()
    }
    pub fn landings_ptr(&self) -> *const f32 {
        self.landings.as_ptr()
    }
    pub fn landing_n(&self) -> u32 {
        self.drawing.landings.len() as u32
    }
    pub fn blob_n(&self) -> u32 {
        self.drawing.blob_n
    }
    pub fn item_count(&self) -> u32 {
        self.sim.items.len() as u32
    }
    /// First matrix of a kind (and `first(kinds)` = the total).
    pub fn first(&self, kind: u32) -> u32 {
        self.drawing.first.get(kind as usize).copied().unwrap_or(0)
    }
    /// One thing: kind, class, size, x, z, state (0 on the ground, 1 going up, 2 gone).
    pub fn item(&self, i: u32) -> Vec<f32> {
        let Some(it) = self.sim.items.get(i as usize) else { return Vec::new() };
        let state = match it.state {
            State::Idle => 0.0,
            State::Lift => 1.0,
            State::Gone => 2.0,
        };
        vec![it.kind as f32, it.cls as f32, it.size, it.x, it.z, state]
    }
    /// Tests and pictures only: jump to a level.
    pub fn jump(&mut self, level: u32) {
        self.sim.level = (level as usize).clamp(1, 10);
        self.sim.fill = 0.0;
        self.publish();
    }
}

/// Lighter versions of a model, one per allowed error (see `mesh`). `soup`: triangles without shared corners,
/// ten numbers per corner (position, normal, colour, lit).
#[wasm_bindgen]
pub struct Lods(Vec<Lod>);

#[wasm_bindgen]
impl Lods {
    #[wasm_bindgen(constructor)]
    pub fn new(soup: &[f32], errors: &[f32]) -> Lods {
        Lods(lods(soup, errors))
    }
    /// Ten numbers per corner.
    pub fn verts(&self, level: usize) -> Vec<f32> {
        self.0.get(level).map(|l| l.verts.clone()).unwrap_or_default()
    }
    pub fn index(&self, level: usize) -> Vec<u32> {
        self.0.get(level).map(|l| l.index.clone()).unwrap_or_default()
    }
}
