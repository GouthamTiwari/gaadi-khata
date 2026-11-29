# Tasks (final, 27 Nov 2026)

Deadline: **Mon 30 Nov 2026, 11:59 pm IST**. Target submit: **Mon 6 pm**. Each task = one builder session in its own worktree on branch `task/<NN>-<slug>`. Versions, browser facts and gotchas: `docs/TECH_NOTES.md` (read it before building).

**∥ = can run in parallel** with the tasks named, because they touch different files. Tasks that share a file run one after another.

## Rules for every task
- **Only Task 01 edits `package.json` / `package-lock.json`.** If a later task truly needs a new package, stop and tell the orchestrator; it is added in a tiny follow-up on `main` before the builder continues.
- Only touch the files listed for the task (plus its own `docs/changelogs/<NN>-<slug>.md`). Anything else goes in "Out of scope / follow-ups".
- `npm run lint`, `npm run typecheck` and `npm test` all pass before the commit; paste the test summary line (`Tests N passed`) into the changelog.
- No keys, no network calls in tests. Amounts are integer rupees.
- Every visible label is English + Hindi (e.g. `Balance / बाकी`). Tap targets >= 48 px.

## Shared layout (created by Task 01, used by all)
```
src/app/            pages and API route handlers (App Router)
src/components/     React components (driver/, owner/, shared/)
src/lib/            pure logic + server code (types, db, parser, dialogue, speech, ai, flags, summary)
tests/              Vitest tests (*.test.ts), node environment
seed/               test cases + schema (read-only)
data/               local SQLite + audio (git-ignored; /app/data volume in Docker)
```
Import alias: `@/` → `src/`.

---

## Day 1: Fri 27 Nov (afternoon; foundation + core pieces)
Order: **01 → 02**; **03 ∥ 04 ∥ 05** once 01 is merged (02 may still be running).

### 01 Repo setup (blocks everything)
- **Files:** `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/app/api/health/route.ts`, `src/lib/types.ts`, `tests/smoke.test.ts`, `LICENSE`, `README.md` (skeleton), `.gitignore` (only if needed), empty `public/.gitkeep`.
- **Do:**
  - Next 16.4.x + React (versions create-next-app 16.4.6 pins) + TypeScript + Tailwind 4 (per TECH_NOTES §4). `create-next-app` into a temp folder and copy in is fine.
  - `package.json`: `"name": "gaadi-khata"`, `"author": "Goutham Tiwari <tiwgoutham@gmail.com>"`, `"license": "MIT"`, `"private": true`, `"engines": { "node": ">=22.12" }`.
  - Scripts exactly: `dev` = `next dev`, `build` = `next build`, `start` = `next start`, `lint` = `eslint .`, `typecheck` = `tsc --noEmit`, `test` = `vitest run`, `check` = `npm run lint && npm run typecheck && npm test`.
  - **Pre-install every dependency later tasks need.** dependencies: `next`, `react`, `react-dom`, `better-sqlite3@^13.2.0`, `ajv@^8`. devDependencies: `typescript`, `@types/node`, `@types/react`, `@types/react-dom`, `@types/better-sqlite3`, `tailwindcss@^4.3.5`, `@tailwindcss/postcss`, `postcss`, `vitest@^5.1.2`, `eslint@^9`, `eslint-config-next@^16.4`. Nothing else (no AWS SDK: Bedrock is called with `fetch`).
  - `next.config.ts`: `output: 'standalone'`, `serverExternalPackages: ['better-sqlite3']`. No `webpack` key.
  - `vitest.config.ts`: `environment: 'node'`, `include: ['tests/**/*.test.ts']`, alias `@` → `src`.
  - `src/lib/types.ts` (the shared contract, read-only for later tasks except by agreement): `Category` and `PaymentMode` unions copied from `seed/schema.json`; `ParsedEntry` (the schema entry fields, `amount_inr: number`); `FieldConfidence = Partial<Record<keyof ParsedEntry, number>>`; `Intent = 'expense'|'clarify'|'correction'|'cancel'|'confirm_yes'|'confirm_no'|'no_expense'|'empty'|'unrecognised'`; `QuestionType = 'missing_amount'|'two_amounts'|'personal_or_trip'|'missing_category'`; `ParseResult = { intent; entries: ParsedEntry[]; confidence: FieldConfidence[]; needs_clarification: boolean; clarification_reason: string|null; question_type?: QuestionType; options?: number[]; correction?: { field: keyof ParsedEntry; value: string|number }; target?: { category?: Category; amount_inr?: number; when?: string }; question?: string }`; `EntryStatus = 'confirmed'|'cancelled'`; `Lang = 'hi'|'te'|'en'`.
  - `GET /api/health` (`runtime = 'nodejs'`): opens `new Database(':memory:')`, runs `select sqlite_version() as v`, returns `{ ok: true, sqlite: v }`. This proves the native module works (used by Docker healthcheck).
  - Home `/`: title "Gaadi Khata / गाड़ी खाता", two big links "Driver / ड्राइवर" → `/driver`, "Owner / मालिक" → `/owner`.
  - `LICENSE` MIT, "Copyright (c) 2026 Goutham Tiwari". README skeleton: title, one-line pitch, "Start: `docker compose up`" placeholder, footer "Built by Goutham Tiwari".
