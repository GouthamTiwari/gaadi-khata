# Gaadi Khata: how it is built

Everything a judge may ask about the technology, in the order a spend travels through the app. The formulas for money are in `3-numbers.md`.

---

## 1. The stack, and why each piece

| Piece | What | Why |
|---|---|---|
| **Next.js 16** (App Router) + **React 19** + **TypeScript** | One app: the screens and the API routes together | One language end to end; server routes next to the screens; strict types catch money mistakes |
| **Tailwind CSS 4** | Styling through design tokens (`--gk-*` colours) | One set of tokens re-skins every screen (that is how the two looks work) |
| **SQLite** (better-sqlite3), STRICT tables | The database, one file in a Docker volume | No paid database, nothing to set up, fast, transactions for money |
| **Browser speech** (Web Speech API) | Listening and speaking with no key | Free, works on Chrome and Android |
| **ElevenLabs** (optional) | Scribe for listening to mixed languages; natural voices in 10 languages | Better on noisy, mixed Hindi-English-Telugu speech; off when there is no key |
| **Amazon Bedrock, Nova Lite** (optional) | A second opinion on clear expense sentences | Only checks, never decides; off when there is no key |
| **Leaflet** + OpenStreetMap | The owner's map | Free tiles, no API key |
| **Vitest** | 1,299 automated tests | Fast, runs with no network and no keys |
| **Docker** (Debian slim, Node 22) | `docker compose up` starts it with no `.env` | A hackathon rule; same on any laptop |
| **Railway** | The live link, deployed from `main` | One push updates the site |

**Rule that shaped everything:** *the app must start and work with no secret keys.* So the core (listening, understanding, speaking, saving) never depends on a paid service. Paid services only make it better.

---

## 2. The journey of one spend

```
Driver holds mic
  → browser speech recognition (or ElevenLabs Scribe if a key is set) → words
  → POST /api/understand → rule parser (always) [+ Bedrock check, optional]
  → entries or a question → the dialogue state machine on the phone
  → read-back spoken (browser voice or ElevenLabs) → "haan" / ✓
  → saved first in the phone's outbox (IndexedDB) → POST /api/entries with a one-time key
  → SQLite transaction (+ voice clip and bill photo on disk)
  → owner's live feed (polls every 5 s, ETag so unchanged = 304)
```

### 2.1 Listening
- **Hold-to-talk or tap-to-start.** The same button does both: a long press is hold-to-talk, a short tap toggles. Keyboard and screen readers use a normal click.
- **Browser recogniser** gives live words. The clip is also recorded (MediaRecorder) and kept as the voice note.
- **With an ElevenLabs key:** the clip goes to Scribe, whose transcript replaces the browser's guess (better for mixed languages). On Android and iPhone only the clip is recorded, because the phone can't share the mic between recording and the recogniser.
- **End of speech** is detected from the sound level, with a check that ignores a TV or engine in the background.
- **Fallbacks:** silence → "nothing heard, say again"; noise → "not clear", and after two misses the tap screen opens; no mic permission → the typing box opens.

### 2.2 Understanding: the rule parser (`src/lib/parser/`)
It always runs, and it is the reason the app works with no keys.
1. **Script to Latin:** Devanagari and Telugu are turned into Latin letters (`script.ts`), so "डीज़ल" and "diesel" become the same word. *A Telugu quirk caught in testing:* Unicode splits the vowel sign ై into two parts, which turned యాభై (fifty) into "yabhe"; the code joins them back.
2. **Words to tokens:** each word gets a phonetic key (`tokens.ts`), so spelling variants match: "hazaar / hajar / hazar", "pachchis / pachis".
3. **Numbers** (`numbers.ts`): a small grammar that reads digits ("11,400", "11.4k", "1.5 lakh"), Hindi words 1 to 99, Telugu tens and units, English, multipliers (sau, hazaar, lakh, crore, vandalu, velu) and fractions (**dedh** 1.5, **dhai** 2.5, **saadhe** +½, **sava** +¼, **paune** −¼). "saadhe teen sau" = 350; "paune do hazaar" = 1,750.
4. **Spends:** keywords for each category (diesel, toll, food, repair, loading, police and RTO, parking, advance, freight and others), payment words (cash, UPI, PhonePe, FASTag, card), litres, places, vehicles, who was paid.
5. **Intent:** expense, yes, no, correction ("nahi, 800 tha"), cancel, a question back (amount missing, two amounts), personal spend, nothing spent, empty, or not understood.
6. **Confidence per field:** below 0.7 the field is marked *Check* and the app asks only about that field.

All 58 seed cases in `seed/parser_cases.jsonl` are tests; the important fields must match exactly.

