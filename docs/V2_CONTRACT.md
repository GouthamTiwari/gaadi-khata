# Gaadi Khata v2: shared contract (29 Nov 2026)

Goutham asked for four upgrades on Sun 29 Nov: an Apple-style redesign in a fixed colour palette, one chosen language instead of English + Hindi everywhere, owner/driver accounts with a fleet join code, and natural voices in the top 9 Indian languages. This file is the single source of truth that Tasks 16–20 build against, so parallel builders do not collide. Where it conflicts with older text in PROJECT_CONTEXT.md or TASKS.md, this file wins.

Hard rules that still apply: the app starts with `docker compose up` and **no `.env` and no keys**; nothing is saved without the driver's confirmation; ledger rows are never deleted; money is integer rupees; Rule 0 authorship.

## 1. Languages

Ten UI languages: the top 9 Indian languages by speakers plus English. The user picks one at the welcome screen; every screen then shows **only that language** (English is the fallback for any missing string). Stored per user (`users.lang`) and in `localStorage` before sign-in.

| code | Name shown | BCP-47 (speech in and out) | Script | Parser depth |
|---|---|---|---|---|
| `hi` | हिन्दी | hi-IN | Devanagari | full (as today) |
| `bn` | বাংলা | bn-IN | Bengali | digits + keywords + yes/no |
| `mr` | मराठी | mr-IN | Devanagari | digits + keywords + yes/no |
| `te` | తెలుగు | te-IN | Telugu | full (as today) |
| `ta` | தமிழ் | ta-IN | Tamil | digits + keywords + yes/no |
| `gu` | ગુજરાતી | gu-IN | Gujarati | digits + keywords + yes/no |
| `ur` | اردو | ur-IN | Arabic (Nastaliq), right-to-left | digits + keywords + yes/no |
| `kn` | ಕನ್ನಡ | kn-IN | Kannada | digits + keywords + yes/no |
| `ml` | മലയാളം | ml-IN | Malayalam | digits + keywords + yes/no |
| `en` | English | en-IN | Latin | full (as today) |

- The constant lives in `src/lib/langs.ts` (`APP_LANGS`, type `AppLang`). The older `Lang = "hi" | "te" | "en"` in `types.ts` stays for the parser's three deep languages; new code uses `AppLang`.
- Hinglish stays supported: the Hindi chip still accepts romanised Hindi.
- Urdu screens use `dir="rtl"`.

## 2. Spoken output (voice)

- **Read-back, questions and the summary are written in the language's own script** (e.g. Devanagari for Hindi, Telugu script for Telugu), never romanised, because text-to-speech voices pronounce native script correctly and romanised text badly.
- **Amounts:** written as Indian-grouped digits followed by the language's word for rupees (e.g. `11,400 रुपये`, `11,400 రూపాయలు`); the voice reads the number in that language. Hindi and Telugu may keep amounts in words where already built.
- **Vehicle numbers and other codes are read digit by digit** with short pauses: `TS08 UA 4521` → letters spelled, digits one by one in that language (e.g. Hindi `टी एस, शून्य आठ, यू ए, चार पाँच दो एक`). Never "four thousand five hundred…".
- **Voice providers:**
  - Default (no key): browser `speechSynthesis`, picking the best installed voice for the BCP-47 code (prefer names containing "Natural", "Online", "Neural", "Google"), with a short note when no voice exists for the language.
  - Optional: **ElevenLabs** when `TTS_PROVIDER=elevenlabs` and a non-empty `ELEVENLABS_API_KEY` are set. Server route `POST /api/tts { text, lang }` → `audio/mpeg`; results cached on disk under `${DATA_DIR}/tts-cache/<sha256>.mp3` to save characters; any error or timeout → the client falls back to the browser voice. The key never reaches the browser. `GET /api/config` adds `ttsProvider: "browser" | "elevenlabs"`.

## 3. Accounts and fleet (no Google sign-in, no email)

- **Owner sign-up:** name, fleet name, username, 4-digit PIN, language → creates the fleet with a 6-character **join code** (letters and digits, no look-alike characters).
- **Driver sign-up:** join code, name, username, 4-digit PIN, language → becomes an active driver of that fleet.
- **Sign in:** username + PIN. PINs are hashed with `crypto.scrypt` and a per-user salt. Five wrong PINs → that username is locked for 60 s.
- **Session:** an httpOnly, SameSite=Lax cookie `gk_session` holding a signed token (HMAC-SHA256). The signing secret is generated on first start and stored at `${DATA_DIR}/session.secret`, so **no key is needed**. Sessions last 30 days.
- **Owner can:** see the join code; list drivers; **remove a driver in one tap** (status `removed`, truck unassigned; the user row and all ledger rows stay); add trucks (plate, mileage km/l); assign any truck to any active driver (one driver per truck at a time); start a trip for a truck (from, to, distance km, advance ₹); settle a trip (existing).
- **Driver can:** see their assigned truck and its open trip; record spends only for that truck's open trip. No truck or no open trip → a clear empty state ("Ask your owner to assign a truck / start a trip").
- **Demo accounts (seeded):** owner `ramesh` / PIN `1234` (Ramesh Transport, join code `DEMO42`); drivers `raju` / `1111` (Telugu, TS08 UA 4521) and `suresh` / `2222` (Hindi, AP39 TB 7788), with today's seed trips. The sign-in screen shows **"Try the demo"** buttons (Owner / Driver Raju / Driver Suresh) so judges get in with one tap.