- **Acceptance (reviewer checks):**
  - `npm ci` then `npm run check` passes; `tests/smoke.test.ts` imports `@/lib/types` and asserts the `Category` list equals the enum in `seed/schema.json` (10 values).
  - `npm run dev` → `http://localhost:3000` shows the two links; `http://localhost:3000/api/health` returns `{"ok":true,...}`.
  - `npm run build` succeeds and `.next/standalone/server.js` exists.
  - Diff: `package.json` author and LICENSE name only Goutham Tiwari; scripts exactly as above; no `next lint`; no AI attribution anywhere.
- **Depends on:** nothing.

### 02 Docker (after 01)
- **Files:** `Dockerfile`, `.dockerignore`, `docker-compose.yml`.
- **Do:** multi-stage on `node:22-bookworm-slim`. Builder: `npm ci` (with `.npmrc` `ignore-scripts=true`, so no build toolchain is needed; see Task 01/02 changelogs), a load check of better-sqlite3, `npm run build`. Runner: copy `.next/standalone`, `.next/static` → `.next/static`, `public`; `ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 DATA_DIR=/app/data`; `mkdir -p /app/data && chown node:node /app/data`; `USER node`; `CMD ["node","server.js"]`. `.dockerignore`: `node_modules .next .env .env.* !.env.example data .git`. Compose: one service `app`, `build: .`, `ports: ["3000:3000"]`, named volume `gaadi-data:/app/data`, `env_file: [{ path: .env, required: false }]`, healthcheck with Node `fetch` on `/api/health` (TECH_NOTES §3), `restart: unless-stopped`.
- **Acceptance:** with **no `.env`**: `docker compose up --build` → `docker compose ps` shows `healthy` within 60 s; `http://localhost:3000` shows the home page; `/api/health` OK. Changelog pastes `docker compose ps` output. Image does not contain `.env` (`docker compose exec app ls -a /app` shows none).
- **Depends on:** 01. ∥ 03, 04, 05.

### 03 Domain + DB ∥ (after 01)
- **Files:** `src/lib/db.ts`, `src/lib/repo.ts`, `src/lib/seed-data.ts`, `src/lib/money.ts`, `tests/money.test.ts`, `tests/repo.test.ts`.
- **Do:**
  - `db.ts`: singleton connection at `${DATA_DIR||'./data'}/gaadi-khata.sqlite` (create folder), WAL, `CREATE TABLE IF NOT EXISTS` for `owners, trucks (id, plate, mileage_kmpl_x10 INTEGER), drivers (id, name, lang, truck_id), trips (id, truck_id, from_city, to_city, distance_km, advance_inr, freight_inr, status 'open'|'closed', closed_at), entries (id, trip_id, truck_id, driver_id, category, amount_inr INTEGER, quantity, unit, place, vehicle, payment_mode, counterparty, transcript, status 'confirmed'|'cancelled', audio_path, created_at)`. Seeds on first start when `owners` is empty. `openDb(path)` exported for tests.
  - `seed-data.ts`: PROJECT_CONTEXT §3 seed (Ramesh Transport; TS08 UA 4521, 3.5 km/l, Hyderabad→Nagpur 500 km, Raju/te; AP39 TB 7788, 3.0 km/l, Nizamabad→Vijayawada 420 km, Suresh/hi; ₹10,000 advance each).
  - `repo.ts` (**all DB queries live here, so later tasks only add routes**): `listTrucks()`, `getDriverView(truckId)` (truck, driver, open trip, balance), `listEntries({ truckId?, since? })`, `insertConfirmedEntries(tripId, entries, transcript, audioPath|null)`, `cancelEntry(id)` (sets status, never deletes), `findRecentDuplicate(truckId, category, amount, withinMs)`, `getTripTotals(tripId)`, `closeTrip(tripId, freightInr)` (rejects if already closed; closed trips reject inserts), `resetDemoData()`.
  - `money.ts`: `formatInr(n)` → `₹1,50,000` (Intl `en-IN`), `assertRupees(n)` (integer > 0), `balance(advance, spends)`.