### 2.3 Optional AI (`src/lib/ai/`)
- Bedrock (Nova Lite) is asked **only** about sentences the parser already reads as an expense.
- Its reply must pass a JSON schema (ajv) and agree with the parser. If the amounts differ, the app **asks the driver**; it never picks one.
- 5-second limit; any error → the parser's answer is used.
- `/api/understand` needs a sign-in and is rate-limited, because each call can cost money.

### 2.4 The dialogue (`src/lib/dialogue.ts`)
A **state machine**: a pure function `step(state, event) → (new state, effects)`. Phases: `idle → review → asking → checking → saving → saved`, plus `looking` (finding a saved entry to correct) and `cancelling`.
- **Effects** are instructions the screen carries out: say this, listen, check for duplicates, save, look up entries, offer typing.
- Because it's pure it's fully tested, including a stress test that **nothing is ever saved without a yes**.
- A second ✓ while saving is ignored, so a double tap can't save twice.
- **Duplicate check:** the same category and amount within 2 minutes → "same one, or a new one?"
- **Corrections after saving** (within 2 minutes by voice, later by tapping the entry) cancel the old row and save a corrected copy in one transaction, keeping the original time, voice note and photo.

### 2.5 Speaking
- Read-backs are built in native script for 10 languages (`src/lib/voice/`), with amounts in words the way people say them: "डेढ़ हज़ार", "1 लाख 31 हजार", "one lakh thirty-one thousand".
- Browser voice by default, ranked to pick the most natural one on the phone; ElevenLabs if set, with whole sentences cached on disk.
- No Telugu voice on the phone → it reads the Hindi version and says so on screen.

