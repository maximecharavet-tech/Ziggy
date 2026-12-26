//! Whole flights played by robots, from experts to very small children.

use zouip_core::draw::{Drawing, View};
use zouip_core::robot::Robot;
use zouip_core::sim::{home_flight, Band, Event, Phase, Sim, FINALE_TIME};
use zouip_core::world::{Kind, State, BEAM, COUNT, NEED, POINTS, ROAM, WORLD_RADIUS};

fn kinds() -> Vec<Kind> {
    let k = |cls, alive, golden| Kind { cls, foot: 0.9, alive, golden, ..Default::default() };
    let mut v = Vec::new();
    for (cls, n) in [(1, 3), (2, 4), (3, 3), (4, 3), (5, 2), (6, 2), (7, 1), (8, 2), (9, 2), (10, 1)] {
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
        for cls in 1..=10 {
            let n = s.items.iter().filter(|i| i.cls == cls && !s.kinds[i.kind as usize].golden).count();
            assert!(n >= COUNT[cls as usize], "seed {seed}, class {cls}: {n}");
        }
        assert_eq!(s.items.iter().filter(|i| s.kinds[i.kind as usize].golden).count(), 1, "seed {seed}");
        for (a, i) in s.items.iter().enumerate() {
            let edge = if i.cls > 7 { 300.0 } else { WORLD_RADIUS };
            assert!(i.hx.hypot(i.hz) < edge);
            for j in &s.items[a + 1..] {
                let d = (i.hx - j.hx).hypot(i.hz - j.hz);
                assert!(d > (i.size + j.size) * 0.45, "seed {seed}: classes {} and {}", i.cls, j.cls);
            }
        }
    }
}

/// The town: cars on its round road, planes that turn in the sky.
fn town() -> Vec<Kind> {
    let mut v = kinds();
    for k in v.iter_mut().filter(|k| k.cls == 5) {
        (k.turn, k.road) = (0.12, 41.5);
    }
    if let Some(k) = v.iter_mut().find(|k| k.cls == 8) {
        k.turn = 0.04;
    }
    v
}

#[test]
fn cars_keep_to_the_road_and_planes_turn_in_the_sky() {
    for seed in 0..8 {
        let mut s = Sim::new(town(), seed, Band::Middle, 2, 1);
        for cls in 1..=10 {
            let n = s.items.iter().filter(|i| i.cls == cls && !s.kinds[i.kind as usize].golden).count();
            assert!(n >= COUNT[cls as usize], "seed {seed}, class {cls}: {n}");
        }
        let cars: Vec<usize> = (0..s.items.len()).filter(|&i| s.items[i].cls == 5 && s.items[i].turn != 0.0).collect();
        let planes: Vec<usize> =
            (0..s.items.len()).filter(|&i| s.items[i].cls == 8 && s.items[i].turn != 0.0).collect();
        assert!(cars.len() >= 10 && planes.len() >= 5, "seed {seed}: {} cars, {} planes", cars.len(), planes.len());
        // The road is free at the start.
        for i in s.items.iter().filter(|i| i.turn == 0.0 && i.cls < 7) {
            assert!((i.x.hypot(i.z) - 41.5).abs() > 4.0, "seed {seed}: class {} on the road", i.cls);
        }
        let before: Vec<(f32, f32)> = s.items.iter().map(|i| (i.x, i.z)).collect();
        for _ in 0..60 * 40 {
            s.step(&[[0.0, 0.0]]);
            s.events.clear();
        }
        for &c in &cars {
            let it = &s.items[c];
            let d = it.x.hypot(it.z);
            assert!((d - 41.5).abs() < 4.5, "seed {seed}: a car left the road ({d:.1})");
            assert!((it.x - before[c].0).hypot(it.z - before[c].1) > 1.0, "seed {seed}: a car is stuck");
            // It looks where it goes.
            let (vx, vz) = (-it.z * it.turn, it.x * it.turn);
            assert!((it.yaw.sin() * vx + it.yaw.cos() * vz) / vx.hypot(vz) > 0.8, "seed {seed}: a car drives sideways");
        }
        for (k, &a) in planes.iter().enumerate() {
            let p = &s.items[a];
            assert!(p.x.hypot(p.z) > 100.0 && p.x.hypot(p.z) < 185.0);
            for &b in &planes[k + 1..] {
                assert!((p.x - s.items[b].x).hypot(p.z - s.items[b].z) > 8.0, "seed {seed}: two planes in one place");
            }
        }
        // And the whole flight still works.
        Robot::new(seed, 1.0).play(&mut s, 900.0);
        assert_eq!(s.phase, Phase::End, "seed {seed}: level {}", s.level);
    }
}

