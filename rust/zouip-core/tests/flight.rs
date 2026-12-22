//! Whole flights played by robots, from experts to very small children.

use zouip_core::draw::{Drawing, View};
use zouip_core::robot::Robot;
use zouip_core::sim::{home_flight, Band, Event, Phase, Sim, FINALE_TIME};
use zouip_core::world::{Kind, State, BEAM, COUNT, NEED, POINTS, ROAM, WORLD_RADIUS};

fn kinds() -> Vec<Kind> {
    let k = |cls, alive, golden| Kind { cls, float: 0.0, foot: 0.9, alive, golden };
    let mut v = Vec::new();
    for (cls, n) in [(1, 3), (2, 4), (3, 3), (4, 3), (5, 2), (6, 2), (7, 1)] {
        for i in 0..n {
            v.push(k(cls, i % 2 == 0 && cls < 6, false));
        }
    }
    v.push(k(3, true, true));
    v
}
fn sim(seed: u32, band: Band, players: usize) -> Sim {
    Sim::new(kinds(), seed, band, 2, players)
}
fn count(ev: &[Event], f: impl Fn(&Event) -> bool) -> usize {
    ev.iter().filter(|e| f(e)).count()
}
const BANDS: [Band; 3] = [Band::Little, Band::Middle, Band::Big];

#[test]
fn islands_are_full_inside_the_edge_and_never_piled_up() {
    for seed in 0..25 {
        let s = sim(seed, Band::Little, 1);
        for cls in 1..=7 {
            let n = s.items.iter().filter(|i| i.cls == cls && !s.kinds[i.kind as usize].golden).count();
            assert!(n >= COUNT[cls as usize], "seed {seed}, class {cls}: {n}");
        }
        assert_eq!(s.items.iter().filter(|i| s.kinds[i.kind as usize].golden).count(), 1, "seed {seed}");
        for (a, i) in s.items.iter().enumerate() {
            assert!(i.hx.hypot(i.hz) < WORLD_RADIUS);
            for j in &s.items[a + 1..] {
                assert!((i.hx - j.hx).hypot(i.hz - j.hz) > (i.size + j.size) * 0.45);
            }
        }
    }
}

#[test]
fn there_is_always_much_more_to_lift_than_growing_needs() {
    for l in 1..7 {
        assert!(COUNT[l] as f32 * POINTS[l] >= NEED[l] * 1.4, "level {l}");
    }
}

#[test]
fn the_same_seed_gives_the_same_flight() {
    let run = |seed| {
        let mut s = sim(seed, Band::Middle, 1);
        Robot::new(seed, 1.0).play(&mut s, 30.0);
        (s.caught, s.level, s.saucers[0].x.to_bits(), s.items.iter().map(|i| i.x.to_bits() as u64).sum::<u64>())
    };
    assert_eq!(run(7), run(7));
    assert_ne!(run(7), run(8));
}

#[test]
fn an_expert_finishes_every_flight_with_its_three_wishes() {
    for seed in 0..12 {
        for band in BANDS {
            let mut s = sim(seed, band, 1);
            let mut r = Robot::new(seed, 1.0);
            r.clumsy = band == Band::Middle;
            let ev = r.play(&mut s, 400.0);
            assert_eq!(s.phase, Phase::End, "seed {seed} {band:?}: level {} at {:.0} s", s.level, s.time);
            assert_eq!(count(&ev, |e| matches!(e, Event::Grow { .. })), 6);
            assert_eq!(count(&ev, |e| matches!(e, Event::Right { .. })), 3, "seed {seed} {band:?}");
            assert_eq!(count(&ev, |e| matches!(e, Event::Giant { .. })), 1);
            assert!(s.time > 45.0 && s.time < 220.0, "seed {seed} {band:?}: {:.0} s", s.time);
            assert_eq!(s.mistakes > 0, r.clumsy);
        }
    }
}

#[test]
fn children_finish_too_even_steering_at_random() {
    for (skill, band, limit) in [
        (0.7, Band::Middle, 220.0),
        (0.35, Band::Little, 330.0),
        (0.35, Band::Middle, 360.0),
        (0.0, Band::Little, 700.0),
    ] {
        let mut times: Vec<f32> = (0..15)
            .map(|seed| {
                let mut s = sim(seed, band, 1);
                Robot::new(seed * 31, skill).play(&mut s, 1200.0);
                s.time
            })
            .collect();
        times.sort_by(f32::total_cmp);
        println!("skill {skill} {band:?}: median {:.0} s, longest {:.0} s", times[7], times[14]);
        assert!(times[7] < limit, "skill {skill} {band:?}: median {:.0} s", times[7]);
        assert!(times[7] > 80.0, "too short: {:.0} s", times[7]);
    }
}

