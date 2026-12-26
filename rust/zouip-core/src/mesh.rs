//! Lighter versions of a toy, for when it looks small. Edges are collapsed one
//! after the other, the least visible first (quadric error metric), until the
//! outline would move by more than the allowed error: the shape and the colours
//! stay those of the toy. Runs once per model, when a world opens.

use std::cmp::Ordering;
use std::collections::BinaryHeap;

/// Numbers per vertex: position (3), normal (3), colour (3), lit (1).
pub const STRIDE: usize = 10;

/// One level of detail, ready to draw: shared vertices and triangles.
#[derive(Clone, Debug, Default)]
pub struct Lod {
    pub verts: Vec<f32>,
    pub index: Vec<u32>,
}

type V3 = [f64; 3];

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V3, b: V3) -> V3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
fn unit(a: V3) -> (V3, f64) {
    let l = dot(a, a).sqrt();
    if l < 1e-14 {
        ([0.0, 1.0, 0.0], 0.0)
    } else {
        ([a[0] / l, a[1] / l, a[2] / l], l)
    }
}

/// Sum of squared distances to planes, each with its weight.
#[derive(Clone, Copy, Default)]
struct Quadric {
    m: [f64; 10],
    w: f64,
}

impl Quadric {
    fn plane(n: V3, p: V3, w: f64) -> Quadric {
        let d = -dot(n, p);
        let [a, b, c] = n;
        Quadric { m: [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].map(|v| v * w), w }
    }
    fn add(&mut self, o: &Quadric) {
        for (a, b) in self.m.iter_mut().zip(&o.m) {
            *a += b;
        }
        self.w += o.w;
    }
    /// Mean squared distance of `p` to the planes.
    fn at(&self, p: V3) -> f64 {
        let [x, y, z] = p;
        let m = &self.m;
        let e = m[0] * x * x
            + 2.0 * m[1] * x * y
            + 2.0 * m[2] * x * z
            + 2.0 * m[3] * x
            + m[4] * y * y
            + 2.0 * m[5] * y * z
            + 2.0 * m[6] * y
            + m[7] * z * z
            + 2.0 * m[8] * z
            + m[9];
        if self.w > 0.0 {
            e.abs() / self.w
        } else {
            0.0
        }
    }
}

/// A possible collapse: `from` moves onto `to`. The cheapest comes out of the heap first.
struct Move {
    cost: f64,
    from: u32,
    to: u32,
    stamps: (u32, u32),
}
impl Ord for Move {
    fn cmp(&self, o: &Self) -> Ordering {
        o.cost.total_cmp(&self.cost).then_with(|| (o.from, o.to).cmp(&(self.from, self.to)))
    }
}
impl PartialOrd for Move {
    fn partial_cmp(&self, o: &Self) -> Option<Ordering> {
        Some(self.cmp(o))
    }
}
impl PartialEq for Move {
    fn eq(&self, o: &Self) -> bool {
        self.cmp(o) == Ordering::Equal
    }
}
impl Eq for Move {}

#[derive(Clone, Copy)]
struct Tri {
    /// Corners: welded points, and the vertex of the soup that gives normal and colour there.
    p: [u32; 3],
    w: [u32; 3],
    /// A flat facet: its normal follows the triangle.
    flat: bool,
    alive: bool,
    /// The closed part of the toy (an eye, a wheel…) it belongs to.
    part: u32,
}

struct Mesh<'a> {
    soup: &'a [f32],
    at: Vec<V3>,
    tris: Vec<Tri>,
    /// Triangles around each point.
    around: Vec<Vec<u32>>,
    q: Vec<Quadric>,
    border: Vec<bool>,
    stamp: Vec<u32>,
    gone: Vec<bool>,
    /// Radius of each part.
    parts: Vec<f64>,
}