- **Acceptance:** tests (in-memory DB) prove: seed loads 2 trucks, 2 drivers, 2 open trips with advance 10000; `formatInr(150000) === '₹1,50,000'`, `formatInr(11400) === '₹11,400'`; balance after inserting 11400 against 10000 advance = −1400; `cancelEntry` keeps the row with status `cancelled` and it no longer counts in balance; insert into a closed trip throws; no `REAL` column for money in the schema SQL.
- **Depends on:** 01. ∥ 02, 04, 05.

### 04 Rule parser ∥ (after 01)
- **Files:** `src/lib/parser/index.ts` (`parse(transcript: string, lang?: Lang): ParseResult`), `src/lib/parser/numbers.ts`, `src/lib/parser/keywords.ts`, `src/lib/parser/intents.ts`, `src/lib/parser/questions.ts` (spoken Hindi/Telugu question text), `tests/parser.test.ts`, `tests/numbers.test.ts`.
- **Do:** everything in PROJECT_CONTEXT §5 "rule parser" list. Pure TypeScript, no I/O, no imports from `db`/`repo`.
- **Acceptance:** `tests/parser.test.ts` reads all 58 lines of `seed/parser_cases.jsonl` and creates one `it()` per case for the blocking fields (`intent`, entry count, `category`, `amount_inr`, `quantity`, `unit`, `payment_mode`, and `question_type`/`options`/`correction` when present) per `seed/README.md`; a separate test computes the soft-field match rate (`place`, `vehicle`, `counterparty`, case-insensitive) and asserts >= 0.80, printing the rate. All blocking cases pass (no `.skip`, no editing seed files). `numbers.test.ts` covers at least: `1,50,000`, `11.4k`, `gyarah hazaar chaar sau`, `saadhe baarah hazaar`, `dedh lakh`, `paune do sau`, `veyyi`, all Hindi 1–99 table spot checks (e.g. 37, 68, 99). Every returned clarify result has a non-empty `question`.
- **Depends on:** 01 (types). ∥ 02, 03, 05.

### 05 Driver screen + voice capture ∥ (after 01)
- **Files:** `src/app/driver/page.tsx`, `src/components/driver/DriverScreen.tsx`, `src/components/driver/MicButton.tsx`, `src/components/driver/LangChip.tsx`, `src/components/driver/TypeInstead.tsx`, `src/lib/speech/stt.ts`, `src/lib/speech/recorder.ts`, `tests/stt.test.ts`.
- **Do:** client screen (`'use client'`), mobile first. Header with placeholder truck/driver/balance (real data wired in 07). Big mic: tap-to-start/tap-to-stop **and** hold-to-talk. `stt.ts`: feature detect `SpeechRecognition || webkitSpeechRecognition`, `lang` from chip (`hi-IN` default, `te-IN`; `en-IN` supported in code but no chip needed), interim + final transcript, events for `no-speech`, `not-allowed`, `network`, `aborted`; pure helper `classifyResult({ transcript, confidence })` → `'empty' | 'noisy' | 'ok'` (empty string → empty; confidence < 0.5 or < 2 letters → noisy). `recorder.ts`: MediaRecorder started before recognition; returns `Blob|null`; any failure or blob < 1 KB → `null` (TECH_NOTES §7). Messages: silence → "Kuch sunai nahi diya, phir se boliye"; noisy → "Awaaz saaf nahi aayi, phir se boliye" + noisy hint + Type instead; unsupported/no permission → clear bilingual message + typing box. The final transcript (spoken or typed) is passed to an `onTranscript(text, audio|null)` callback that, for now, just displays it.
- **Acceptance:** `tests/stt.test.ts` covers `classifyResult` and the language-code mapping. Manual (changelog lists results): Chrome desktop on localhost: speak Hindi and Telugu, transcript appears live; deny mic → message + typing works; Firefox: "not supported" message + typing works; 360 px wide layout has no horizontal scroll; mic button >= 48 px (it should be ~96 px).
- **Depends on:** 01. ∥ 02, 03, 04.

