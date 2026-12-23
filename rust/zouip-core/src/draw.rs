//! What the camera sees, ready for the graphics chip: one 4×4 matrix per
//! visible thing, sorted by kind and by level of detail (three), plus their shadows.
//! Nothing is allocated here: the buffers are made once and reused.

use crate::sim::{home_flight, Phase, Sim};
use crate::world::State;

/// What the page gives for one picture.
pub struct View {
    /// Seconds, for the little idle movements.
    pub t: f32,
    /// 1, or less with reduced motion.
    pub motion: f32,
    /// Smaller things are not drawn at all.
    pub tiny: f32,
    /// Where the camera is, and how big (size ÷ distance) a thing must look to deserve its full model, or its simple one.
    pub cam: [f32; 3],
    pub near: f32,
    pub mini: f32,
    /// Margin around a thing (its shadow can enter the picture first).
    pub margin: f32,
    /// There is something to throw a shadow on around the island too (the sea).
    pub floor: bool,
    /// Saucers as drawn: x, z, height of the hatch.
    pub ships: [[f32; 3]; 2],
    /// Six planes (nx, ny, nz, d) of the view.
    pub planes: [[f32; 4]; 6],
}

/// A thing that just touched the ground on its way home: x, z, size.
pub type Landing = [f32; 3];

pub struct Drawing {
    /// First matrix of each kind in `near` and `far`.
    pub first: Vec<u32>,
    pub near: Vec<f32>,
    pub far: Vec<f32>,
    pub mini: Vec<f32>,
    pub near_n: Vec<u32>,
    pub far_n: Vec<u32>,
    pub mini_n: Vec<u32>,
    pub blobs: Vec<f32>,
    pub blob_n: u32,
    pub landings: Vec<Landing>,
}

impl Drawing {
    pub fn new(sim: &Sim) -> Drawing {
        let kinds = sim.kinds.len();
        let mut first = vec![0u32; kinds + 1];
        for i in &sim.items {
            first[i.kind as usize + 1] += 1;
        }
        for k in 0..kinds {
            first[k + 1] += first[k];
        }
        let n = sim.items.len();
        Drawing {
            first,
            near: vec![0.0; n * 16],
            far: vec![0.0; n * 16],
            mini: vec![0.0; n * 16],
            near_n: vec![0; kinds],
            far_n: vec![0; kinds],
            mini_n: vec![0; kinds],
            blobs: vec![0.0; n * 16],
            blob_n: 0,
            landings: Vec::with_capacity(64),
        }
    }

