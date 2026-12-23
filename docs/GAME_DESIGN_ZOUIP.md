# Ziggy Zouip ! (`/monde/3d/zouip`)

Ziggy flies a little saucer with a **zouip beam** that lifts everything small enough. The more it lifts, the bigger it
grows: strawberries, then frogs, cows, buses, houses, and the giant of the island. Then the sky opens: at night, among
floating islands, balloons and castles, up to the giant of the sky. At sunrise everything rains back out in a big
fountain and goes home. Original world, characters, objects and music; the genre is "lift, grow, lift bigger".

## Mechanics contract
| Tag | Rule |
|---|---|
| MUST | One finger: the saucer goes where the finger is. Mouse, arrows/ZQSD, TV remote arrows. Space / the big ⚡ button = Mega-Zouip |
| MUST | First lift within 2 seconds; no text needed to play |
| MUST | No timer, no lives, no way to lose; stopping loses nothing (the album is saved at each new object) |
| MUST | Objects too big only wobble and boing; they are never hurt; animals enjoy the ride and always go home at the end |
| MUST | Everything a child needs is spoken (Ziggy) and shown with a picture |
| MUST_NOT | A countdown, an opponent who steals, random paid or rare rewards, "one more day" streaks |
| SHOULD | Two on the same screen (two fingers, or arrows + ZQSD): they grow together, never against each other |

## Objectives
| Objective | Reachable by | Signal |
|---|---|---|
| Grow (9 times) | lifting objects of the current size or smaller | fanfare, burp, camera pulls back |
| 6 wishes of Ziggy per flight | lifting n of one object (counted aloud) | bubbles with 3 answers appear |
| Answer the wish | flying over the right bubble | star; a wrong bubble just pops, with a hint |
| 2 races through 8 rings | flying through, in any order | a rising scale, confetti; ignored, the rings just fade |
| 3 star showers | flying under the stars | the count goes up; nothing is lost |
| The two giants | level 7, level 10 | everything flies home in a fountain |
| Hidden golden friend | one per world, always there; it plays tag, then lets itself be caught | new page in the album |

## Learning (by age band, capped by the engine)
4–6: count what was lifted (2–5), compare sizes. 6–8: sums and take-aways. 8–12: tables. Reported as `counting`,
`addition`, `multiplication` through `finishExtraGame('zouip', …)`.

## Rewards
An album of every object met (5 worlds) and saucer paints that come with it: no purchase, no luck, nothing expires.
Device-only save (`SaveStore`, `ziggy:game:zouip:v1`).

## Code
- **Engine, in Rust** (`rust/zouip-core/`, `npm run zouip:wasm` → `src/games3d/zouip/wasm/`, 25 kB gzip): rules, crowd physics
  (springs, neighbours that bump, little walks), culling, three levels of detail and instance matrices. The page reads the wasm memory
  directly, so nothing is allocated at each image: about 0.20 ms per image for 745 things (Node, this sandbox).
- `engine.ts`: bridge to the engine; `catalog.ts` (things, worlds, paints), `questions.ts` (words), `models.ts`, `audio.ts`.
- **Graphics**: `look.ts` is the contract; `look-gpu.ts` = WebGPU (TSL): sparks simulated on the chip, a meadow of 46 000 blades
  (16 000 on phones) that lie down under the saucer; `look-gl.ts` + `fx.ts` = WebGL 2 for every other device, chosen by itself.
  `?gpu=1` / `?gpu=0` force one or the other. If the chip gives up, the game goes back to the worlds with WebGL.
- `ZouipGame.ts` (scene, cameras, controls), `src/components/games3d/ZouipPlayer.tsx` (interface).
- A slow device loses sharpness first, then half the sparks and grass, then the shadows.

## Pacing (robot children, `rust/zouip-core/tests/flight.rs`)
Median flights: 4.5 minutes for a skilled robot, 6 to 7 for an average one, 12 for one that steers at random (it still
finishes). Real children stop, look and listen: expect more. "Next world" chains the five worlds into one long trip.

## Light (`day.ts`)
Day on the island, golden evening (levels 5–6), starry night in the sky (from level 7), sunrise during the fountain. Windows
and lamps (`aLit`, worked out from their colour in `models.ts`) light up at night; soft shade is baked in the vertex colours.

## Not done yet
The sentences use the server voice until `scripts/voice-bake.mjs` is run for them. Never tried by real children, nor on a real
phone or graphics card (only software rendering here).