---

## Day 2: Sat 28 Nov (understanding, confirmation, owner)
Order: **06 → 07 → 08** (all edit `DriverScreen.tsx`), and **09 → 10** in parallel with them (owner files only).

### 06 Understand API + entry cards (after 03, 04, 05)
- **Files:** `src/app/api/understand/route.ts`, `src/lib/ai/bedrock.ts`, `src/lib/ai/index.ts` (`understand(text, lang)`: parser always; AI only if configured; validate + cross-check), `src/lib/ai/validate.ts` (Ajv against `seed/schema.json`, imported as JSON), `src/app/api/config/route.ts` (`{ aiEnabled: boolean }`), `src/components/driver/EntryCard.tsx`, `src/components/driver/DriverScreen.tsx` (wire cards), `tests/understand.test.ts`.
- **Do:** AI on only if `AI_PROVIDER==='bedrock'` and `AWS_BEARER_TOKEN_BEDROCK` is a non-empty string (TECH_NOTES §8); 5 s timeout; on any AI error → parser result. If AI amount differs from parser amount → `needs_clarification` with `two_amounts` options. Cards: category icon, `formatInr`, litres, place, mode; fields with confidence < 0.7 amber. Banner when `aiEnabled` is false: "AI key not set, using built-in parser / AI key nahi hai, built-in parser chal raha hai".
- **Acceptance:** `tests/understand.test.ts` (no network; `fetch` mocked): with env empty → parser path used, no fetch call; with env set and mocked valid reply → validated result; mocked invalid JSON → falls back to parser; mocked amount mismatch → clarify `two_amounts`. Empty-string token counts as unset. Manual: type pc001 transcript → one diesel card ₹11,400, 120 litre, Nagpur, UPI; banner visible with no `.env`.
- **Depends on:** 03, 04, 05.

### 07 Read-back + confirm loop (after 06)
- **Files:** `src/lib/speech/tts.ts`, `src/lib/readback.ts` (pure: entries → Hindi/Telugu read-back text, amounts in words), `src/app/api/entries/route.ts` (`POST` multipart: `entries` JSON + optional `audio`; `GET` not here), `src/app/api/driver/[truckId]/route.ts` (`GET` driver view + balance), `src/app/api/audio/[id]/route.ts` (`GET` streams the clip), `src/components/driver/ConfirmBar.tsx`, `src/components/driver/DriverScreen.tsx`, `public/chime.mp3` (or a WebAudio beep in code), `tests/readback.test.ts`, `tests/entries-api.test.ts`.
- **Do:** after cards, speak read-back ("Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur. Theek hai?"); listen for yes/no via the parser intents (`confirm_yes`/`confirm_no`) or ✓/✗ buttons. Only on yes: POST, save audio to `${DATA_DIR}/audio/<id>.webm`, chime, refresh balance. TTS voice by `lang` prefix; Telugu fallback note (TECH_NOTES §6). Server validates every entry (`assertRupees`, schema) and rejects closed trips.
- **Acceptance:** `readback.test.ts`: 11400 → "gyarah hazaar chaar sau"; two entries → one read-back listing both. `entries-api.test.ts` (temp DATA_DIR): POST with no audio saves `audio_path = null`; POST with a non-integer amount → 400; nothing is written for a request without entries. Manual: say pc001 → read-back → say "haan" → balance drops by 11,400; say "nahi" → nothing saved (`/api/driver/...` balance unchanged); clip plays from `/api/audio/<id>` on desktop Chrome.
- **Depends on:** 06.

### 08 Clarify + error paths (after 07)
- **Files:** `src/lib/dialogue.ts` (pure state machine: `idle → listening → review → asking(field|choice|personal|dup|cancel) → saved`), `src/app/api/entries/[id]/route.ts` (`PATCH` `{ status: 'cancelled' }` only), `src/components/driver/ChoiceChips.tsx`, `src/components/driver/DriverScreen.tsx`, `tests/dialogue.test.ts`.
- **Do:** each row of PROJECT_CONTEXT §4 except "Network drop" (Task 12): missing amount (next utterance fills only amount), two amounts (chips), single uncertain field, multi-entry, correction (edits the last unconfirmed entry, re-reads), cancel (confirm first, then PATCH), duplicate within 2 min (`findRecentDuplicate`), personal-or-trip, no-expense, silence, noise, no mic.
- **Acceptance:** `dialogue.test.ts` has one named test per §4 row handled here (names match the row text), driving the machine with parser outputs from real seed transcripts (e.g. pc009 then "11400"; pc021 then choosing 12500; pc052 after pc001; pc020 → confirm → cancel). PATCH test: cancelled row still exists with status `cancelled`. Changelog has a table: §4 row → test name or manual step.
- **Depends on:** 07.