### 2.6 Saving: offline outbox and once-only saves
- **Outbox** (`src/lib/outbox.ts`): a confirmed save is written to IndexedDB **before** it is sent, and removed only when the server answers.
  - No network, a 20-second timeout, 401, 408, 429 or 5xx → kept: "Saved, kept on this phone", plus a "Waiting to send: N" badge.
  - Sent again when the network returns (the browser's `online` event), every 15 seconds while something waits, after any save that gets through, and on reopening (it survives a refresh).
  - A final no from the server (for example the trip was settled meanwhile) → the driver is told to say it again.
- **Once-only saves (idempotency):** every save carries a one-time key (a UUID).
  - The server keeps a `save_keys` table; the same key again returns the first save's rows and writes nothing.
  - The key is checked again inside the database transaction, so two copies arriving at the same instant still make one entry (tested: 10 at once → 1 entry).
- **Offline understanding:** with no network the phone runs the same rule parser itself, so a spend can still be read back and confirmed.
- Offline entries are dated when the driver said yes (never in the future, never before the trip began, at most 7 days back).
- **Server checks before writing:** schema, whole rupees, his own truck, open trip, file sizes and types. Then files and rows are written in one transaction; if the insert fails, the files are removed.

### 2.7 The owner's side
- **One live feed** (`/api/owner/feed`): trucks, entries, overview, map, paper alerts in one answer, polled every 5 seconds; an ETag makes an unchanged answer a tiny 304.
- **Flags** (`src/lib/flags.ts`): pure rules, no AI (see `3-numbers.md`).
- **Ask your khata** (`src/lib/ask/`): the question is read with fixed word lists in 10 languages (topic, truck or driver, category, period), answered from the ledger only, and spoken. It reads, never writes, and asks "which one?" when a name is unclear.
- **Reports, CSV export, trip sheet, WhatsApp message:** pure maths over ledger rows, shared by the screen, the export and the tests.

---

## 3. Data model (SQLite)

| Table | Holds |
|---|---|
| `fleets` | Owner's business, join code, money rules (bhatta per day, reward share, diesel check on/off, margin) |
| `users` | Owners and drivers: username, scrypt PIN hash, app language, **voice language**, status, location consent |
| `trucks` | Plate, name, mileage (km/l × 10, an integer), assigned driver, fixed monthly cost |
| `trips` | From, to, km, advance, opened/closed, freight at close, pay frozen at settlement, driver's "got it" answer |
| `entries` | Every spend: category, amount (whole ₹), litres, place, payment mode, transcript, voice clip path, photo path, position, status (confirmed / cancelled) |
| `trip_photos`, `truck_docs`, `locations` | Delivery slips; insurance, permit, PUC, fitness dates; last-seen positions (only with consent) |
| `login_guard` | Wrong-PIN counts per username and per network address |
| `save_keys` | One row per save key: which entries it made |

**Rules:** money is whole rupees (never decimals). Rows are never deleted; a cancel only marks a row. Columns added later are added by a small migration that checks what is missing, so an old database upgrades itself.

---

## 4. Security

- **Accounts:** username + 4-digit PIN, hashed with scrypt. Session = an HMAC-signed, HttpOnly, SameSite cookie; the signing secret is generated into the data volume on first start (no key needed).
- **PIN guessing:** every 5 wrong PINs lock that username for 1 minute, then 15 minutes, 1 hour, 24 hours. 20 wrong from one network address lock that address. Stored in the database, so a restart doesn't reset it. A 4-digit PIN would take years to guess.
- **Who sees what:** every API route except health, config and sign-in needs a session. A driver can write only for his own truck's open trip; an owner sees only his fleet; another fleet's data is a 404. A test finds every route by itself and checks sign-in, roles, other fleets and bad input on each.
- **Cross-site writes refused**, plus security headers: a Content Security Policy, no framing, nosniff, a referrer policy, mic, camera and location for this site only, and HSTS.
- **Rate limits per user** on paid speech, AI and questions, so a loop or a stolen login can't run up a bill. JSON bodies are capped at 64 KB.
- **SQL:** prepared statements only (a test checks the code for string-built SQL).
- **Post-quantum?** The app's own crypto is hashing and HMAC, which quantum computers don't meaningfully weaken. Post-quantum matters for the HTTPS key exchange, which the browser and host already handle. Adding a library would add risk and protect nothing.

---

## 5. Languages and voice

- **10 app languages:** Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Urdu (right to left), Kannada, Malayalam, English. Every label is in each language, and a type check fails if one is missing.
- **App language vs voice language:** Settings has both. The app language is every word on screen; the voice language is what the app listens for and speaks in. A driver can read English and speak Telugu. "Same as app language" is the default. Saved on the phone and on the account.
- **Deep understanding** (number words, every phrase type) is built for Hindi, Telugu and English; the other 7 languages understand digits, spend names, payments, yes/no and corrections.

---

## 6. Two looks (branch `ui/v3`)

- **Night Drive** (the dark original) and **Bahi Khata** (cream paper, dark ink, bahi red, marigold mic). Switched in Settings → Look, stored in the `gk_ui` cookie, read by the server so the first page already has the right look.
- Done with the same colour variables remapped under `[data-ui="bahi"]`, so every screen re-skins at once and the features are identical.
- Bahi extras: a 160 px marigold mic with a red listening ring and a seconds counter, khata-slip entry cards, 64 px yes/no buttons, a stamped "saved" with a short buzz, yellow number plates, a red ribbon for flagged trucks, and Anek Devanagari and Anek Telugu fonts.
- A test checks every text colour pair is at least 4.5:1 contrast (WCAG AA). Reduced motion turns every animation off.

---

## 7. Testing and quality

- **1,299 tests** (`npm run check` = lint + type check + tests):
  - the parser seed cases and number words;
  - the dialogue (nothing saved without a yes);
  - money: settlement, bhatta, reward, flags, bhaada;
  - every API route for sign-in, roles, other fleets and junk input;
  - thousands of random sentences through every reader;
  - offline and once-only saves;
  - the voice language;
  - colour contrast.
- **Checked in a browser:** every page at phone (360 to 375 px) and laptop width in English, Telugu and Urdu (nothing cut off, no missing labels); double taps; duplicates; corrections; offline save and recovery; a page refresh mid-save; 10 parallel saves.

---

## 8. Running it

- **Local, no keys:** `docker compose up`, then http://localhost:3000. Or `npm install` then `npm run dev`.
- **Optional keys** in `.env` (never committed): `ELEVENLABS_API_KEY`, `TTS_PROVIDER=elevenlabs`, `ELEVENLABS_VOICE_ID`, `AI_PROVIDER=bedrock` with the AWS settings.
- **Live:** Railway deploys `main`.
- **Versions** (git tags): `v1.0.0` the Nov 30 submission; `v2.0.0` to `v2.4.0` the finals work. `ui/v3` holds the two looks (local branch).
- **Every commit is authored by Goutham Tiwari** and checked by git hooks (`bash .githooks/audit-authors.sh`).

---

## 9. Concepts worth knowing (in one line each)

- **State machine:** the app is always in one named step, and only certain events move it on. That makes "never save without yes" provable.
- **Idempotency:** doing the same thing twice has the same effect as once; here, one key gives one save.
- **Outbox pattern:** write locally first, send later, delete only on success.
- **Transaction:** several database writes that all happen or none do.
- **ETag:** a fingerprint of an answer, so "nothing changed" costs almost nothing.
- **Design tokens:** named colours used everywhere, so a whole theme changes in one place.
- **Graceful degradation:** every paid or fragile part has a free, working fallback.
- **Deterministic rules for money:** the same input always gives the same number, and every number shows its parts.
