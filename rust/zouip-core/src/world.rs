//! What an island holds and where. The names, pictures and sounds of the
//! things stay in the page (`catalog.ts`); here a kind is only numbers.

use crate::rng::Rng;
use std::f32::consts::TAU;

pub const MAX_LEVEL: usize = 7;
pub const WORLD_RADIUS: f32 = 78.0;
/// Beam radius on the ground, by saucer level (1…7).
pub const BEAM: [f32; 8] = [0.0, 1.25, 1.9, 2.9, 4.4, 6.7, 10.0, 15.0];
/// Height of a thing, by size class.
pub const SIZE: [f32; 8] = [0.0, 0.75, 1.15, 1.8, 2.8, 4.6, 7.6, 15.0];
/// What a thing is worth, by class.
pub const POINTS: [f32; 8] = [0.0, 1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 0.0];
/// How many things of each class an island holds.
pub const COUNT: [usize; 8] = [0, 140, 112, 80, 44, 27, 14, 1];
/// Points to lift before growing from level n to n + 1.
pub const NEED: [f32; 7] = [0.0, 28.0, 78.0, 158.0, 226.0, 280.0, 300.0];
/// How far a saucer may go, by level: a small one stays where the small things are.
pub const ROAM: [f32; 8] = [0.0, 31.0, 41.0, 55.0, 67.0, 77.0, 77.0, 77.0];
/// Things are spread between these distances from the start, by class.
const RING: [(f32, f32); 8] =
    [(0.0, 0.0), (2.4, 27.0), (4.0, 37.0), (8.0, 51.0), (14.0, 64.0), (24.0, 71.0), (36.0, 72.0), (58.0, 58.0)];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Kind {
    /// Size class 1…7 (7 = the giant).
    pub cls: u8,
    /// Floats at this height (in sizes).
    pub float: f32,
    /// Shadow width for a height of 1.
    pub foot: f32,
    pub alive: bool,
    pub golden: bool,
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
    pub landed: bool,
}

struct Filler {
    items: Vec<Item>,
}

impl Filler {
    fn free(&self, x: f32, z: f32, size: f32) -> bool {
        (x * x + z * z).sqrt() < WORLD_RADIUS - size * 0.4
            && self.items.iter().all(|o| ((o.hx - x).powi(2) + (o.hz - z).powi(2)).sqrt() > (o.size + size) * 0.46)
    }

    fn put(&mut self, kinds: &[Kind], k: usize, x: f32, z: f32, r: &mut Rng) -> bool {
        let cls = kinds[k].cls;
        let size = SIZE[cls as usize] * if cls == 7 { 1.0 } else { r.range(0.9, 1.1) };
        if cls < 7 && !self.free(x, z, size) {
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
            landed: false,
        });
        true
    }
}

/// Fill an island: small things around the start, often in rows and rings that are fun to sweep, big ones further out.
pub fn populate(kinds: &[Kind], r: &mut Rng) -> Vec<Item> {
    let mut f = Filler { items: Vec::with_capacity(COUNT.iter().sum::<usize>() + 16) };
    // Biggest first: the small ones fill the gaps.
    for cls in (1..=7u8).rev() {
        let types: Vec<usize> = (0..kinds.len()).filter(|&k| kinds[k].cls == cls && !kinds[k].golden).collect();
        if types.is_empty() {
            continue;
        }
        let mut left = COUNT[cls as usize] as i32;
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