### 09 Owner screen ∥ (after 03; parallel with 06–08)
- **Files:** `src/app/owner/page.tsx`, `src/components/owner/OwnerScreen.tsx`, `src/components/owner/TruckCard.tsx`, `src/components/owner/LedgerTable.tsx`, `src/lib/flags.ts`, `src/app/api/trucks/route.ts`, `src/app/api/entries/list/route.ts` (`GET ?truckId=&since=`), `tests/flags.test.ts`.
- **Do:** truck cards (today's spend, trip balance, red badge with flag count); ledger (time, truck, driver, category, amount, mode, ▶ audio if `audio_path`, status); flags with reasons: diesel litres > distance ÷ mileage, same toll amount twice within 10 min same truck, single spend > ₹20,000. Poll every 5 s. Table scrolls horizontally inside its box at 360 px (page itself does not).
- **Acceptance:** `flags.test.ts`: truck 4521 (500 km, 3.5 km/l → 142 l allowed) with 200 l diesel → flagged with reason text naming both numbers; 140 l → not flagged; two ₹850 tolls 5 min apart → flagged, 15 min apart → not; ₹20,000 → not flagged, ₹20,001 → flagged. Manual: entry confirmed on `/driver` appears on `/owner` within 5 s.
- **Depends on:** 03 (and 07 for real entries in the manual check; tests do not need it).

### 10 Evening summary + settle trip (after 09)
- **Files:** `src/lib/summary.ts`, `src/lib/settle.ts`, `src/app/api/summary/route.ts`, `src/app/api/settle/route.ts`, `src/components/owner/SummaryButton.tsx`, `src/components/owner/SettlePanel.tsx`, `src/components/owner/OwnerScreen.tsx`, `tests/summary.test.ts`, `tests/settle.test.ts`.
- **Do:** "Aaj ka hisaab" text in Hindi and Telugu, 20–30 s when spoken (<= ~60 words), spoken with `tts.ts` (from 07; if 07 is not merged yet, import path is fixed so merge order 07 before 10). Settle: advance, confirmed spends, freight received, due either way; close trip (read-only after).
- **Acceptance:** `summary.test.ts`: seed + 2 entries → Hindi text contains truck number, total in Indian format and flag count; Telugu variant non-empty and different. `settle.test.ts`: advance 10000, spends 11400, freight 45000 → numbers match the formula written in the changelog; second close → error; insert after close → error.
- **Depends on:** 09, and 07 merged first (uses `tts.ts`).

---

## Day 3: Sun 29 Nov (demo, polish, deploy)
Order: **11 → 12**; **13 ∥ 12**; **14 ∥ 13** after 11.

### 11 Demo mode (after 08, 10)
- **Files:** `src/lib/demo-script.ts`, `src/components/shared/DemoButton.tsx`, `src/app/api/demo/reset/route.ts`, small hook-in edits to `DriverScreen.tsx` and `OwnerScreen.tsx`, `tests/demo-script.test.ts`.
- **Do:** "Play demo" runs the 5 steps of PROJECT_CONTEXT §6 by injecting transcripts into the same `onTranscript` path; "Reset demo data" calls `resetDemoData()`.
- **Acceptance:** `demo-script.test.ts` runs every scripted transcript through `parse()` + `dialogue` and asserts the expected outcome per step (step 4 produces a diesel flag). Manual: in Firefox with no mic and no `.env`, both screens' demo runs end to end.
- **Depends on:** 08, 10.

### 12 Offline queue + polish (after 11)
- **Files:** `src/lib/queue.ts` (localStorage queue), `tests/queue.test.ts`, and style/label edits in `src/components/**` and `src/app/**/page.tsx`.
- **Do:** queued notes with "waiting for network / network ka intezaar" badge, processed in order, each still needs confirmation; 360 px layout; >= 48 px targets; English + Hindi labels everywhere; loading and empty states.
- **Acceptance:** `queue.test.ts` (order kept, nothing auto-confirmed). Lighthouse accessibility >= 90 on `/driver` and `/owner` (scores pasted in changelog).
- **Depends on:** 11. **Cut first if late** (see proposed cuts).

### 13 README + architecture ∥ 12
- **Files:** `README.md` only.
- **Do:** pitch, 1-command start, usage, no-key vs AI mode (env vars from `.env.example`), Mermaid diagram, test command, limits, **privacy line from TECH_NOTES §5** (Chrome sends audio to Google; Bedrock is cross-region APAC when enabled), non-goals, library credits, "Built by Goutham Tiwari".
- **Acceptance:** every command in the README was run by the builder and the output noted in the changelog; Mermaid block renders on GitHub preview; no placeholder brackets left.
- **Depends on:** 11.

### 14 Deploy live link ∥ 13 (optional bonus)
- **Files:** `docs/DEPLOY.md` only (no app code changes; any needed app change → follow-up task).
- **Do:** Goutham's EC2 (Docker + Caddy for automatic HTTPS) or Render/Fly; HTTPS is required for the mic.
- **Acceptance:** public HTTPS URL loads `/driver` in Chrome on a phone and the mic prompt appears; `/api/health` OK.
- **Depends on:** 11. **Needs Goutham** (account, domain or provider choice).

### 15 Optional: LoRA local model — **proposed cut** (only if 01–14 are merged by Sun 8 pm)
- **Files:** `src/lib/ai/ollama.ts`, `src/lib/ai/index.ts`.

## Day 4: Mon 30 Nov (ship)
- Fresh-clone test: `git clone` → `docker compose up` on another machine/folder, no `.env`.
- `bash .githooks/audit-authors.sh` prints OK; repo set to **public**.
- Record the demo video (`docs/DEMO_SCRIPT.md`) in Chrome desktop on localhost (Telugu read-back step in Edge if wanted); upload to YouTube (unlisted).
- Export the pitch deck PDF from `docs/PITCH_DECK.md`.
- Submit by 6 pm IST.

## Proposed cuts (need Goutham's OK; PROJECT_CONTEXT.md not changed)
1. **Task 15 LoRA/Ollama:** cut now; mention as future work in the deck.
2. **Network-drop queue (§4 last row, Task 12):** first thing to drop if Sunday slips; README lists it under limits.
3. **Telugu spoken read-back on Windows Chrome:** not possible (no Telugu voice there). Keep the Hindi fallback + note; show Telugu voice only in Edge/Android.
4. **Audio clip on Android Chrome:** best effort only (mic conflict); entries save without audio there.
5. **Live link (Task 14):** optional; skip if not done by Sun 9 pm.
6. **Edge/Safari voice input:** not promised; Chrome is the supported voice browser, every other browser uses typing.

---

## v2 (Sun 29 Nov, Goutham's request): see `docs/V2_CONTRACT.md` for the full contract and file ownership
Order: **16 ∥ 17 ∥ 19 ∥ 20** now; **18** after 16, 17 and 19; then **11** demo mode; README refresh; deck; deploy. Task 12's offline queue is cut (listed under limits); its polish is absorbed by 17 and 18.

| # | Task | Acceptance (summary) |
|---|---|---|
| 16 | Accounts + fleet backend | owner sign-up with join code, driver join, username + PIN login (scrypt, lockout), signed cookie with a secret generated into the data volume (no key needed), remove driver (soft), add/assign trucks, start trip, every existing route scoped to the session; demo accounts + `/api/auth/demo`; all tests green incl. new auth/fleet/authorisation tests |
| 17 | Design system + i18n + welcome/sign-in UI | palette tokens, Apple-style components, 10-language dictionaries, welcome → language → sign in / sign up / join with code, "Try the demo" buttons, RTL for Urdu, 360 px, ≥ 48 px |
| 19 | Voice | native-script read-back/questions/summary speech for 10 languages, vehicle numbers digit by digit, best browser voice, optional ElevenLabs `/api/tts` with disk cache and fallback, "key not set" when off |
| 20 | Parser: six more languages | bn, mr, ta, gu, ur, kn, ml: digits (incl. native digits), category/payment/unit keywords, yes/no/cancel words; all 58 seed cases still green; new tests per language |
| 18 | Driver + owner redesign + fleet UI | driver: balance + one big mic + bottom sheet; owner: tabs Today / Ledger / Fleet / Settings, fleet management (join code, drivers with one-tap remove, trucks add/assign, start trip); only the chosen language shown |
