//! The rules: saucers move, their beam lifts what is small enough, they grow,
//! Ziggy makes wishes, the giant goes up and everything comes home.

use crate::rng::Rng;
use crate::world::{populate, Item, Kind, State, BEAM, ISLAND_GIANT, NEED, POINTS, ROAM, SKY_GIANT};
use std::f32::consts::TAU;

pub const DT: f32 = 1.0 / 60.0;
const LIFT_TIME: f32 = 0.55;
pub const FINALE_TIME: f32 = 12.0;
/// Level from which each wish can come: six per flight.
const WISH_LEVEL: [usize; 6] = [1, 2, 4, 5, 8, 9];
/// Races through rings: after these many wishes.
const RACE_AFTER: [u32; 2] = [2, 4];
const RACE_TIME: f32 = 50.0;
/// Star showers: on reaching these levels.
const SHOWER_AT: [usize; 3] = [3, 6, 9];
const SHOWER_TIME: f32 = 24.0;
pub const STARS: usize = 40;
pub const GATES: usize = 8;
const MEGA_TIME: f32 = 4.0;
const COMBO_GAP: f32 = 1.3;
const HINT_AFTER: f32 = 5.0;
/// Side of a cell of the neighbour grid.
const CELL: f32 = 4.0;
const GRID: usize = 42;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Phase {
    Fly,
    Finale,
    End,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Band {
    Little,
    Middle,
    Big,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Saucer {
    pub x: f32,
    pub z: f32,
    pub vx: f32,
    pub vz: f32,
    /// Place at the previous step (smooth drawing between two steps).
    pub px: f32,
    pub pz: f32,
    /// Squash after a lift, 1 → 0.
    pub bump: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct Bubble {
    pub x: f32,
    pub z: f32,
    pub r: f32,
    pub value: i32,
    pub gone: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Wish {
    pub kind: u8,
    pub need: u32,
    pub have: u32,
}

/// A ring to fly through.
#[derive(Clone, Copy, Debug, Default)]
pub struct Gate {
    pub x: f32,
    pub z: f32,
    pub done: bool,
}

/// A falling star of a shower.
#[derive(Clone, Copy, Debug, Default)]
pub struct Star {
    pub x: f32,
    pub z: f32,
    /// Height, in beam radii; then it waits on the ground.
    pub y: f32,
    pub wait: f32,
    pub got: bool,
}

/// What just happened. `item` numbers index `Sim::items`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Event {
    Zouip {
        item: usize,
        combo: u32,
    },
    TooBig {
        item: usize,
        first: bool,
    },
    Grow {
        level: usize,
    },
    Wish {
        wish: Wish,
        index: u32,
    },
    WishStep {
        wish: Wish,
    },
    /// The wish is granted: the page must now call `set_question`.
    Ask {
        kind: u8,
        n: u32,
        index: u32,
    },
    Right {
        first_try: bool,
    },
    Wrong {
        value: i32,
        tries: u32,
    },
    MegaReady,
    Mega,
    Giant {
        item: usize,
    },
    /// The island giant is aboard: the saucer flies up into the sky.
    Sky,
    /// A race of rings opens; one ring passed (how many are left); all passed; or it faded away, no matter.
    Race {
        n: u32,
    },
    Gate {
        left: u32,
    },
    RaceWon,
    RaceGone,
    /// A star shower begins; one star caught (the count); it is over.
    Shower,
    Star {
        count: u32,
    },
    ShowerEnd {
        count: u32,
    },
    Home,
    End,
}

pub struct Sim {
    pub kinds: Vec<Kind>,
    pub items: Vec<Item>,
    pub saucers: Vec<Saucer>,
    pub level: usize,
    pub fill: f32,
    pub caught: u32,
    pub combo: u32,
    pub energy: f32,
    pub mega: f32,
    pub phase: Phase,
    pub finale_t: f32,
    pub time: f32,
    pub wish: Option<Wish>,
    pub wish_index: u32,
    pub answer: Option<i32>,
    pub bubbles: Vec<Bubble>,
    pub correct: u32,
    pub mistakes: u32,
    pub asked: u32,
    /// Where to go when the child seems lost.
    pub hint: Option<(f32, f32)>,
    pub events: Vec<Event>,
    pub gates: Vec<Gate>,
    pub stars: Vec<Star>,
    pub star_count: u32,
    pub races_won: u32,
    races: usize,
    race_until: f32,
    showers: usize,
    shower_at: f32,
    shower_until: f32,
    /// Breath of the golden friend, who plays tag.
    golden_breath: f32,
    /// When the sky opened, and when its giant went up.
    sky_at: f32,
    home_at: f32,
    golden_speed: f32,
    band: Band,
    skill: u32,
    rng: Rng,
    last_lift: f32,
    last_pick: f32,
    wish_at: f32,
    asked_at: f32,
    waiting: bool,
    tries: u32,
    order: i32,
    said_too_big: bool,
    wished: u64,
    heads: Vec<i32>,
    next: Vec<i32>,
}

fn dist(ax: f32, az: f32, bx: f32, bz: f32) -> f32 {
    ((ax - bx).powi(2) + (az - bz).powi(2)).sqrt()
}

fn cell(v: f32) -> usize {
    ((v / CELL + GRID as f32 / 2.0).max(0.0) as usize).min(GRID - 1)
}

impl Sim {
    pub fn new(kinds: Vec<Kind>, seed: u32, band: Band, skill: u32, players: usize) -> Sim {
        assert!(kinds.len() <= 64, "at most 64 kinds per world");
        let mut rng = Rng::new(seed);
        let items = populate(&kinds, &mut rng);
        let n = items.len();
        let two = players >= 2;
        let start = |i: usize| {
            let x = if two {
                if i == 0 {
                    -1.6
                } else {
                    1.6
                }
            } else {
                0.0
            };
            Saucer { x, z: 1.5, px: x, pz: 1.5, ..Default::default() }
        };
        Sim {
            kinds,
            items,
            saucers: (0..if two { 2 } else { 1 }).map(start).collect(),
            level: 1,
            fill: 0.0,
            caught: 0,
            combo: 0,
            energy: 0.0,
            mega: 0.0,
            phase: Phase::Fly,
            finale_t: 0.0,
            time: 0.0,
            wish: None,
            wish_index: 0,
            answer: None,
            bubbles: Vec::with_capacity(3),
            correct: 0,
            mistakes: 0,
            asked: 0,
            hint: None,
            events: Vec::with_capacity(256),
            gates: Vec::with_capacity(GATES),
            stars: Vec::with_capacity(STARS),
            star_count: 0,
            races_won: 0,
            races: 0,
            race_until: 0.0,
            showers: 0,
            shower_at: f32::MAX,
            shower_until: 0.0,
            golden_breath: 4.0,
            sky_at: 0.0,
            home_at: 0.0,
            golden_speed: 0.0,
            band,
            skill,
            rng,
            last_lift: -9.0,
            last_pick: 0.0,
            wish_at: 5.0,
            asked_at: 0.0,
            waiting: false,
            tries: 0,
            order: 0,
            said_too_big: false,
            wished: 0,
            heads: vec![-1; GRID * GRID],
            next: vec![-1; n],
        }
    }

    /// Beam radius right now.
    pub fn beam(&self) -> f32 {
        BEAM[self.level] * if self.mega > 0.0 { 1.9 } else { 1.0 }
    }
    /// Biggest class the beam lifts right now (a giant only at its own level, never thanks to Mega-Zouip).
    pub fn power(&self) -> u8 {
        let level = self.level as u8;
        if level == ISLAND_GIANT || level == SKY_GIANT {
            return level;
        }
        let top = if level < ISLAND_GIANT { ISLAND_GIANT - 1 } else { SKY_GIANT - 1 };
        (level + u8::from(self.mega > 0.0)).min(top)
    }
    /// Only one thing left to do here: lift the giant.
    pub fn giant_time(&self) -> bool {
        self.level as u8 == ISLAND_GIANT || self.level as u8 == SKY_GIANT
    }
    /// Progress to the next size, 0–1.
    pub fn progress(&self) -> f32 {
        if self.giant_time() {
            1.0
        } else {
            (self.fill / NEED[self.level]).min(1.0)
        }
    }
    pub fn speed(&self) -> f32 {
        let k = if self.answer.is_some() {
            0.6 // time to look at the bubbles
        } else if self.mega > 0.0 {
            1.25
        } else {
            1.0
        };
        // Up in the sky everything is huge, and glides.
        let glide = if self.level as u8 > ISLAND_GIANT { 0.6 } else { 1.0 };
        4.6 * BEAM[self.level].powf(0.82) * k * glide
    }

    /// Seconds spent in the sky.
    pub fn sky_time(&self) -> f32 {
        self.home_at - self.sky_at
    }

    pub fn use_mega(&mut self) -> bool {
        if self.phase != Phase::Fly || self.energy < 1.0 || self.mega > 0.0 {
            return false;
        }
        self.energy = 0.0;
        self.mega = MEGA_TIME;
        self.events.push(Event::Mega);
        true
    }

    /// One step of 1/60 s. `inputs`: wanted direction of each saucer, length 0–1.
    pub fn step(&mut self, inputs: &[[f32; 2]]) {
        self.time += DT;
        for s in &mut self.saucers {
            s.px = s.x;
            s.pz = s.z;
        }
        match self.phase {
            Phase::End => return,
            Phase::Finale => {
                self.finale_t += DT;
                self.lifting();
                if self.finale_t >= FINALE_TIME {
                    self.phase = Phase::End;
                    self.events.push(Event::End);
                }
                return;
            }
            Phase::Fly => {}
        }
        self.mega = (self.mega - DT).max(0.0);
        self.fly(inputs);
        self.crowd();
        self.suck();
        self.lifting();
        self.wishes();
        self.pop_bubbles();
        self.race();
        self.shower();
        self.find_hint();
    }

    /* ───────────── Flying ───────────── */

    fn fly(&mut self, inputs: &[[f32; 2]]) {
        let v = self.speed();
        let k = 1.0 - (-DT * 7.0).exp();
        let max = ROAM[self.level];
        for (i, s) in self.saucers.iter_mut().enumerate() {
            let [mut dx, mut dz] = inputs.get(i).copied().unwrap_or_default();
            if !dx.is_finite() || !dz.is_finite() {
                (dx, dz) = (0.0, 0.0);
            }
            let l = (dx * dx + dz * dz).sqrt();
            if l > 1.0 {
                dx /= l;
                dz /= l;
            }
            s.vx += (dx * v - s.vx) * k;
            s.vz += (dz * v - s.vz) * k;
            s.x += s.vx * DT;
            s.z += s.vz * DT;
            let d = (s.x * s.x + s.z * s.z).sqrt();
            if d > max {
                s.x *= max / d;
                s.z *= max / d;
            }
            s.bump = (s.bump - DT * 4.0).max(0.0);
        }
        if let [a, b] = &mut self.saucers[..] {
            // Two pilots share the screen: a soft rubber band, and they never hide each other.
            let (dx, dz) = (b.x - a.x, b.z - a.z);
            let d = (dx * dx + dz * dz).sqrt();
            let (min, max) = (BEAM[self.level] * 1.6, BEAM[self.level] * 6.0);
            let (ux, uz) = if d > 0.01 { (dx / d, dz / d) } else { (1.0, 0.0) };
            let push = if d < min {
                (min - d) / 2.0 * (DT * 8.0)
            } else if d > max {
                (max - d) / 2.0
            } else {
                0.0
            };
            a.x -= ux * push;
            a.z -= uz * push;
            b.x += ux * push;
            b.z += uz * push;
        }
    }

    /* ───────────── The crowd ───────────── */

    /// Everybody on the ground: little walks, springs, and neighbours that bump into each other.
    fn crowd(&mut self) {
        self.heads.fill(-1);
        for (i, it) in self.items.iter().enumerate() {
            if it.state == State::Idle {
                let c = cell(it.x) + cell(it.z) * GRID;
                self.next[i] = self.heads[c];
                self.heads[c] = i as i32;
            }
        }
        let beam = BEAM[self.level];
        let power = self.power();
        self.golden_speed = self.speed() * 0.8;
        for i in 0..self.items.len() {
            if self.items[i].state != State::Idle {
                continue;
            }
            let it = &mut self.items[i];
            let kind = self.kinds[it.kind as usize];
            it.pull = (it.pull - DT * 3.0).max(0.0);
            it.wobble = (it.wobble - DT).max(0.0);
            // Springs: leaning comes back to 0, stretching to 1.
            for a in 0..2 {
                it.lean_v[a] += (-150.0 * it.lean[a] - 7.0 * it.lean_v[a]) * DT;
                it.lean[a] = (it.lean[a] + it.lean_v[a] * DT).clamp(-0.7, 0.7);
            }
            it.sq_v += (170.0 * (1.0 - it.sq) - 8.0 * it.sq_v) * DT;
            it.sq = (it.sq + it.sq_v * DT).clamp(0.55, 1.6);
            if kind.alive {
                // A small walk around home; they turn to look at a saucer that comes close.
                let s = self
                    .saucers
                    .iter()
                    .min_by(|a, b| dist(a.x, a.z, it.x, it.z).total_cmp(&dist(b.x, b.z, it.x, it.z)))
                    .copied()
                    .unwrap_or_default();
                let near = dist(s.x, s.z, it.x, it.z) < beam * 3.5 + it.size && it.cls > power;
                let beat = (self.time * 0.32 + it.phase).rem_euclid(1.0);
                if near {
                    it.yaw_to = (s.x - it.x).atan2(s.z - it.z);
                } else if beat < 0.42 {
                    if beat < DT * 0.33 {
                        let away = dist(it.x, it.z, it.hx, it.hz) > it.size * 0.8;
                        it.yaw_to = if away { (it.hx - it.x).atan2(it.hz - it.z) } else { self.rng.unit() * TAU };
                    }
                    let v = it.size * 0.55;
                    it.vx += (it.yaw.sin() * v - it.vx) * DT * 6.0;
                    it.vz += (it.yaw.cos() * v - it.vz) * DT * 6.0;
                }
                let turn = (it.yaw_to - it.yaw + TAU * 1.5).rem_euclid(TAU) - TAU / 2.0;
                it.yaw += turn * (1.0 - (-DT * 5.0).exp());
            }
            if it.turn != 0.0 && it.pull <= 0.0 {
                // It travels around the island (and its home with it), and comes back to its lane after a bump.
                let (s, c) = (it.turn * DT).sin_cos();
                (it.hx, it.hz) = (it.hx * c - it.hz * s, it.hx * s + it.hz * c);
                (it.x, it.z) = (it.x * c - it.z * s, it.x * s + it.z * c);
                it.x += (it.hx - it.x) * DT * 0.8;
                it.z += (it.hz - it.z) * DT * 0.8;
                it.yaw_to = (-it.z * it.turn).atan2(it.x * it.turn);
                let turn = (it.yaw_to - it.yaw + TAU * 1.5).rem_euclid(TAU) - TAU / 2.0;
                it.yaw += turn * (1.0 - (-DT * 5.0).exp());
            }
            if kind.golden && it.cls <= power && self.golden_breath > 0.0 {
                // Tag! It runs away, laughing, until it is out of breath.
                let s = self.saucers[0];
                let d = dist(s.x, s.z, it.x, it.z);
                if d < beam * 4.0 {
                    self.golden_breath -= DT;
                    let v = self.golden_speed;
                    let k = DT * 9.0;
                    let (ux, uz) = ((it.x - s.x) / d.max(0.1), (it.z - s.z) / d.max(0.1));
                    // It curls around instead of running straight to the edge.
                    let swing = (self.time * 1.7).sin() * 0.8;
                    it.vx += ((ux - uz * swing) * v - it.vx) * k;
                    it.vz += ((uz + ux * swing) * v - it.vz) * k;
                    it.yaw_to = it.vx.atan2(it.vz);
                }
            }
            // Friction, then the move.
            let f = (-DT * 5.0).exp();
            it.vx *= f;
            it.vz *= f;
            let moving = it.vx.abs() + it.vz.abs() > 0.02 || it.pull > 0.0 || it.turn != 0.0;
            if !moving {
                continue;
            }
            it.x += it.vx * DT;
            it.z += it.vz * DT;
            let d = (it.x * it.x + it.z * it.z).sqrt();
            let edge = crate::world::WORLD_RADIUS - it.size * 0.4;
            if d > edge && it.cls < ISLAND_GIANT {
                it.x *= edge / d;
                it.z *= edge / d;
            }
            self.bump(i);
        }
    }

    /// A moving thing pushes the lighter ones around it, which wobble.
    fn bump(&mut self, i: usize) {
        let (x, z, size, cls) = (self.items[i].x, self.items[i].z, self.items[i].size, self.items[i].cls);
        let (cx, cz) = (cell(x), cell(z));
        for gz in cz.saturating_sub(1)..=(cz + 1).min(GRID - 1) {
            for gx in cx.saturating_sub(1)..=(cx + 1).min(GRID - 1) {
                let mut j = self.heads[gx + gz * GRID];
                while j >= 0 {
                    let k = j as usize;
                    j = self.next[k];
                    let o = &mut self.items[k];
                    if k == i || o.state != State::Idle {
                        continue;
                    }
                    let (dx, dz) = (o.x - x, o.z - z);
                    let d = (dx * dx + dz * dz).sqrt();
                    let min = (size + o.size) * 0.36;
                    if d >= min || d < 1e-4 {
                        continue;
                    }
                    let (ux, uz) = (dx / d, dz / d);
                    let deep = min - d;
                    if o.cls <= cls {
                        let share = if o.cls < cls { 0.9 } else { 0.5 };
                        o.vx += ux * deep * 9.0 * share;
                        o.vz += uz * deep * 9.0 * share;
                        o.lean_v[0] += ux * deep / o.size * 5.0;
                        o.lean_v[1] += uz * deep / o.size * 5.0;
                    }
                    let theirs = o.cls;
                    if theirs >= cls {
                        let me = &mut self.items[i];
                        let share = if theirs > cls { 0.9 } else { 0.5 };
                        me.x -= ux * deep * 0.2 * share;
                        me.z -= uz * deep * 0.2 * share;
                    }
                }
            }
        }
    }

    /* ───────────── The beam ───────────── */

    fn suck(&mut self) {
        let r = self.beam();
        let power = self.power();
        let little = self.band == Band::Little;
        // A little one who misses everything: the light reaches further and further, things come by themselves.
        let calm = (self.time - self.last_pick - if little { 0.8 } else { 2.0 }).max(0.0);
        let reach = (if little { 2.0 } else { 1.7 } + calm * 1.2).min(if little { 9.0 } else { 6.0 });
        let rush = (calm * 0.6).min(1.5) * self.speed();
        for i in 0..self.items.len() {
            if self.items[i].state != State::Idle {
                continue;
            }
            for by in 0..self.saucers.len() {
                let s = self.saucers[by];
                let it = &mut self.items[i];
                let (dx, dz) = (s.x - it.x, s.z - it.z);
                let d = (dx * dx + dz * dz).sqrt();
                if it.cls <= power {
                    if d < r * 0.92 + it.size * 0.12 {
                        self.lift(i, by);
                        break;
                    }
                    if d < r * reach {
                        // Just outside the light: it slides in, leaning towards it.
                        let near = 1.0 - (d - r) / (r * (reach - 1.0));
                        let go = (near * r * 2.2).max(rush) * DT;
                        let go = go.min(d);
                        it.pull = (it.pull + DT * 9.0).min(1.0);
                        it.x += dx / d * go;
                        it.z += dz / d * go;
                        it.lean_v[0] += dx / d * 26.0 * it.pull * DT;
                        it.lean_v[1] += dz / d * 26.0 * it.pull * DT;
                        it.sq_v += 14.0 * it.pull * DT;
                    }
                } else if d < r * 0.75 + it.size * 0.3 && it.wobble <= 0.0 {
                    // Too big: it only wobbles like jelly.
                    it.wobble = 1.1;
                    let k = 5.5 / it.size.sqrt();
                    it.lean_v[0] += dx / d.max(0.01) * k;
                    it.lean_v[1] += dz / d.max(0.01) * k;
                    it.sq_v += 5.0;
                    let first = !self.said_too_big;
                    self.said_too_big = true;
                    self.events.push(Event::TooBig { item: i, first });
                }
            }
        }
    }

    fn lift(&mut self, i: usize, by: usize) {
        let it = &mut self.items[i];
        it.state = State::Lift;
        it.t = 0.0;
        it.by = by as u8;
        it.px = it.x;
        it.pz = it.z;
        it.wobble = 0.0;
        let giant = it.cls == ISLAND_GIANT || it.cls == SKY_GIANT;
        self.last_pick = self.time;
        if giant {
            self.events.push(Event::Giant { item: i });
        }
    }

    fn lifting(&mut self) {
        for i in 0..self.items.len() {
            let it = &mut self.items[i];
            if it.state != State::Lift {
                continue;
            }
            it.t += DT
                / match it.cls {
                    ISLAND_GIANT => 2.8,
                    SKY_GIANT => 3.6,
                    c => LIFT_TIME + c as f32 * 0.05,
                };
            if it.t >= 1.0 {
                self.swallow(i);
            }
        }
    }

    fn swallow(&mut self, i: usize) {
        let it = &mut self.items[i];
        it.state = State::Gone;
        it.t = 1.0;
        it.order = self.order;
        let (cls, kind, by) = (it.cls, it.kind, it.by as usize);
        self.order += 1;
        self.caught += 1;
        self.saucers[by].bump = 1.0;
        self.combo = if self.time - self.last_lift < COMBO_GAP { self.combo + 1 } else { 0 };
        self.last_lift = self.time;
        self.events.push(Event::Zouip { item: i, combo: self.combo });
        if cls == SKY_GIANT {
            self.gates.clear();
            self.stars.clear();
            self.phase = Phase::Finale;
            self.finale_t = 0.0;
            self.wish = None;
            self.answer = None;
            self.waiting = false;
            self.bubbles.clear();
            self.hint = None;
            self.mega = 0.0;
            self.home_at = self.time;
            self.events.push(Event::Home);
            return;
        }
        if self.phase != Phase::Fly {
            return;
        }
        if cls == ISLAND_GIANT {
            // The sky opens: everything below looks small now.
            self.fill = 0.0;
            self.level = ISLAND_GIANT as usize + 1;
            if !self.gates.is_empty() {
                self.gates.clear();
                self.events.push(Event::RaceGone);
            }
            if !self.stars.is_empty() {
                self.stars.clear();
                self.events.push(Event::ShowerEnd { count: self.star_count });
            }
            self.energy = 1.0;
            self.wish_at = self.time + 6.0;
            // Ziggy forgets a wish for something of the island: up here he will want something else.
            if self.wish.is_some_and(|w| self.kinds[w.kind as usize].cls < ISLAND_GIANT) {
                self.wish = None;
            }
            self.events.push(Event::Grow { level: self.level });
            self.sky_at = self.time;
            self.events.push(Event::Sky);
            return;
        }
        if self.mega <= 0.0 && self.energy < 1.0 {
            self.energy = (self.energy + 0.034).min(1.0);
            if self.energy >= 1.0 {
                self.events.push(Event::MegaReady);
            }
        }
        if let Some(w) = &mut self.wish {
            if w.kind == kind && w.have < w.need {
                w.have += 1;
                let w = *w;
                self.events.push(Event::WishStep { wish: w });
                if w.have >= w.need {
                    self.wish = None;
                    self.waiting = true;
                    self.events.push(Event::Ask { kind, n: w.need, index: self.wish_index });
                }
            }
        }
        self.feed(POINTS[cls as usize]);
    }

    /// Grows, a little or a level.
    fn feed(&mut self, points: f32) {
        self.fill += points;
        while !self.giant_time() && self.fill >= NEED[self.level] {
            self.fill -= NEED[self.level];
            self.level += 1;
            self.events.push(Event::Grow { level: self.level });
            if self.showers < SHOWER_AT.len() && self.level == SHOWER_AT[self.showers] {
                self.showers += 1;
                self.shower_at = self.time + 2.5;
            }
            // A wish not started yet for something now tiny: Ziggy will wish for something else.
            if self.wish.is_some_and(|w| w.have == 0 && (self.kinds[w.kind as usize].cls as usize) + 1 < self.level) {
                self.wish = None;
                self.wish_at = self.time + 1.5;
            }
        }
    }

    /* ───────────── Wishes and questions ───────────── */

    /// Six wishes per flight, along the growth.
    fn wishes(&mut self) {
        let next = WISH_LEVEL.get(self.wish_index as usize).copied().unwrap_or(usize::MAX);
        if self.wish.is_some()
            || self.waiting
            || self.answer.is_some()
            || !self.gates.is_empty()
            || self.time < self.wish_at
            || self.giant_time()
        {
            return;
        }
        // A race of rings, between two wishes.
        if RACE_AFTER.get(self.races) == Some(&self.wish_index) {
            self.races += 1;
            self.open_race();
            return;
        }
        if self.level < next {
            return;
        }
        let mut left = [0u32; 64];
        for i in &self.items {
            if i.state == State::Idle {
                left[i.kind as usize] += 1;
            }
        }
        let ok = |k: usize| {
            let c = self.kinds[k].cls as usize;
            !self.kinds[k].golden && c <= self.level && c + 1 >= self.level && left[k] >= 4 && self.wished >> k & 1 == 0
        };
        let pool: Vec<usize> = (0..self.kinds.len()).filter(|&k| ok(k)).collect();
        if pool.is_empty() {
            return;
        }
        let k = pool[self.rng.below(pool.len())];
        self.wished |= 1 << k;
        let (lo, hi): (usize, usize) = match self.band {
            Band::Little => (2, if self.skill >= 2 { 5 } else { 3 }),
            Band::Middle => (3, 6),
            Band::Big => (4, 7),
        };
        // Things of the sky are few and huge.
        let (lo, hi) = if self.kinds[k].cls > ISLAND_GIANT {
            (2, if self.band == Band::Little { 2 } else { 3 })
        } else {
            (lo, hi)
        };
        let need = (lo + self.rng.below(hi - lo + 1)).min(left[k] as usize - 1).max(2) as u32;
        let wish = Wish { kind: k as u8, need, have: 0 };
        self.wish = Some(wish);
        self.events.push(Event::Wish { wish, index: self.wish_index });
    }

    /// The page wrote the question (its words and its numbers): three bubbles appear.
    pub fn set_question(&mut self, answer: i32, options: [i32; 3]) {
        if !self.waiting || self.phase != Phase::Fly || !options.contains(&answer) {
            return;
        }
        self.waiting = false;
        self.answer = Some(answer);
        self.tries = 0;
        self.asked_at = self.time;
        self.asked += 1;
        self.bubbles = options.iter().map(|&value| Bubble { x: 0.0, z: 0.0, r: 0.0, value, gone: false }).collect();
        self.place_bubbles();
    }

    fn place_bubbles(&mut self) {
        let r = BEAM[self.level];
        let n = self.saucers.len() as f32;
        let cx = self.saucers.iter().map(|s| s.x).sum::<f32>() / n;
        // All three within reach: `out` is how far the furthest one would be past the edge.
        let edge = ROAM[self.level];
        let out = |x: f32, z: f32| (x.abs() + r * 2.0).hypot(z) - edge;
        // In front of the saucer (up the screen), or behind it near the edge.
        let front = self.saucers.iter().fold(f32::MAX, |m, s| m.min(s.z)) - r * 4.6;
        let back = self.saucers.iter().fold(f32::MIN, |m, s| m.max(s.z)) + r * 3.6;
        let mut x0 = cx;
        let mut z0 = if out(cx, front) <= 0.0 || out(cx, front) <= out(cx, back) { front } else { back };
        for i in 0..60 {
            if out(x0, z0) <= 0.0 {
                break;
            }
            x0 *= 0.92;
            if i > 20 {
                z0 *= 0.96;
            }
        }
        for (i, b) in self.bubbles.iter_mut().enumerate() {
            b.x = x0 + (i as f32 - 1.0) * r * 2.0;
            b.z = z0;
            b.r = r * 0.72;
        }
    }

    fn pop_bubbles(&mut self) {
        let Some(answer) = self.answer else { return };
        let r = BEAM[self.level];
        let near = self
            .saucers
            .iter()
            .flat_map(|s| self.bubbles.iter().map(move |b| dist(b.x, b.z, s.x, s.z)))
            .fold(f32::MAX, f32::min);
        if near > r * 8.0 {
            self.place_bubbles();
        }
        // A moment to see them first: nothing pops by accident.
        if self.time - self.asked_at < 0.7 {
            return;
        }
        for i in 0..self.bubbles.len() {
            let b = self.bubbles[i];
            if b.gone || !self.saucers.iter().any(|s| dist(b.x, b.z, s.x, s.z) < r * 0.6 + b.r * 0.5) {
                continue;
            }
            if b.value == answer {
                self.correct += 1;
                self.answer = None;
                self.bubbles.clear();
                self.wish_index += 1;
                self.wish_at = self.time + 4.5;
                self.energy = 1.0;
                self.events.push(Event::Right { first_try: self.tries == 0 });
                self.events.push(Event::MegaReady);
                return;
            }
            self.bubbles[i].gone = true;
            self.tries += 1;
            self.mistakes += 1;
            self.events.push(Event::Wrong { value: b.value, tries: self.tries });
        }
    }

    /* ───────────── Rings and star showers ───────────── */

    /// A winding path of rings, starting in front of the first saucer.
    fn open_race(&mut self) {
        let r = BEAM[self.level];
        let edge = ROAM[self.level] - r;
        let s = self.saucers[0];
        let (mut x, mut z) = (s.x, s.z);
        // Towards the middle when we are far out, else anywhere.
        let mut a = if s.x.hypot(s.z) > edge * 0.5 { (-s.z).atan2(-s.x) } else { self.rng.unit() * TAU };
        self.gates.clear();
        for i in 0..GATES {
            a += self.rng.range(-0.75, 0.75);
            let step = r * if i == 0 { 4.0 } else { 3.6 };
            for _ in 0..24 {
                if (x + a.cos() * step).hypot(z + a.sin() * step) < edge {
                    break;
                }
                a += 0.3;
            }
            x += a.cos() * step;
            z += a.sin() * step;
            self.gates.push(Gate { x, z, done: false });
        }
        self.race_until = self.time + RACE_TIME;
        self.events.push(Event::Race { n: GATES as u32 });
    }

    fn race(&mut self) {
        if self.gates.is_empty() {
            return;
        }
        let r = BEAM[self.level];
        for i in 0..self.gates.len() {
            let g = self.gates[i];
            // Any order is fine.
            if !g.done && self.saucers.iter().any(|s| dist(s.x, s.z, g.x, g.z) < r * 1.05) {
                self.gates[i].done = true;
                let left = self.gates.iter().filter(|g| !g.done).count() as u32;
                self.energy = (self.energy + 0.12).min(1.0);
                self.events.push(Event::Gate { left });
            }
        }
        if self.gates.iter().all(|g| g.done) {
            self.gates.clear();
            self.races_won += 1;
            self.energy = 1.0;
            self.wish_at = self.time + 5.0;
            self.events.push(Event::RaceWon);
            self.events.push(Event::MegaReady);
        } else if self.time > self.race_until {
            // Not interested? The rings fade away, and nothing is said about it.
            self.gates.clear();
            self.wish_at = self.time + 3.0;
            self.events.push(Event::RaceGone);
        }
    }

    fn shower(&mut self) {
        let r = BEAM[self.level];
        if self.time >= self.shower_at {
            self.shower_at = f32::MAX;
            self.shower_until = self.time + SHOWER_TIME;
            self.star_count = 0;
            let s = self.saucers[0];
            let edge = ROAM[self.level];
            self.stars.clear();
            for i in 0..STARS {
                let a = self.rng.unit() * TAU;
                let d = r * self.rng.range(1.5, 8.5);
                let (mut x, mut z) = (s.x + a.cos() * d, s.z + a.sin() * d);
                let q = x.hypot(z);
                if q > edge {
                    x *= edge / q;
                    z *= edge / q;
                }
                self.stars.push(Star { x, z, y: 9.0, wait: i as f32 * 0.3, got: false });
            }
            self.events.push(Event::Shower);
        }
        if self.stars.is_empty() {
            return;
        }
        let mut fed = 0;
        for s in &mut self.stars {
            if s.got {
                continue;
            }
            s.wait -= DT;
            if s.wait > 0.0 {
                continue;
            }
            s.y = (s.y - DT * 4.2).max(0.0);
            let near = self.saucers.iter().map(|q| dist(q.x, q.z, s.x, s.z)).fold(f32::MAX, f32::min);
            if s.y < 1.6 && near < r * 1.25 {
                s.got = true;
                fed += 1;
            }
        }
        for _ in 0..fed {
            self.star_count += 1;
            self.last_lift = self.time;
            self.energy = (self.energy + 0.04).min(1.0);
            let n = self.star_count;
            self.events.push(Event::Star { count: n });
            // In the sky, stars are for the fun: the few big things there make it grow.
            let share = if self.level as u8 > ISLAND_GIANT { 0.05 } else { 0.25 };
            self.feed(POINTS[self.level] * share);
        }
        if self.time > self.shower_until || self.stars.iter().all(|s| s.got) {
            self.stars.clear();
            let count = self.star_count;
            self.events.push(Event::ShowerEnd { count });
        }
    }

    /* ───────────── A little help ───────────── */

    fn find_hint(&mut self) {
        self.hint = None;
        if let Some(answer) = self.answer {
            if self.tries >= 1 {
                self.hint = self.bubbles.iter().find(|b| b.value == answer).map(|b| (b.x, b.z));
            }
            return;
        }
        let s = self.saucers[0];
        if let Some(g) = self.gates.iter().find(|g| !g.done) {
            self.hint = Some((g.x, g.z));
            return;
        }
        if !self.giant_time() && self.time - self.last_lift < HINT_AFTER && self.wish.is_none() {
            return;
        }
        let near = |ok: &dyn Fn(&Item) -> bool| {
            self.items
                .iter()
                .filter(|i| i.state == State::Idle && ok(i))
                .min_by(|a, b| dist(a.x, a.z, s.x, s.z).total_cmp(&dist(b.x, b.z, s.x, s.z)))
                .map(|i| (i.x, i.z))
        };
        let lv = self.level as u8;
        self.hint = if self.giant_time() {
            near(&|i| i.cls == lv)
        } else {
            self.wish
                .and_then(|w| near(&|i| i.kind == w.kind))
                .or_else(|| near(&|i| i.cls <= lv && i.cls + 1 >= lv))
                .or_else(|| near(&|i| i.cls <= lv))
        };
    }
}

/// Flight home 0–1 of the thing that arrived `order`-th out of `count`, and the seconds since it landed.
pub fn home_flight(order: i32, count: u32, finale_t: f32) -> (f32, f32) {
    let start = 1.2 + (1.0 - order as f32 / (count.max(2) - 1) as f32) * (FINALE_TIME - 4.4);
    let f = (finale_t - start) / 1.9;
    (f.clamp(0.0, 1.0), ((f - 1.0) * 1.9).max(0.0))
}