#[test]
fn a_wish_of_the_island_is_forgotten_in_the_sky() {
    let mut seen = 0;
    for seed in 0..40 {
        let mut s = sim(seed, Band::Big, 1);
        // Straight to the giant, with a wish still open.
        let mut r = Robot::new(seed, 0.6);
        for _ in 0..60 * 1200 {
            let d = r.steer(&s);
            s.step(&d);
            if s.wish.is_some() && s.level < 7 && s.level >= 5 {
                s.level = 7;
            }
            let sky = s.events.iter().any(|e| matches!(e, Event::Sky));
            s.events.clear();
            if sky {
                assert!(s.wish.map_or(true, |w| s.kinds[w.kind as usize].cls > 7), "seed {seed}");
                seen += 1;
                break;
            }
        }
    }
    assert!(seen > 20, "{seen}");
}

#[test]
fn there_is_always_much_more_to_lift_than_growing_needs() {
    for l in [1, 2, 3, 4, 5, 6, 8, 9] {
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
fn an_expert_finishes_every_flight_with_all_it_has_to_offer() {
    for seed in 0..5 {
        for band in BANDS {
            let mut s = sim(seed, band, 1);
            let mut r = Robot::new(seed, 1.0);
            r.clumsy = band == Band::Middle;
            let ev = r.play(&mut s, 900.0);
            assert_eq!(s.phase, Phase::End, "seed {seed} {band:?}: level {} at {:.0} s", s.level, s.time);
            assert_eq!(count(&ev, |e| matches!(e, Event::Grow { .. })), 9);
            assert_eq!(count(&ev, |e| matches!(e, Event::Sky)), 1);
            // The act in the sky lasts: it is the reward of the flight.
            assert!(s.sky_time() > 40.0, "seed {seed} {band:?}: {:.0} s in the sky", s.sky_time());
            assert_eq!(count(&ev, |e| matches!(e, Event::Race { .. })), 2);
            assert!(count(&ev, |e| matches!(e, Event::RaceWon)) >= 1, "seed {seed} {band:?}");
            assert_eq!(count(&ev, |e| matches!(e, Event::Shower)), 3);
            assert!(count(&ev, |e| matches!(e, Event::Right { .. })) >= 5, "seed {seed} {band:?}");
            assert_eq!(count(&ev, |e| matches!(e, Event::Giant { .. })), 2);
            assert!(s.time > 110.0 && s.time < 480.0, "seed {seed} {band:?}: {:.0} s", s.time);
            assert_eq!(s.mistakes > 0, r.clumsy);
        }
    }
}

#[test]
fn children_finish_too_even_steering_at_random() {
    for (skill, band, limit) in [
        (0.7, Band::Middle, 480.0),
        (0.35, Band::Little, 600.0),
        (0.35, Band::Middle, 640.0),
        (0.0, Band::Little, 1100.0),
    ] {
        let mut times: Vec<f32> = (0..7)
            .map(|seed| {
                let mut s = sim(seed, band, 1);
                Robot::new(seed * 31, skill).play(&mut s, 2400.0);
                s.time
            })
            .collect();
        times.sort_by(f32::total_cmp);
        println!("skill {skill} {band:?}: median {:.0} s, longest {:.0} s", times[3], times[6]);
        assert!(times[3] < limit, "skill {skill} {band:?}: median {:.0} s", times[3]);
        assert!(times[3] > 240.0, "too short: {:.0} s", times[3]);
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
    for seed in 0..6 {
        let mut s = sim(seed, Band::Big, 2);
        let mut r = Robot::new(seed, 1.0);
        r.mega = true;
        let ev = r.play(&mut s, 900.0);
        assert_eq!(s.phase, Phase::End, "seed {seed}: level {}", s.level);
        assert!(count(&ev, |e| matches!(e, Event::Mega)) > 0);
        let [a, b] = s.saucers[..] else { panic!("two saucers") };
        assert!((a.x - b.x).hypot(a.z - b.z) < BEAM[10] * 6.5);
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
        s.level = [1, 2, 3, 4, 5, 6, 8, 9][k as usize % 8];
        let a = k as f32 * 1.7;
        // Fly to an edge, then grant a wish by hand.
        for _ in 0..60 * 20 {
            s.step(&[[a.cos(), a.sin()]]);
            s.level = [1, 2, 3, 4, 5, 6, 8, 9][k as usize % 8];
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
    for i in s.items.iter().filter(|i| i.state == State::Idle && i.cls < 7) {
        assert!(i.x.hypot(i.z) <= WORLD_RADIUS + 0.1);
        if !s.kinds[i.kind as usize].alive && i.pull == 0.0 && i.wobble == 0.0 {
            assert!(i.vx.hypot(i.vz) < 1.5, "a still thing keeps running: {} {}", i.vx, i.vz);
        }
    }
}

#[test]
fn everybody_is_home_at_the_end_and_the_picture_holds_them_all() {
    let mut s = sim(2, Band::Middle, 1);
    Robot::new(2, 1.0).play(&mut s, 900.0);
    assert_eq!(s.phase, Phase::End);
    for i in s.items.iter().filter(|i| i.state == State::Gone) {
        assert_eq!(home_flight(i.order, s.caught, FINALE_TIME).0, 1.0);
    }
    let mut d = Drawing::new(&s);
    let all = [[0.0, 0.0, 0.0, 1.0]; 6]; // planes that accept everything
    let view = View {
        t: 1.0,
        motion: 1.0,
        tiny: 0.0,
        steps: [0.12, 0.06, 0.03],
        cam: [0.0, 1.0, 0.0],
        margin: 1.0,
        floor: true,
        ships: [[0.0, 0.0, 20.0]; 2],
        planes: all,
    };
    d.update(&mut s, &view);
    assert_eq!(d.counts.iter().sum::<u32>() as usize, s.items.len());
    assert!(d.counts.chunks(s.kinds.len()).all(|l| l.iter().sum::<u32>() > 0), "every level of detail is used");
    assert!(d.matrices.iter().all(|v| v.is_finite()));
    // Landing is reported once.
    assert!(!d.landings.is_empty());
    d.update(&mut s, &view);
    assert!(d.landings.is_empty() || d.landings.len() < 64 * 12);
}

#[test]
fn ignoring_a_race_or_a_shower_costs_nothing() {
    let mut s = sim(6, Band::Middle, 1);
    let mut r = Robot::new(6, 1.0);
    let mut seen = 0;
    for _ in 0..60 * 400 {
        // As soon as rings open, the child does something else.
        let dir = if s.gates.is_empty() { r.steer(&s) } else { [[0.0; 2]; 2] };
        s.step(&dir);
        for e in std::mem::take(&mut s.events) {
            match e {
                Event::Ask { n, .. } => s.set_question(n as i32, [n as i32 + 1, n as i32, n as i32 + 2]),
                Event::RaceGone => seen += 1,
                _ => {}
            }
        }
        if seen == 1 {
            break;
        }
    }
    assert_eq!(seen, 1);
    let (level, caught) = (s.level, s.caught);
    r.play(&mut s, 900.0);
    assert!(s.level >= level && s.caught > caught);
    assert_eq!(s.phase, Phase::End);
}

#[test]
fn the_golden_friend_plays_tag_but_can_always_be_caught() {
    for seed in 0..6 {
        let mut s = sim(seed, Band::Little, 1);
        s.level = 4;
        let gold = s.items.iter().position(|i| s.kinds[i.kind as usize].golden).unwrap();
        for _ in 0..60 * 60 {
            s.level = 4;
            s.fill = 0.0;
            let (g, q) = (&s.items[gold], s.saucers[0]);
            if g.state != State::Idle {
                break;
            }
            let d = (g.x - q.x).hypot(g.z - q.z).max(0.01);
            let dir = [(g.x - q.x) / d, (g.z - q.z) / d];
            s.step(&[dir]);
            s.events.clear();
        }
        assert_ne!(s.items[gold].state, State::Idle, "seed {seed}");
    }
}