#[test]
fn something_goes_up_in_the_first_two_seconds() {
    for seed in 0..20 {
        let mut s = sim(seed, Band::Little, 1);
        let ev = Robot::new(seed, 1.0).play(&mut s, 2.0);
        assert!(count(&ev, |e| matches!(e, Event::Zouip { .. })) > 0, "seed {seed}");
    }
}

#[test]
fn two_pilots_stay_together_and_finish_together() {
    for seed in 0..12 {
        let mut s = sim(seed, Band::Big, 2);
        let mut r = Robot::new(seed, 1.0);
        r.mega = true;
        let ev = r.play(&mut s, 500.0);
        assert_eq!(s.phase, Phase::End, "seed {seed}: level {}", s.level);
        assert!(count(&ev, |e| matches!(e, Event::Mega)) > 0);
        let [a, b] = s.saucers[..] else { panic!("two saucers") };
        assert!((a.x - b.x).hypot(a.z - b.z) < BEAM[7] * 6.5);
    }
}

#[test]
fn nothing_is_ever_lost_by_doing_nothing() {
    let mut s = sim(3, Band::Little, 1);
    for _ in 0..60 * 120 {
        s.step(&[[0.0, 0.0]]);
    }
    assert_eq!(s.phase, Phase::Fly);
    assert_eq!(s.mistakes, 0);
    assert!(s.caught > 5, "things come to the light by themselves");
}

#[test]
fn strange_inputs_never_break_a_flight() {
    let mut s = sim(5, Band::Big, 2);
    for i in 0..4000 {
        let v = [f32::NAN, f32::INFINITY, -1e30, 1.0][i % 4];
        s.step(&[[v, 1.0], [0.5, v]]);
        s.set_question(3, [1, 2, 4]); // no right answer: refused
    }
    assert!(s.saucers.iter().all(|q| q.x.is_finite() && q.z.is_finite()));
    assert!(s.items.iter().all(|i| i.x.is_finite() && i.z.is_finite() && i.sq.is_finite() && i.lean[0].is_finite()));
    assert!(s.answer.is_none());
}

#[test]
fn the_three_bubbles_are_always_within_reach() {
    for k in 0..60u32 {
        let mut s = sim(k, Band::Middle, 1);
        s.level = 1 + k as usize % 6;
        let a = k as f32 * 1.7;
        // Fly to an edge, then grant a wish by hand.
        for _ in 0..60 * 20 {
            s.step(&[[a.cos(), a.sin()]]);
            s.level = 1 + k as usize % 6;
            s.fill = 0.0;
            if s.events.iter().any(|e| matches!(e, Event::Ask { .. })) {
                break;
            }
        }
        if !s.events.iter().any(|e| matches!(e, Event::Ask { .. })) {
            continue;
        }
        s.set_question(5, [4, 5, 6]);
        assert_eq!(s.bubbles.len(), 3);
        for b in &s.bubbles {
            assert!(b.x.hypot(b.z) <= ROAM[s.level] + 0.05, "case {k}");
        }
    }
}

#[test]
fn the_crowd_never_leaves_the_island_and_calms_down() {
    let mut s = sim(11, Band::Middle, 1);
    Robot::new(4, 1.0).play(&mut s, 25.0);
    for _ in 0..60 * 5 {
        s.step(&[[0.0, 0.0]]);
    }
    for i in s.items.iter().filter(|i| i.state == State::Idle) {
        assert!(i.x.hypot(i.z) <= WORLD_RADIUS + 0.1);
        if !s.kinds[i.kind as usize].alive && i.pull == 0.0 && i.wobble == 0.0 {
            assert!(i.vx.hypot(i.vz) < 1.5, "a still thing keeps running: {} {}", i.vx, i.vz);
        }
    }
}

#[test]
fn everybody_is_home_at_the_end_and_the_picture_holds_them_all() {
    let mut s = sim(2, Band::Middle, 1);
    Robot::new(2, 1.0).play(&mut s, 400.0);
    assert_eq!(s.phase, Phase::End);
    for i in s.items.iter().filter(|i| i.state == State::Gone) {
        assert_eq!(home_flight(i.order, s.caught, FINALE_TIME).0, 1.0);
    }
    let mut d = Drawing::new(&s);
    let all = [[0.0, 0.0, 0.0, 1.0]; 6]; // planes that accept everything
    let view =
        View { t: 1.0, motion: 1.0, tiny: 0.0, near: 2.0, margin: 1.0, ships: [[0.0, 0.0, 20.0]; 2], planes: all };
    d.update(&mut s, &view);
    let drawn = d.near_n.iter().sum::<u32>() + d.far_n.iter().sum::<u32>();
    assert_eq!(drawn as usize, s.items.len());
    assert!(d.near.iter().chain(&d.far).chain(&d.blobs).all(|v| v.is_finite()));
    // Landing is reported once.
    assert!(!d.landings.is_empty());
    d.update(&mut s, &view);
    assert!(d.landings.is_empty() || d.landings.len() < 64 * 6);
}
