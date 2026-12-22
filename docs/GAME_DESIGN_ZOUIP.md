# Ziggy Zouip ! (`/monde/3d/zouip`)

Ziggy flies a little saucer with a **zouip beam** that lifts everything small enough. The more it lifts, the bigger it
grows: strawberries, then frogs, cows, buses, houses, and one giant at the end. Then everything rains back out in a big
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
| Grow (6 times) | lifting objects of the current size or smaller | fanfare, burp, camera pulls back |
| 3 wishes of Ziggy per world | lifting n of one object (counted aloud) | bubbles with 3 answers appear |
| Answer the wish | flying over the right bubble | star; a wrong bubble just pops, with a hint |
| The giant | last growth | everything flies home in a fountain |
| Hidden golden friend | one per world, always there | new page in the album |

## Learning (by age band, capped by the engine)
4–6: count what was lifted (2–5), compare sizes. 6–8: sums and take-aways. 8–12: tables. Reported as `counting`,
`addition`, `multiplication` through `finishExtraGame('zouip', …)`.

## Rewards
An album of every object met (5 worlds) and saucer paints that come with it: no purchase, no luck, nothing expires.
Device-only save (`SaveStore`, `ziggy:game:zouip:v1`).

## Code
`src/games3d/zouip/`: `catalog.ts` (objects, worlds), `logic.ts` (pure simulation, tested with a robot player),
`questions.ts`, `models.ts` (code-built, one merged mesh per type, drawn with `InstancedMesh`), `audio.ts`, `ZouipGame.ts` (scene).
`src/components/games3d/ZouipPlayer.tsx` (interface). Budget on the low-power path: ≤ 120 draw calls;
80–130 k triangles in flight, about 210 k for the last seconds (measured). Far things use `farGeometry`.

## Pacing (robot children, `logic.test.ts`)
A flight lasts 2 to 3.5 minutes; a child who steers at random still finishes, in 6 to 8 minutes: the light reaches further
when nothing was lifted for a moment, and a small saucer stays where the small things are (`ROAM`).

## Not done yet
The sentences use the server voice until `scripts/voice-bake.mjs` is run for them. Never tried by real children yet.
