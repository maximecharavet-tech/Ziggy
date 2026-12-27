# Ziggy — notes for Claude Code

Shared, checked-in memory for everyone (human or Claude) working on this repo.
When Claude gets something wrong here, add one line to "Lessons learned" so it
never happens twice (Boris Cherny's rule: CLAUDE.md grows from mistakes).

## What this is
Kids' learning site (4–12 y/o), ziggy-ai.fr. Next.js 15 App Router, React 19,
TypeScript strict, Tailwind v4, framer-motion, next-intl (12 locales, `fr`
default without prefix, `ar` RTL), Supabase (project `idoynasiaufymzuwnfpe`),
Vercel (deploys `main`), three.js for 3D, Vitest.

## Verify your work (most important)
Never call something done without a feedback loop:
- `npm run check` = `tsc --noEmit` + `eslint .` + `vitest run` — must be green.
- UI change → look at it: production build + Playwright screenshots at
  1280×800 and 390×844 (see `/smoke`). No page errors, no horizontal overflow,
  no hydration error (also with `reducedMotion: 'reduce'`).
- 3D change → render it (Playwright + SwiftShader, see `.claude/agents/verify-app.md`).
- Voice change → `cargo test` in `voice-engine/`, `npx vitest run src/lib/dodo`, and listen-proxy checks (loudness, pitch, spectrograms): see `voice-engine/README.md`.
- AI content (Hyper Engine) → schema + `src/lib/hyper-engine/verify.ts` + ChildShield.

## Child-safety red lines (never cross)
No ads, no tracking, no purchase by a child, no manipulative mechanics, no
guilt streaks, no failure screens, Ziggy and companions are never sad, the AI
never claims to be human, no free LLM chat for children, every AI text goes
through ChildShield, no child image/voice/data to third parties, no invented
data (reviews, user counts, partners). GDPR for minors.
Owner-approved exception (2026-11-07): the live AI call of L'appli du Père Noël
(`/pere-noel`, Pack magique) — parent switches it on, speech transcribed on the
device, ChildShield on every reply, minute cap, nothing stored (`docs/PERE_NOEL.md`).

## Code rules
- Every visible text exists in FR + EN (`tr()` / `L` from `@/lib/i18n-text`); little ones can't read: keep read-aloud (`SayButton`, `useAutoSay`).
- Reduced motion: import `useReducedMotion` from `@/lib/use-reduced-motion`, never from framer-motion (hydration mismatch).
- Big tap targets (≥ 56–64 px for game answers). Animate transform/opacity only.
- Licences: MIT / Apache-2.0 / BSD only (ISC needs the owner's OK; Unicode-3.0 accepted by the owner on 2026-11-08 for `unicode-ident`'s data tables; on 2026-11-09 the owner accepted ISC for `lucide-react`/`picocolors`, OFL-1.1 for the Fredoka font, and `sharp`'s LGPL libvips as server-only (Vercel image optimiser, never sent to browsers); on 2026-11-14 the owner accepted CC-BY-4.0 weights for Kyutai Pocket TTS (credit the authors) and Unicode-3.0 data tables in ZONOS3-Mini's text normaliser; check with `node scripts/licence-audit.mjs`). Never GPL/AGPL/LGPL/MPL/NC in the shipped code. List new ones in `THIRD_PARTY_LICENSES.md`.
- Zero new running cost: prefer code-built assets and offline pre-generation.
- The real Ziggy = the felt plush of `public/mascot/*`: 2D uses `MascotCutout`/`ZiggyAvatar`, 3D uses `<Ziggy3D>` (max one per page) or `makeZiggy()` in game scenes.

## Workflow
- Plan first for anything non-trivial; then implement; then verify.
- Commits end with the `Co-Authored-By` / `Claude-Session` trailers given by the session. No model names in commits or PRs.
- Deploy = fast-forward `main` after `/verify` + `/smoke` (see `/deploy`). Only when the owner asks.

## Lessons learned
- `next dev` rewrites `tsconfig.json` and `next-env.d.ts`: check `git diff tsconfig.json` before committing and drop only next's additions (`.next-*` includes); keep `next-env.d.ts` on `./.next/types/routes.d.ts`.
- Several dev servers at once: give each its own `NEXT_DIST_DIR=.next-<name>` and port; never `rm -rf .next` while another one runs.
- `next build` with `NEXT_DIST_DIR` also adds `.next-<name>/types` to `tsconfig.json`: never `git add -A` blind after a build; run `git status --short` first and restore it with `git checkout tsconfig.json` alone (`next-env.d.ts` is not tracked, so `git checkout tsconfig.json next-env.d.ts` fails and restores nothing).
- `src/lib/motion.ts` holds shared motion tokens (no `'use client'`): don't overwrite it, add new hooks in their own files.
- Never touch Supabase project `awvgmkoozerfggdvvubi` (another product's data).
- Projected decals on a curved mesh must be tessellated first (big flat triangles sink into the surface).
- The sandbox speed test can fail when the machine is overloaded; rerun it alone before blaming the code.
- Voice engine (`voice-engine/`, Rust): `cargo clippy --release` deletes the release binary (rebuild after); ONNX Runtime phones home unless `ORT_DISABLE_TELEMETRY=1` (the engine sets it).
- Regenerated audio under `public/dodo/**` is cached cache-first by `public/sw.js`: bump its `VERSION`, or returning visitors keep the old files.
- Native apps (`apps/ziggy-app/`, Tauri): Android resource XML comments must not contain `--` (aapt2 fails); an Apple framework used from Rust (objc2) must be listed in `tauri.conf.json` `bundle.iOS.frameworks` (Xcode does not see the staticlib's link flags); run `node apps/ziggy-app/scripts/licenses.mjs` after any crate change (no MPL in the binary).
- In the app (Android WebView = Chromium), `overscroll-behavior: none` on `body` blocks touch scrolling: only on `html`. Desktop checks miss it: test app pages with a finger swipe (see `/smoke`).
- 3D games: the bloom/post path only runs on capable devices (`prefersLowPower()` is true with ≤ 4 cores, as in this sandbox). Also test with `navigator.hardwareConcurrency` forced to 8 (init script): it hid a white veil (pizzeria, kart) and a crash at start (planets).
- A leftover agent worktree under `.claude/worktrees/` (gitignored) used to flood `eslint .` with errors; it is ignored now, but check `git worktree list` for work a cut-off subagent left there before redoing it.
- Next `route.ts` files may only export HTTP handlers and Next config fields (a helper exported from one fails `next build` with "not a valid Route export field", though tsc and vitest pass): put helpers in `src/lib/`.
- Only `FULLY_TRANSLATED_LOCALES` (`src/i18n/config.ts`) are announced to search engines (hreflang, sitemap, indexable); the other locales are `noindex` + canonical EN. Add a locale there only once its `tr()` content is really translated.
- The audience is `AGE_MIN`–`AGE_MAX` in `src/lib/ages.ts` (4–12); `ages.test.ts` fails if `messages/*.json` drift. Before writing a test file, check it does not already exist (`downloads.test.ts` did).
- Start a test server with `node node_modules/next/dist/bin/next start` and record that PID: killing the PID of `npx next start` leaves an orphaned next-server holding the port.
- A CSS mask on an `<img>` clips its drop-shadow to a box: put the shadow on a wrapper.
- Playwright's `scrollIntoViewIfNeeded` times out on the always-moving mascot: use `el.scrollIntoView()` instead.
- Read-aloud plays baked clips from `public/voice/` (hyper-engine `hv-tts`); a new or changed fixed text silently falls back to the server voice until you rerun `node scripts/voice-bake.mjs collect` then `render` (and bump `public/sw.js` `VERSION`).
- Pages are prerendered and served for weeks: never read today's date while rendering (the Advent doors froze on the build day, and a mismatched `disabled` is not repaired by hydration). Use `useNow` / `useSantaMoment` (`src/lib/santa/use-moment.ts`), and test seasonal screens at several dates with Playwright's `page.clock`.
- three.js: `renderOrder` on a `THREE.Group` sorts the whole group before every other object (it becomes `groupOrder`): set it on the meshes, or a ground decor drawn "last" ends up under the ground.
- three.js: every `THREE.Sprite` shares one global geometry: never `disposeTree()` a sprite while the game runs (with WebGPU it destroyed the buffers of every other sprite and froze the picture); dispose its material and map only.
- WebGPU in this sandbox: `chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-angle=vulkan', '--disable-vulkan-surface'] })`; the canvas is not visible in screenshots (render to a `RenderTarget` through `renderer.setOutputRenderTarget` and read it back). The default headless shell crashes as soon as a WebGPU canvas is shown. `/monde/3d/zouip?gpu=1` / `?gpu=0` force one graphics or the other.
- Rust/wasm games read typed-array views over the wasm memory: when it grows, every old view is detached (empty). Compare a version number after each call and take the new views (`src/games3d/zouip/engine.ts`), or the picture loses its data after a while.
- iPhone / iPad: Safari caps `navigator.hardwareConcurrency` (2, then 4), so "≤ 4 cores = weak" gave every iPhone the poor version. Never read it directly: use `weakChip()` (`src/lib/device-power.ts`).
- Sound on iPhone / iPad: an `AudioContext` made (or resumed) after an `await` stays silent for ever. Open it inside the tap (`SoundGate`, `src/games3d/kit/sound-gate.ts`), and never queue sounds in a context that is not `running`.
- three.js prepares only what is visible and in front of the camera: before `compileAsync`, place the camera, show everything (`showAll` in `look-gl.ts`), then draw one hidden image. On WebGPU, give `pass()` its `samples`, or every shader is prepared for the wrong picture.
- three.js WebGPU builds one shader per `InstancedMesh` (its key holds the object): for many kinds of things, read the matrices from one storage buffer (`crowd` in `look-gpu.ts`). It also skips the sky light on Lambert materials that WebGL adds.
- `renderer.setSize` / `setPixelRatio` wipe the canvas: change them before drawing, or draw again at once (a ResizeObserver runs after the frame), else the page flashes.
- wasm engines: building something big (a mesh) after a flight was created moves the memory; refresh the views before writing, and reserve room in the constructor.
- `tr()` and the French messages come out with no-break spaces before "! ? : ;" (`src/lib/typography.ts`), so that the sign never starts a line alone: write ordinary spaces, and compare or send to an AI the raw `text.fr`, not `tr(text)`.
- `public/sw.js` keeps files without a hash in their name (posters, mascot…) until `VERSION` changes: bump it when you replace one.
- three.js WebGPU, `mrt()`: every layer except `output` is written without blending. Give the glow layer `setBlendMode('emissive', new THREE.BlendMode(THREE.MaterialBlending))`, or see-through sprites glow as squares and wipe out the glow behind them.