/// Same key → same number, numbered in order of appearance.
fn group(keys: &[u128]) -> (Vec<u32>, Vec<u32>) {
    let mut order: Vec<u32> = (0..keys.len() as u32).collect();
    order.sort_unstable_by_key(|&i| (keys[i as usize], i));
    let mut first = vec![0u32; keys.len()];
    let mut lead = 0;
    for (n, &i) in order.iter().enumerate() {
        if n == 0 || keys[i as usize] != keys[lead as usize] {
            lead = i;
        }
        first[i as usize] = lead;
    }
    let mut id = vec![u32::MAX; keys.len()];
    let mut heads = Vec::new();
    for i in 0..keys.len() {
        let f = first[i] as usize;
        if id[f] == u32::MAX {
            id[f] = heads.len() as u32;
            heads.push(f as u32);
        }
        id[i] = id[f];
    }
    (id, heads)
}

fn root(up: &mut [u32], mut a: u32) -> u32 {
    while up[a as usize] != a {
        up[a as usize] = up[up[a as usize] as usize];
        a = up[a as usize];
    }
    a
}

impl<'a> Mesh<'a> {
    fn new(soup: &'a [f32]) -> Mesh<'a> {
        let n = soup.len() / STRIDE / 3 * 3;
        let get = |i: usize, o: usize| -> V3 {
            let v = &soup[i * STRIDE + o..];
            [f64::from(v[0]), f64::from(v[1]), f64::from(v[2])]
        };
        // Corners at the same place are one point.
        let cell = |v: f64| ((v * 20_000.0).round() as i64 + (1 << 30)) as u128;
        let keys: Vec<u128> = (0..n)
            .map(|i| {
                let p = get(i, 0);
                cell(p[0]) << 80 | cell(p[1]) << 40 | cell(p[2])
            })
            .collect();
        let (id, heads) = group(&keys);
        let at: Vec<V3> = heads.iter().map(|&h| get(h as usize, 0)).collect();
        let mut up: Vec<u32> = (0..at.len() as u32).collect();
        let mut m = Mesh {
            soup,
            around: vec![Vec::new(); at.len()],
            q: vec![Quadric::default(); at.len()],
            border: vec![false; at.len()],
            stamp: vec![0; at.len()],
            gone: vec![false; at.len()],
            parts: Vec::new(),
            tris: Vec::with_capacity(n / 3),
            at,
        };
        for t in 0..n / 3 {
            let w = [t * 3, t * 3 + 1, t * 3 + 2];
            let p = w.map(|i| id[i]);
            if p[0] == p[1] || p[1] == p[2] || p[0] == p[2] {
                continue;
            }
            let [a, b, c] = p.map(|i| m.at[i as usize]);
            let (nor, twice) = unit(cross(sub(b, a), sub(c, a)));
            if twice < 1e-10 {
                continue;
            }
            let flat = w.iter().all(|&i| dot(unit(get(i, 3)).0, nor) > 0.9995);
            let k = m.tris.len() as u32;
            m.tris.push(Tri { p, w: w.map(|i| i as u32), flat, alive: true, part: 0 });
            let q = Quadric::plane(nor, a, twice / 2.0);
            for i in p {
                m.around[i as usize].push(k);
                m.q[i as usize].add(&q);
            }
            let r = root(&mut up, p[0]);
            for i in &p[1..] {
                let o = root(&mut up, *i);
                up[o as usize] = r;
            }
        }
        // Parts and their size.
        let mut name = vec![u32::MAX; m.at.len()];
        let mut boxes: Vec<(V3, V3)> = Vec::new();
        for t in &mut m.tris {
            let r = root(&mut up, t.p[0]) as usize;
            if name[r] == u32::MAX {
                name[r] = boxes.len() as u32;
                boxes.push(([f64::MAX; 3], [f64::MIN; 3]));
            }
            t.part = name[r];
            let b = &mut boxes[t.part as usize];
            for i in t.p {
                for a in 0..3 {
                    b.0[a] = b.0[a].min(m.at[i as usize][a]);
                    b.1[a] = b.1[a].max(m.at[i as usize][a]);
                }
            }
        }
        m.parts = boxes.iter().map(|(a, b)| dot(sub(*b, *a), sub(*b, *a)).sqrt() / 2.0).collect();
        m.hold_edges();
        m
    }

    fn corner(&self, t: usize, p: u32) -> Option<usize> {
        self.tris[t].p.iter().position(|&i| i == p)
    }

    fn colour(&self, w: u32) -> V3 {
        let v = &self.soup[w as usize * STRIDE + 6..];
        [f64::from(v[0]), f64::from(v[1]), f64::from(v[2])]
    }
    fn normal(&self, w: u32) -> V3 {
        let v = &self.soup[w as usize * STRIDE + 3..];
        [f64::from(v[0]), f64::from(v[1]), f64::from(v[2])]
    }

    /// Open rims and lines between two colours must keep their shape.
    fn hold_edges(&mut self) {
        for t in 0..self.tris.len() {
            for c in 0..3 {
                let tri = self.tris[t];
                let (a, b) = (tri.p[c], tri.p[(c + 1) % 3]);
                let twin = self.around[a as usize]
                    .iter()
                    .copied()
                    .find(|&o| o as usize != t && self.corner(o as usize, b).is_some());
                let hold = match twin {
                    None => {
                        self.border[a as usize] = true;
                        self.border[b as usize] = true;
                        true
                    }
                    Some(o) => {
                        let far = |x: u32, y: u32| {
                            let (p, q) = (self.colour(x), self.colour(y));
                            (0..3).any(|i| (p[i] - q[i]).abs() > 0.25)
                        };
                        let i = self.corner(o as usize, a).unwrap_or(0);
                        far(tri.w[c], self.tris[o as usize].w[i])
                    }
                };
                if hold {
                    let (pa, pb, pc) = (self.at[a as usize], self.at[b as usize], self.at[tri.p[(c + 2) % 3] as usize]);
                    let e = sub(pb, pa);
                    let (nor, _) = unit(cross(e, sub(pc, pa)));
                    let (side, _) = unit(cross(e, nor));
                    let q = Quadric::plane(side, pa, dot(e, e) * 2.0);
                    self.q[a as usize].add(&q);
                    self.q[b as usize].add(&q);
                }
            }
        }
    }

    fn neighbours(&self, p: u32, out: &mut Vec<u32>) {
        out.clear();
        for &t in &self.around[p as usize] {
            let tri = &self.tris[t as usize];
            if tri.alive {
                out.extend(tri.p.iter().copied().filter(|&i| i != p));
            }
        }
        out.sort_unstable();
        out.dedup();
    }

    /// The cheaper way to collapse an edge.
    fn weigh(&self, a: u32, b: u32) -> Move {
        let mut q = self.q[a as usize];
        q.add(&self.q[b as usize]);
        let (ab, ba) = (q.at(self.at[b as usize]), q.at(self.at[a as usize]));
        // A point of an open rim stays on it.
        let (fa, fb) = (self.border[a as usize], self.border[b as usize]);
        let a_moves = if fa != fb { fb } else { ab <= ba };
        let (from, to, cost) = if a_moves { (a, b, ab) } else { (b, a, ba) };
        Move { cost, from, to, stamps: (self.stamp[from as usize], self.stamp[to as usize]) }
    }

    /// Would the surface fold or turn over?
    fn allowed(&self, from: u32, to: u32, na: &mut Vec<u32>, nb: &mut Vec<u32>) -> bool {
        let mut shared = 0;
        for &t in &self.around[from as usize] {
            let tri = &self.tris[t as usize];
            if !tri.alive {
                continue;
            }
            if tri.p.contains(&to) {
                shared += 1;
                continue;
            }
            // The two other corners already have a triangle with `to`: a small closed part would become flat.
            let [c, d] = match tri.p.iter().position(|&i| i == from) {
                Some(k) => [tri.p[(k + 1) % 3], tri.p[(k + 2) % 3]],
                None => return false,
            };
            let twin = |&&o: &&u32| {
                let o = &self.tris[o as usize];
                o.alive && o.p.contains(&c) && o.p.contains(&d)
            };
            if self.around[to as usize].iter().any(|o| twin(&o)) {
                return false;
            }
            let old = tri.p.map(|i| self.at[i as usize]);
            let new = tri.p.map(|i| self.at[if i == from { to } else { i } as usize]);
            let (n0, _) = unit(cross(sub(old[1], old[0]), sub(old[2], old[0])));
            let (n1, l1) = unit(cross(sub(new[1], new[0]), sub(new[2], new[0])));
            if l1 < 1e-9 || dot(n0, n1) < 0.2 {
                return false;
            }
        }
        if shared == 0 || shared > 2 || (self.border[from as usize] && self.border[to as usize] && shared != 1) {
            return false;
        }
        self.neighbours(from, na);
        self.neighbours(to, nb);
        na.iter().filter(|i| nb.binary_search(i).is_ok()).count() == shared
    }

    fn collapse(&mut self, from: u32, to: u32) {
        // What the point `to` looks like, seen from each triangle around it.
        let looks: Vec<u32> = self.around[to as usize]
            .iter()
            .filter(|&&t| self.tris[t as usize].alive)
            .filter_map(|&t| self.corner(t as usize, to).map(|c| self.tris[t as usize].w[c]))
            .collect();
        for t in std::mem::take(&mut self.around[from as usize]) {
            let k = t as usize;
            if !self.tris[k].alive {
                continue;
            }
            if self.tris[k].p.contains(&to) {
                self.tris[k].alive = false;
                continue;
            }
            let Some(c) = self.corner(k, from) else { continue };
            let w = self.tris[k].w[c];
            let (n, rgb) = (self.normal(w), self.colour(w));
            let like = |o: u32| {
                let d = sub(rgb, self.colour(o));
                dot(n, self.normal(o)) - 3.0 * dot(d, d).sqrt()
            };
            if let Some(&best) = looks.iter().max_by(|a, b| like(**a).total_cmp(&like(**b)).then_with(|| b.cmp(a))) {
                self.tris[k].w[c] = best;
            }
            self.tris[k].p[c] = to;
            self.around[to as usize].push(t);
        }
        let q = self.q[from as usize];
        self.q[to as usize].add(&q);
        self.gone[from as usize] = true;
        self.stamp[to as usize] += 1;
        let tris = &self.tris;
        self.around[to as usize].retain(|&t| tris[t as usize].alive);
    }

    /// The model as it is now, without the parts too small to be seen.
    fn picture(&self, error: f64) -> Lod {
        let mut raw: Vec<[f32; STRIDE]> = Vec::new();
        for t in self.tris.iter().filter(|t| t.alive && self.parts[t.part as usize] > error * 1.2) {
            let [a, b, c] = t.p.map(|i| self.at[i as usize]);
            let (n, _) = unit(cross(sub(b, a), sub(c, a)));
            for k in 0..3 {
                let mut v = [0.0f32; STRIDE];
                v.copy_from_slice(&self.soup[t.w[k] as usize * STRIDE..(t.w[k] as usize + 1) * STRIDE]);
                for i in 0..3 {
                    v[i] = self.at[t.p[k] as usize][i] as f32;
                    if t.flat {
                        v[3 + i] = n[i] as f32;
                    }
                }
                raw.push(v);
            }
        }
        let keys: Vec<u128> = raw
            .iter()
            .map(|v| {
                let mut key = 0u128;
                for (i, x) in v.iter().enumerate() {
                    let (steps, bits) = match i {
                        0..=2 => (8192.0, 16),
                        3..=5 => (127.0, 9),
                        6..=8 => (255.0, 9),
                        _ => (1.0, 2),
                    };
                    let q = (f64::from(*x) * steps).round() as i64 + (1 << (bits - 1));
                    key = key << bits | (q.clamp(0, (1 << bits) - 1) as u128);
                }
                key
            })
            .collect();
        let (index, heads) = group(&keys);
        Lod { verts: heads.iter().flat_map(|&h| raw[h as usize]).collect(), index }
    }
}

/// `soup`: triangles without shared corners, `STRIDE` numbers per corner. One model per allowed error (in units of
/// the soup, growing).
pub fn lods(soup: &[f32], errors: &[f32]) -> Vec<Lod> {
    let mut m = Mesh::new(soup);
    let (mut na, mut nb) = (Vec::new(), Vec::new());
    let mut heap = BinaryHeap::new();
    for p in 0..m.at.len() as u32 {
        m.neighbours(p, &mut na);
        heap.extend(na.iter().filter(|&&o| o > p).map(|&o| m.weigh(p, o)));
    }
    let mut out = Vec::with_capacity(errors.len());
    for &error in errors {
        let limit = f64::from(error).powi(2);
        while heap.peek().is_some_and(|x| x.cost <= limit) {
            let Some(x) = heap.pop() else { break };
            let (from, to) = (x.from, x.to);
            if m.gone[from as usize]
                || m.gone[to as usize]
                || x.stamps != (m.stamp[from as usize], m.stamp[to as usize])
                || !m.allowed(from, to, &mut na, &mut nb)
            {
                continue;
            }
            m.collapse(from, to);
            m.neighbours(to, &mut na);
            for &o in &na {
                heap.push(m.weigh(to, o));
            }
        }
        out.push(m.picture(f64::from(error)));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A ball of radius `r` around `c`, smooth or with flat facets.
    fn ball(r: f32, c: [f32; 3], rgb: [f32; 3], seg: usize, flat: bool, soup: &mut Vec<f32>) {
        let rows = seg / 2;
        let p = |i: usize, j: usize| {
            let (a, b) = (i as f32 / seg as f32 * std::f32::consts::TAU, j as f32 / rows as f32 * std::f32::consts::PI);
            [b.sin() * a.cos(), b.cos(), -b.sin() * a.sin()]
        };
        let mut tri = |v: [[f32; 3]; 3]| {
            let e = |a: [f32; 3], b: [f32; 3]| sub(a.map(f64::from), b.map(f64::from));
            let (n, l) = unit(cross(e(v[1], v[0]), e(v[2], v[0])));
            if l < 1e-9 {
                return;
            }
            for q in v {
                let k = if flat { n.map(|x| x as f32) } else { q };
                soup.extend([
                    q[0] * r + c[0],
                    q[1] * r + c[1],
                    q[2] * r + c[2],
                    k[0],
                    k[1],
                    k[2],
                    rgb[0],
                    rgb[1],
                    rgb[2],
                    0.0,
                ]);
            }
        };
        for i in 0..seg {
            for j in 0..rows {
                let [a, b, c, d] = [p(i, j), p(i + 1, j), p(i, j + 1), p(i + 1, j + 1)];
                tri([a, c, b]);
                tri([b, c, d]);
            }
        }
    }
    fn at(l: &Lod, i: u32) -> V3 {
        let v = &l.verts[i as usize * STRIDE..];
        [f64::from(v[0]), f64::from(v[1]), f64::from(v[2])]
    }

    #[test]
    fn a_ball_gets_lighter_but_stays_a_closed_round_ball() {
        let mut soup = Vec::new();
        ball(0.5, [0.0, 0.5, 0.0], [1.0, 0.2, 0.2], 32, false, &mut soup);
        let full = soup.len() / STRIDE / 3;
        let l = lods(&soup, &[0.0015, 0.012, 0.038]);
        let n: Vec<usize> = l.iter().map(|l| l.index.len() / 3).collect();
        println!(
            "ball: {full} → {n:?} triangles, {:?} corners",
            l.iter().map(|l| l.verts.len() / STRIDE).collect::<Vec<_>>()
        );
        assert!(n[0] <= full && n[1] < full / 3 && n[2] < full / 7 && n[2] >= 12, "{full} → {n:?}");
        for (k, l) in l.iter().enumerate() {
            // Corners stay on the ball, faces stay close to it and look outwards.
            for t in l.index.chunks(3) {
                let [a, b, c] = [at(l, t[0]), at(l, t[1]), at(l, t[2])];
                let mid = [0, 1, 2].map(|i| (a[i] + b[i] + c[i]) / 3.0 - [0.0, 0.5, 0.0][i]);
                let (nor, _) = unit(cross(sub(b, a), sub(c, a)));
                assert!(dot(nor, mid) > 0.0, "level {k}: a face looks inwards");
                assert!(dot(mid, mid).sqrt() > 0.5 - [0.006, 0.03, 0.09][k], "level {k}: {}", dot(mid, mid).sqrt());
            }
            // Closed: every edge has its twin.
            let place = |i: u32| at(l, i).map(|v| (v * 1e4).round() as i64);
            let mut edges = std::collections::HashMap::new();
            for t in l.index.chunks(3) {
                for c in 0..3 {
                    *edges.entry((place(t[c]), place(t[(c + 1) % 3]))).or_insert(0) += 1;
                }
            }
            assert!(edges.iter().all(|((a, b), n)| edges.get(&(*b, *a)) == Some(n)), "level {k}: a hole");
        }
    }

    #[test]
    fn colours_facets_and_small_parts_are_kept_until_too_small_to_see() {
        let mut soup = Vec::new();
        ball(0.5, [0.0, 0.5, 0.0], [0.2, 0.8, 0.2], 24, true, &mut soup);
        ball(0.05, [0.2, 0.7, 0.45], [0.05, 0.05, 0.1], 10, false, &mut soup); // an eye
        let l = lods(&soup, &[0.012, 0.038, 0.08]);
        let dark = |l: &Lod| l.verts.chunks(STRIDE).filter(|v| v[7] < 0.1).count();
        assert!(dark(&l[0]) >= 4 && dark(&l[1]) >= 4, "the eye is still there");
        assert_eq!(dark(&l[2]), 0, "and disappears when it is smaller than the error");
        // Facets stay flat: the normal of every corner is the one of its triangle.
        let green = |v: &[f32]| v[7] > 0.5;
        for t in l[0].index.chunks(3) {
            let v = &l[0].verts[t[0] as usize * STRIDE..][..STRIDE];
            if green(v) {
                let (n, _) = unit(cross(sub(at(&l[0], t[1]), at(&l[0], t[0])), sub(at(&l[0], t[2]), at(&l[0], t[0]))));
                assert!(dot(n, [f64::from(v[3]), f64::from(v[4]), f64::from(v[5])]) > 0.98);
            }
        }
    }

    #[test]
    fn strange_models_never_break_it() {
        assert_eq!(lods(&[], &[0.01]).len(), 1);
        assert!(lods(&[0.0; STRIDE * 2], &[0.01])[0].index.is_empty());
        assert!(lods(&[0.5; STRIDE * 9], &[0.01, 0.1])[1].index.is_empty()); // triangles without surface
        let one: Vec<f32> = [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]
            .iter()
            .flat_map(|p| [p[0], p[1], p[2], 0.0, 0.0, 1.0, 1.0, 1.0, 1.0, 0.0])
            .collect();
        let l = lods(&one, &[0.0, 0.02]);
        assert_eq!(l[1].index.len(), 3);
        assert_eq!(l[1].verts.len(), 3 * STRIDE);
    }
}
