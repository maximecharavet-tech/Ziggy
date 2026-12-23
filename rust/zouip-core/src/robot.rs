//! A pilot for the tests: from an expert to a very small child who steers at random.

use crate::rng::Rng;
use crate::sim::{Phase, Sim, DT};
use crate::world::State;

pub struct Robot {
    /// Chance to aim at something at each decision (0 = always at random, 1 = expert).
    pub skill: f32,
    /// Visits a wrong bubble first.
    pub clumsy: bool,
    pub mega: bool,
    rng: Rng,
    dir: [[f32; 2]; 2],
    ticks: u32,
}

impl Robot {
    pub fn new(seed: u32, skill: f32) -> Robot {
        Robot { skill, clumsy: false, mega: false, rng: Rng::new(seed ^ 0xA5A5), dir: [[0.0; 2]; 2], ticks: 0 }
    }

    /// Where each saucer wants to go.
    pub fn steer(&mut self, sim: &Sim) -> [[f32; 2]; 2] {
        // An expert reacts at once, a child every 0.8 s.
        let every = if self.skill >= 1.0 { 2 } else { 48 };
        if self.ticks % every == 0 {
            for k in 0..sim.saucers.len() {
                let a = self.rng.unit() * std::f32::consts::TAU;
                self.dir[k] = [a.cos() * 0.9, a.sin() * 0.9];
                if self.rng.unit() < self.skill {
                    if let Some((x, z)) = self.target(sim, k) {
                        let s = sim.saucers[k];
                        let d = (x - s.x).hypot(z - s.z).max(1e-3);
                        self.dir[k] = [(x - s.x) / d, (z - s.z) / d];
                    }
                }
            }
        }
        self.ticks += 1;
        self.dir
    }

    fn target(&self, sim: &Sim, k: usize) -> Option<(f32, f32)> {
        let s = sim.saucers[k];
        if let (Some(answer), 0) = (sim.answer, k) {
            let first = sim.bubbles.iter().filter(|b| !b.gone).count() == 3;
            let wrong = self.clumsy && first;
            return sim.bubbles.iter().find(|b| !b.gone && (b.value == answer) != wrong).map(|b| (b.x, b.z));
        }
        // Rings and stars are fun: a child goes there when they are close.
        if k == 0 {
            if let Some(g) = sim.gates.iter().find(|g| !g.done) {
                return Some((g.x, g.z));
            }
            let near = sim
                .stars
                .iter()
                .filter(|q| !q.got && q.wait <= 0.0)
                .map(|q| ((q.x - s.x).hypot(q.z - s.z), (q.x, q.z)))
                .min_by(|a, b| a.0.total_cmp(&b.0));
            if let Some((d, p)) = near {
                if d < sim.beam() * 4.0 {
                    return Some(p);
                }
            }
        }
        let mate = sim.saucers[0];
        let power = sim.power();
        let sight = if self.skill >= 1.0 { f32::MAX } else { sim.beam() * 7.0 };
        let weight = |i: &crate::world::Item| {
            let d = (i.x - s.x).hypot(i.z - s.z);
            let wished = sim.wish.is_some_and(|w| w.kind == i.kind);
            d * if wished {
                0.3
            } else if i.cls as usize + 1 >= sim.level {
                1.0
            } else {
                2.5
            }
        };
        sim.items
            .iter()
            .filter(|i| i.state == State::Idle && i.cls <= power)
            .filter(|i| k == 0 || (i.x - mate.x).hypot(i.z - mate.z) < sim.beam() * 4.0)
            .map(|i| (weight(i), (i.x, i.z)))
            .filter(|(w, _)| *w < sight)
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .map(|(_, p)| p)
            .or(if k == 0 { sim.hint } else { Some((mate.x, mate.z)) })
    }

    /// Plays until the end, or `seconds`. `ask` answers for the page: it writes the questions.
    pub fn play(&mut self, sim: &mut Sim, seconds: f32) -> Vec<crate::sim::Event> {
        let mut all = Vec::new();
        for _ in 0..(seconds / DT) as u32 {
            if sim.phase == Phase::End {
                break;
            }
            if self.mega {
                sim.use_mega();
            }
            let dir = self.steer(sim);
            sim.step(&dir);
            let events = std::mem::take(&mut sim.events);
            for e in &events {
                if let crate::sim::Event::Ask { n, .. } = *e {
                    let n = n as i32;
                    sim.set_question(n, [n + 1, n, n + 2]);
                }
            }
            all.extend(events);
        }
        all
    }
}
