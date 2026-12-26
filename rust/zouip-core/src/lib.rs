//! Ziggy Zouip!: the heart of the saucer game.
//!
//! - `world`: fills an island with things, small ones near the start;
//! - `sim`: saucers, beam, crowd physics, growth, wishes, the giant, the way home;
//! - `draw`: what the camera sees, as instance matrices (near and far models) and shadows;
//! - `mesh`: lighter versions of a toy, for when it looks small;
//! - `robot`: a pilot for the tests, from expert to a very small child steering at random;
//! - `wasm`: the thin interface used by the page.
//!
//! There is no way to lose in here, on purpose: no lives, no timer, no opponent.

pub mod draw;
pub mod mesh;
pub mod rng;
pub mod robot;
pub mod sim;
pub mod wasm;
pub mod world;
