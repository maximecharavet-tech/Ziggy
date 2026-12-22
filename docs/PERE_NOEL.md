# L'appli du Père Noël (`/pere-noel`)

Seasonal product for Christmas 2026: children write their letter to Santa, get a
call from Santa, and take a photo (and a short video) with him. Paid by parents.

## Owner decisions (2026-11-07)
- **Call**: a guided call by default (scripted, Santa's cached voice, reacts to the
  child's answers detected on the device), **plus** a live AI call (Pack magique only)
  that a parent switches on explicitly after reading what it does. This is an
  owner-approved exception to the CLAUDE.md line "no free LLM chat for children", with
  these safeguards: parent consent on the device, the child's voice is transcribed **on
  the device** (only the text reaches the server), every reply passes ChildShield,
  short replies, Santa never asks for personal data, never claims to be a human, a
  minute cap per pass, nothing stored.
- **Photo**: montage **on the device** (MediaPipe selfie segmentation, Apache-2.0). The
  child's picture never leaves the device. Backdrops are code-built 3D scenes.
- **Payment**: Stripe Checkout (test mode until the owner creates the account and adds
  `STRIPE_SECRET_KEY` + `SANTA_PASS_SECRET` to Vercel). One-time payment, no subscription.

## Offer
| | Free | Pack Noël 4,99 € | Pack magique 9,99 € |
|---|---|---|---|
| Letter to Santa + printable letter | ✓ | ✓ | ✓ |
| Short voice message from Santa (with the first name) | ✓ | ✓ | ✓ |
| Photo with Santa | watermarked, medium size | unlimited, HD, video | unlimited, HD, video |
| Guided calls (3 stories) | first minute | unlimited | unlimited |
| Live AI call with Santa | | | 20 min in total |
| Children | 1 | 3 | 3 |
Valid until 31 January 2027. Bought by a parent behind the grown-up gate.

## Architecture
- Pages: `src/app/[locale]/pere-noel/` — `page.tsx` (village hub), `lettre/`, `appel/`,
  `photo/`, `parents/`, `merci/` (Stripe return).
- Shared: `src/lib/santa/` (types, device store, pass client), `src/data/santa/`
  (gift catalogue, proud moments, call scripts, voice lines).
- 3D: `src/games3d/santa/` — code-built Santa, village / call / booth scenes.
- Photo booth: `src/components/santa/booth/`.
- Server: `src/app/api/santa/` — `checkout`, `pass`, `status`, `voice` (cached Santa
  voice lines by id, and first-name clips), `chat` (live AI call, pass + consent).
- Pass: after Stripe Checkout, the server verifies the session with Stripe and sets a
  signed HttpOnly cookie (HMAC, `SANTA_PASS_SECRET`). A restore link
  (`/pere-noel/merci?session_id=…`) re-verifies it on another device. No account needed.

## Data and privacy
- On the device only: first names, ages, wish lists, proud moments, drawings, photos, videos.
- First names: never sent anywhere. Common names are recorded offline (static files under
  `public/santa/names`, fetched by slug from our own site); others get the nameless greeting.
  `/api/santa/voice` refuses `name:` keys.
- Live AI call: the transcribed text of the child's sentence, for the reply only; the first
  name (and any name the device knows, emails, phone numbers…) is replaced by a gap on the
  device and again on the server (`src/lib/privacy/personal.ts`), and the persona no longer
  contains the name. Nothing stored. Stripe: the parent's payment and email (receipt).
- AI transparency (EU AI Act art. 50, Nov 2026): the live part opens with Santa saying his live
  answers are made by an AI (`live:ai.disclose`, voiced by the same AI voice as the live answers,
  not yet recorded offline), a "Santa's answers made by AI" tag stays on screen during the live
  part, the call picker shows "Santa's voice made with the help of AI", and the parents' consent
  card states it plainly with the providers actually used (Mistral when its key is set → DeepSeek → NVIDIA, voice by
  Google Gemini).
- No tracking pixel (TikTok ads are measured with the campaign link and Stripe sales).

## Seasonal pages and proposed pricing (2026)
- `/pere-noel` is the bilingual premium landing page; it retains the existing 3D village below the landing sections.
- `/pere-noel/avent` is a local-only Advent calendar. Doors unlock by the Europe/Paris date; doors 1–3 are free and doors 4–24 require a Santa pass. November exposes a preview of door 1.
- `/pere-noel/certificat` creates a printable child certificate in the browser. The free image is medium size with a subtle Ziggy watermark; a Santa pass enables HD without the watermark.
- `SANTA_NEW_PRICING` in `src/lib/santa/offer.ts` is `false`. Proposed prices are display-planning data only. Checkout continues to use the unchanged production offers: 4.99 €, 9.99 €, and 20 live AI minutes.
- Landing artwork slots are declared in `src/data/santa/art.ts`. Each slot remains unavailable until its public asset exists, so absent files do not generate requests.

## Phase 1 upgrade (Nov 2026, branch feat/pere-noel-deep-upgrade)
- **Scheduled calls** (`src/lib/santa/schedule.ts`, parents' area card, `ScheduledCallWatcher` in the Santa layout):
  a parent picks child, call and time (default 24 Dec 18:30 Paris). The clips are stored on the device in advance
  (Cache Storage `ziggy-santa-calls-v1`, `src/lib/santa/precache.ts`) so the Christmas Eve call plays even when the
  network is busy. At the time, the call page rings full screen (`/pere-noel/appel?ring=<id>`); in the background a
  notification (if allowed) and a calendar reminder (.ics) bring the family back. Free: the voice message only.
  No server, no push keys: nothing new to configure.
- **On-device speech for Safari / iPhone / Firefox**: sherpa-onnx WebAssembly + Silero VAD + Whisper tiny in a Web
  Worker (`public/santa/asr/stt-worker.js`). The model (≈ 100 MB) is fetched once from Hugging Face after the
  parent starts a live call, then cached. The child's voice still never leaves the device.
- **Live call, streamed**: `/api/santa/chat` with `stream: true` answers in NDJSON, sentence by sentence (each
  sentence checked by ChildShield, then voiced), so Santa starts talking after the first sentence. The child can
  talk over Santa (barge-in): he stops and listens. Providers: Mistral (EU first, when its key is set) → DeepSeek → NVIDIA (keys already on the
  server; **Anthropic is no longer used**).
- **Landing** (Motion), **Advent calendar** (`/pere-noel/avent`), **"Enfant sage" certificate** (`/pere-noel/certificat`).
- **Proposed prices** (`SANTA_PROPOSED_OFFERS`) are display-only behind `SANTA_NEW_PRICING = false`; the prices sold
  stay the table above.
- Privacy note to add to the policy before release: the live call on Safari downloads the speech model from
  huggingface.co (no audio, no child data sent).

## After Christmas (22 Dec 2026)
- `src/lib/santa/moment.ts` (Paris calendar): `before` → `eve` (24 Dec, and the night until 6 a.m.) → `day` (25 Dec) →
  `after` (until 31 January). Every seasonal text goes through it. Client components read the date with
  `use-moment.ts` (`useNow`, `useSantaMoment`: null until mounted), never while rendering: the pages are built once and
  served for weeks. The Advent page used to freeze the doors of the build day.
- From Christmas morning on: one call, `merci` ("L'appel d'après Noël": Santa is back home, asks for the loveliest moment and
  who the child wants to thank), an after-Christmas voice message, the letter becomes a thank-you (`src/data/santa/thanks.ts`:
  moments, never presents to count — some children had few), a free 25th Advent door, all doors open in January. The live
  AI persona knows the date too and never asks what the child received. The Christmas Eve call is no longer offered, and the
  packs say so.
- New lines `after.*` and `advent:25` recorded with santa-v2 (same recipe, checked by loudness, pitch and transcription).
  New read-aloud sentences (titles of these screens) are not in Ziggy's baked voice bank yet: they use the server voice.