    pub fn update(&mut self, sim: &mut Sim, v: &View) {
        self.near_n.fill(0);
        self.far_n.fill(0);
        self.mini_n.fill(0);
        self.blob_n = 0;
        self.landings.clear();
        let fly = sim.phase == Phase::Fly;
        let caught = sim.caught;
        let ft = sim.finale_t;
        for it in &mut sim.items {
            let k = sim.kinds[it.kind as usize];
            let (mut x, mut z) = (it.x, it.z);
            let mut y = k.float * it.size * (1.0 + 0.25 * (v.t * 1.4 + it.phase).sin() * v.motion);
            let mut size = it.size;
            let (mut yaw, mut tx, mut tz) = (it.yaw, it.lean[1], -it.lean[0]);
            let mut sq = 1.0 + (it.sq - 1.0) * v.motion.max(0.35);
            match it.state {
                State::Idle => {
                    if size < v.tiny || !visible(&v.planes, x, y + size * 0.5, z, size * v.margin) {
                        continue;
                    }
                    if k.alive {
                        // They breathe, and hop from time to time.
                        let b = (v.t * 3.1 + it.phase * 3.0).sin();
                        sq *= 1.0 + 0.025 * b * v.motion;
                        let hop = (v.t * 0.9 + it.phase * 2.3).sin();
                        if hop > 0.72 || it.pull > 0.0 {
                            let h = (v.t * 9.0 + it.phase).sin().abs();
                            y += h * size * (0.7 * (hop - 0.72).max(0.0) + 0.14 * it.pull) * v.motion;
                            sq *= 1.0 + 0.1 * h * v.motion;
                        }
                    } else if it.pull > 0.0 {
                        y += (v.t * 17.0 + it.phase).sin().abs() * size * 0.07 * it.pull * v.motion;
                    }
                }
                State::Lift => {
                    // Up the beam in a whirl, stretching, then into the hatch.
                    let s = v.ships[(it.by as usize).min(1)];
                    let t = it.t;
                    let e = t * t * (3.0 - 2.0 * t);
                    let a = t * 7.5 + it.phase;
                    let wide = (1.0 - e) * (0.35 * it.size + 0.18 * s[2]) * v.motion.max(0.2) * t * 2.0;
                    let go = (e * 1.3).min(1.0);
                    x = it.px + (s[0] - it.px) * go + a.cos() * wide;
                    z = it.pz + (s[1] - it.pz) * go + a.sin() * wide;
                    y += (s[2] - y) * e;
                    size *= 1.0 - e * if it.cls >= 7 { 0.93 } else { 0.8 };
                    yaw += t * 9.0 * v.motion.max(0.2);
                    tx += (t * 6.0).sin() * 0.55 * v.motion;
                    tz += (t * 5.0 + it.phase).cos() * 0.35 * t * v.motion;
                    sq *= 1.0 + (t * std::f32::consts::PI).sin() * 0.4;
                }
                State::Gone => {
                    if fly {
                        continue;
                    }
                    let (f, after) = home_flight(it.order, caught, ft);
                    if f <= 0.0 {
                        continue;
                    }
                    let s = v.ships[(it.by as usize).min(1)];
                    x = s[0] + (it.hx - s[0]) * f;
                    z = s[1] + (it.hz - s[1]) * f;
                    let arc = (f * std::f32::consts::PI).sin();
                    y += s[2] * (1.0 - f) * (1.0 - f) + arc * (14.0 + it.size * 1.4);
                    // From so far away, little ones are drawn bigger while they fly.
                    size *= (f * 4.0).min(1.0) * (1.0 + arc * (2.6 / it.size - 0.4).max(0.0));
                    yaw += (1.0 - f) * 9.0 * v.motion;
                    tx = (1.0 - f) * 5.0 * v.motion;
                    tz = 0.0;
                    if f >= 1.0 {
                        if !it.landed {
                            it.landed = true;
                            if self.landings.len() < 64 {
                                self.landings.push([it.hx, it.hz, it.size]);
                            }
                        }
                        // Two bounces, and a last wobble of jelly.
                        let fade = (-after * 5.0).exp() * v.motion;
                        y += it.size * 0.55 * fade * (after * 8.0).sin().abs();
                        sq = 1.0 - 0.32 * fade * (after * 16.0).cos();
                    }
                }
            }
            let look =
                size / ((x - v.cam[0]).powi(2) + (y - v.cam[1]).powi(2) + (z - v.cam[2]).powi(2)).sqrt().max(0.1);
            let (list, count) = if look < v.mini {
                (&mut self.mini, &mut self.mini_n)
            } else if look < v.near {
                (&mut self.far, &mut self.far_n)
            } else {
                (&mut self.near, &mut self.near_n)
            };
            let kind = it.kind as usize;
            let at = (self.first[kind] + count[kind]) as usize * 16;
            count[kind] += 1;
            matrix(&mut list[at..at + 16], [x, y, z], yaw, tx, tz, size / sq.sqrt(), size * sq);
            // No shadow in the empty sky.
            if y < it.size * 2.0 && (v.floor || x * x + z * z < 84.0 * 84.0) {
                let w = it.size * k.foot * (1.0 - 0.3 * (y / it.size).clamp(0.0, 1.0));
                let b = self.blob_n as usize * 16;
                let m = &mut self.blobs[b..b + 16];
                m.copy_from_slice(&[
                    w,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    1.0,
                    0.0,
                    0.0,
                    0.0,
                    0.0,
                    w,
                    0.0,
                    x,
                    0.11 + (b % 112) as f32 * 0.0002,
                    z,
                    1.0,
                ]);
                self.blob_n += 1;
            }
        }
    }
}

fn visible(planes: &[[f32; 4]; 6], x: f32, y: f32, z: f32, r: f32) -> bool {
    planes.iter().all(|p| p[0] * x + p[1] * y + p[2] * z + p[3] >= -r)
}

/// Column-major T · Rx(tx) · Rz(tz) · Ry(yaw) · S(wide, tall, wide): it turns first, then leans in the world's directions.
fn matrix(m: &mut [f32], p: [f32; 3], yaw: f32, tx: f32, tz: f32, wide: f32, tall: f32) {
    let (sy, cy) = yaw.sin_cos();
    let (sx, cx) = tx.sin_cos();
    let (sz, cz) = tz.sin_cos();
    // Rz · Ry
    let a = [[cz * cy, sz * cy, -sy], [-sz, cz, 0.0], [cz * sy, sz * sy, cy]];
    for (c, col) in a.iter().enumerate() {
        let s = if c == 1 { tall } else { wide };
        m[c * 4] = col[0] * s;
        m[c * 4 + 1] = (cx * col[1] - sx * col[2]) * s;
        m[c * 4 + 2] = (sx * col[1] + cx * col[2]) * s;
        m[c * 4 + 3] = 0.0;
    }
    m[12..16].copy_from_slice(&[p[0], p[1], p[2], 1.0]);
}

#[cfg(test)]
mod tests {
    use super::matrix;

    #[test]
    fn matrices_keep_lengths_and_right_angles() {
        let mut m = [0.0f32; 16];
        matrix(&mut m, [1.0, 2.0, 3.0], 0.7, 0.4, -0.3, 2.0, 3.0);
        let col = |c: usize| [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]];
        let dot = |a: [f32; 3], b: [f32; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        for (c, s) in [(0, 2.0f32), (1, 3.0), (2, 2.0)] {
            assert!((dot(col(c), col(c)).sqrt() - s).abs() < 1e-4);
        }
        assert!(
            dot(col(0), col(1)).abs() < 1e-4 && dot(col(0), col(2)).abs() < 1e-4 && dot(col(1), col(2)).abs() < 1e-4
        );
        assert_eq!(&m[12..], &[1.0, 2.0, 3.0, 1.0]);
    }
}
