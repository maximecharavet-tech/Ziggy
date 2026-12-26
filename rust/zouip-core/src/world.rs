//! What an island holds and where. The names, pictures and sounds of the
//! things stay in the page (`catalog.ts`); here a kind is only numbers.

use crate::rng::Rng;
use std::f32::consts::TAU;

/// Levels 1–7 on the island, 8–10 in the sky around it.
pub const MAX_LEVEL: usize = 10;
/// Lifting this class opens the sky.
pub const ISLAND_GIANT: u8 = 7;
/// Lifting this one brings everybody home.
pub const SKY_GIANT: u8 = 10;
pub const WORLD_RADIUS: f32 = 78.0;
/// Beam radius on the ground, by saucer level.
pub const BEAM: [f32; 11] = [0.0, 1.25, 1.9, 2.9, 4.4, 6.7, 10.0, 15.0, 21.0, 29.0, 40.0];
/// Height of a thing, by size class.
pub const SIZE: [f32; 11] = [0.0, 0.75, 1.15, 1.8, 2.8, 4.6, 7.6, 15.0, 22.0, 32.0, 62.0];
/// What a thing is worth, by class.
pub const POINTS: [f32; 11] = [0.0, 1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 0.0, 64.0, 128.0, 0.0];
/// How many things of each class a world holds.
pub const COUNT: [usize; 11] = [0, 230, 185, 130, 78, 48, 24, 1, 24, 17, 1];
/// Points to lift before growing from level n to n + 1.
pub const NEED: [f32; 11] = [0.0, 85.0, 205.0, 340.0, 440.0, 530.0, 540.0, f32::MAX, 960.0, 1300.0, f32::MAX];
/// How far a saucer may go, by level: a small one stays where the small things are.
pub const ROAM: [f32; 11] = [0.0, 31.0, 41.0, 55.0, 67.0, 77.0, 77.0, 77.0, 172.0, 248.0, 310.0];
/// Things are spread between these distances from the start, by class.
const RING: [(f32, f32); 11] = [
    (0.0, 0.0),
    (2.4, 28.0),
    (4.0, 38.0),
    (8.0, 52.0),
    (14.0, 65.0),
    (24.0, 71.0),
    (36.0, 72.0),
    (58.0, 58.0),
    (112.0, 168.0),
    (150.0, 244.0),
    (292.0, 292.0),
];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Kind {
    /// Size class 1…10 (7 and 10 are the giants).
    pub cls: u8,
    /// Floats at this height (in sizes).
    pub float: f32,
    /// Shadow width for a height of 1.
    pub foot: f32,
    pub alive: bool,
    pub golden: bool,
    /// Travels around the island: turn per second (radians, + or −), 0 = stays.
    pub turn: f32,
    /// Drives on a round road of this radius (0 = no road).
    pub road: f32,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum State {
    Idle,
    Lift,
    /// In the saucer; during the finale: on its way home, then landed.
    Gone,
}

#[derive(Clone, Debug)]
pub struct Item {
    pub kind: u8,
    pub cls: u8,
    pub size: f32,
    /// Home, and current place.
    pub hx: f32,
    pub hz: f32,
    pub x: f32,
    pub z: f32,
    /// Speed on the ground (nudges between neighbours, little walks).
    pub vx: f32,
    pub vz: f32,
    pub yaw: f32,
    pub yaw_to: f32,
    /// Leaning (a damped spring), towards +x and +z.
    pub lean: [f32; 2],
    pub lean_v: [f32; 2],
    /// Stretch around 1 (a damped spring): jelly after every shock.
    pub sq: f32,
    pub sq_v: f32,
    pub state: State,
    /// Lifting progress 0–1.
    pub t: f32,
    pub by: u8,
    pub px: f32,
    pub pz: f32,
    /// Seconds before "too big!" can be said again.
    pub wobble: f32,
    /// 0–1: how strongly a beam pulls it.
    pub pull: f32,
    /// Order of arrival in the saucer (the fountain plays it back).
    pub order: i32,
    /// Its own rhythm.
    pub phase: f32,
    /// Turn per second around the island, 0 = stays around its home.
    pub turn: f32,
    pub landed: bool,
}

/// Vehicles on the round road, both lanes together.
const TRAFFIC: usize = 14;
/// Half width of a lane, and of the strip kept free for the traffic.
const LANE: f32 = 1.75;
const VERGE: f32 = 4.4;

struct Filler {
    items: Vec<Item>,
    /// Radius of the round road, or 0.
    road: f32,
}

impl Filler {
    fn free(&self, x: f32, z: f32, size: f32) -> bool {
        let d = (x * x + z * z).sqrt();
        let edge = if size > 18.0 { 300.0 } else { WORLD_RADIUS };
        let street = self.road > 0.0 && size <= 18.0;
        d < edge - size * 0.4
            // Nothing is parked on the round road, and no house stands on the avenues.
            && !(street && (d - self.road).abs() < VERGE + size * 0.3)
            && !(street && size > 4.0 && x.abs().min(z.abs()) < 3.5 + size * 0.42)
            && self.items.iter().all(|o| ((o.hx - x).powi(2) + (o.hz - z).powi(2)).sqrt() > (o.size + size) * 0.46)
    }

    fn put(&mut self, kinds: &[Kind], k: usize, x: f32, z: f32, r: &mut Rng) -> bool {
        let cls = kinds[k].cls;
        let size = SIZE[cls as usize] * if cls == ISLAND_GIANT || cls == SKY_GIANT { 1.0 } else { r.range(0.9, 1.1) };
        if cls != ISLAND_GIANT && cls != SKY_GIANT && !self.free(x, z, size) {
            return false;
        }
        let yaw = r.unit() * TAU;
        self.items.push(Item {
            kind: k as u8,
            cls,
            size,
            hx: x,
            hz: z,
            x,
            z,
            vx: 0.0,
            vz: 0.0,
            yaw,
            yaw_to: yaw,
            lean: [0.0; 2],
            lean_v: [0.0; 2],
            sq: 1.0,
            sq_v: 0.0,
            state: State::Idle,
            t: 0.0,
            by: 0,
            px: x,
            pz: z,
            wobble: 0.0,
            pull: 0.0,
            order: -1,
            phase: r.unit() * TAU,
            // Cars only leave from the road: the others are parked.
            turn: if kinds[k].road > 0.0 { 0.0 } else { kinds[k].turn },
            landed: false,
        });
        true
    }
}

impl Filler {
    /// Cars and buses, evenly spread on the two lanes of the round road: one way inside, the other way outside.
    fn traffic(&mut self, kinds: &[Kind], drivers: &[usize], r: &mut Rng) -> i32 {
        let (road, half) = (self.road, TRAFFIC / 2);
        self.road = 0.0; // here, on the road is the right place
        let mut n = 0;
        for i in 0..TRAFFIC {
            let k = drivers[r.below(drivers.len())];
            let way = if i % 2 == 0 { 1.0 } else { -1.0 };
            let a = ((i / 2) as f32 + r.range(-0.18, 0.18)) / half as f32 * TAU + way * 0.4;
            let d = road + way * LANE;
            if self.put(kinds, k, a.cos() * d, a.sin() * d, r) {
                let Some(it) = self.items.last_mut() else { continue };
                it.turn = kinds[k].turn.abs() * way;
                // The nose of the car is on its +z side.
                it.yaw = (-a.sin() * way).atan2(a.cos() * way);
                it.yaw_to = it.yaw;
                n += 1;
            }
        }
        self.road = road;
        n
    }
}

/// Fill an island: small things around the start, often in rows and rings that are fun to sweep, big ones further out.
pub fn populate(kinds: &[Kind], r: &mut Rng) -> Vec<Item> {
    let road = kinds.iter().map(|k| k.road).fold(0.0, f32::max);
    let mut f = Filler { items: Vec::with_capacity(COUNT.iter().sum::<usize>() + 16), road };
    let drivers: Vec<usize> = (0..kinds.len()).filter(|&k| kinds[k].road > 0.0).collect();
    // Biggest first: the small ones fill the gaps.
    for cls in (1..=SKY_GIANT).rev() {
        let types: Vec<usize> = (0..kinds.len()).filter(|&k| kinds[k].cls == cls && !kinds[k].golden).collect();
        if types.is_empty() {
            continue;
        }
        let mut left = COUNT[cls as usize] as i32;
        if drivers.first().is_some_and(|&k| kinds[k].cls == cls) {
            left -= f.traffic(kinds, &drivers, r);
        }
        let (a, b) = RING[cls as usize];
        let mut guard = 0;
        while left > 0 && guard < 6000 {
            guard += 1;
            let k = types[r.below(types.len())];
            let ang = r.unit() * TAU;
            let d = (a * a + r.unit() * (b * b - a * a)).sqrt();
            let (x, z) = (ang.cos() * d, ang.sin() * d);
            if cls <= 3 && left >= 4 {
                let n = left.min(4 + r.below(4) as i32);
                let ring = r.unit() < 0.4;
                let step = SIZE[cls as usize] * 1.18;
                let dir = r.unit() * TAU;
                let bend = r.range(-0.22, 0.22);
                let rad = n as f32 * step / TAU;
                let (mut lx, mut lz, mut la) = (x, z, dir);
                for i in 0..n {
                    let (px, pz) = if ring {
                        let q = i as f32 / n as f32 * TAU;
                        (x + q.cos() * rad, z + q.sin() * rad)
                    } else {
                        // A gently curved line.
                        lx += la.cos() * step;
                        lz += la.sin() * step;
                        la += bend;
                        (lx, lz)
                    };
                    if f.put(kinds, k, px, pz, r) {
                        left -= 1;
                    }
                }
            } else if f.put(kinds, k, x, z, r) {
                left -= 1;
            }
        }
    }
    // The first bites, right under the beam: something happens at once.
    if let Some(first) = kinds.iter().position(|k| k.cls == 1) {
        for i in 0..6 {
            let q = i as f32;
            f.put(kinds, first, q.cos() * 0.33 * (q + 1.0) + 0.9, -1.2 - q * 0.8, r);
        }
    }
    // The golden friend: always there, a little hidden.
    if let Some(gold) = kinds.iter().position(|k| k.golden) {
        for _ in 0..800 {
            let a = r.unit() * TAU;
            let d = r.range(40.0, 52.0);
            if f.put(kinds, gold, a.cos() * d, a.sin() * d, r) {
                break;
            }
        }
    }
    f.items
}