### API (all JSON, `runtime = "nodejs"`; errors `{ error: code, message }`)
| Method + path | Who | Body → result |
|---|---|---|
| POST `/api/auth/owner-signup` | anyone | `{ name, fleetName, username, pin, lang }` → `{ user, fleet }` + cookie |
| POST `/api/auth/driver-join` | anyone | `{ joinCode, name, username, pin, lang }` → `{ user, fleet }` + cookie |
| POST `/api/auth/login` | anyone | `{ username, pin }` → `{ user }` + cookie; 401 wrong; 429 locked |
| POST `/api/auth/demo` | anyone | `{ as: "owner" \| "raju" \| "suresh" }` → same as login |
| POST `/api/auth/logout` | signed in | clears cookie |
| GET `/api/me` | signed in | `{ user: { id, name, username, role, lang }, fleet: { id, name, joinCode? }, truck: {...} \| null, trip: {...} \| null }`; 401 if not signed in |
| PATCH `/api/me` | signed in | `{ lang }` |
| GET `/api/fleet` | owner | `{ fleet, drivers: [{ id, name, username, lang, status, truckId }], trucks: [{ id, plate, mileageKmpl, driverId, openTrip }] }` |
| POST `/api/fleet/trucks` | owner | `{ plate, mileageKmpl }` → truck |
| PATCH `/api/fleet/trucks/:id` | owner | `{ driverId: number \| null }` |
| POST `/api/fleet/drivers/:id/remove` | owner | → driver (status removed) |
| POST `/api/fleet/trips` | owner | `{ truckId, fromCity, toCity, distanceKm, advanceInr }` → trip (409 if one is open) |

Existing routes become session-scoped: driver routes act only on the signed-in driver's assigned truck; owner routes (`/api/trucks`, `/api/entries/list`, `/api/summary`, `/api/settle`, `/api/audio/:id`, cancel) only see the owner's own fleet; a driver may play only their own clips. `/api/health` and `/api/config` stay public. Usernames: 3–20 lowercase letters, digits or underscore. PIN: exactly 4 digits.

## 4. Design language (Apple-style, Goutham's palette)

Dark, calm, spacious; one primary action per screen; very little text.

| Token | Hex | Use |
|---|---|---|
| `--gk-ink` | `#06141B` | page background |
| `--gk-surface` | `#11212D` | cards, sheets, tab bar |
| `--gk-raised` | `#253745` | raised controls, selected chips, inputs |
| `--gk-muted` | `#4A5C6A` | separators, disabled, placeholder |
| `--gk-subtle` | `#9BA8AB` | secondary text, icons |
| `--gk-text` | `#CCD0CE` | primary text; primary button fill (with `--gk-ink` text) |
| status only | `#30D158` / `#FFD60A` / `#FF453A` | saved / check this / flag (Apple dark-mode system colours) |

- Type: `-apple-system, "SF Pro Display", "SF Pro Text", "Inter", system-ui` plus Noto Sans / Nirmala UI fallbacks per script. Large titles 34 px semibold, body 17 px, captions 13 px. No web-font download required.
- Shape and depth: 8-pt grid, corner radius 16–28 px, continuous-looking rounded cards, frosted sheets (`backdrop-filter: blur(20px)` over `--gk-surface` at ~80% opacity), soft shadows.
- Motion: short spring-like transitions (150–300 ms), mic pulse while listening; all motion off under `prefers-reduced-motion`.
- Icons: simple inline SVG line icons (SF Symbols style), not emoji, in shared components.
- Layout: mobile-first at 360 px; bottom tab bar on phones for the owner (Today, Ledger, Fleet, Settings); the driver screen is one big mic with the balance above and a bottom sheet for cards and confirmation.
- Accessibility (replaces the old "English + Hindi on every label" rule): text only in the chosen language, every control has an accessible name in that language, tap targets ≥ 48 px, contrast ≥ 4.5:1 for text (the palette's `--gk-text` on `--gk-ink` passes), status never shown by colour alone.

## 5. Who owns which files (v2 tasks)

| Task | Owns | Must not touch |
|---|---|---|
| 16 Accounts + fleet (backend) | `src/lib/db.ts` (schema migration), `src/lib/repo.ts`, new `src/lib/auth/*`, `src/lib/seed-data.ts`, all `src/app/api/**` route files (auth guards), new `src/app/api/auth/**`, `src/app/api/me/**`, `src/app/api/fleet/**`, tests | `src/components/**`, `src/app/**/page.tsx`, `src/lib/parser/**`, `src/lib/speech/**`, `src/lib/readback.ts` |
| 17 Design system + i18n + welcome/sign-in UI | `src/app/globals.css`, `src/app/layout.tsx`, `src/app/page.tsx`, new `src/app/(auth)/**` or `src/app/welcome`, `src/app/login`, `src/app/join`, `src/app/signup` pages, new `src/components/ui/**`, new `src/lib/i18n/**` (dictionaries for 10 languages), `src/lib/langs.ts` (may extend) | API routes, `src/lib/repo.ts`, driver/owner screens |
| 19 Voice (native-script speech + ElevenLabs) | `src/lib/readback.ts`, `src/lib/speech/**`, `src/lib/summary.ts` (speech text only), new `src/lib/voice/**`, new `src/app/api/tts/route.ts`, `src/app/api/config/route.ts` (add `ttsProvider`), `.env.example` (TTS vars) | components, parser, repo |
| 20 Parser: six more languages | `src/lib/parser/**`, parser tests | everything else |
| 18 Driver + owner redesign + fleet UI (after 16, 17, 19) | `src/components/**`, `src/app/driver/**`, `src/app/owner/**`, new `src/app/owner/fleet/**`, `src/app/settings/**` | API routes, lib (except calling them) |
| 11 Demo mode (last) | as in TASKS.md, plus the demo sign-in | — |

All 58 seed parser cases and every existing test must stay green; tests that assumed no sign-in are updated by the task that adds the guard (16).
