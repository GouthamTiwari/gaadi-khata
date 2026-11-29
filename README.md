# Gaadi Khata / गाड़ी खाता

Truck drivers in India already report every rupee they spend as voice notes. Gaadi Khata turns those voice notes into the fleet owner's ledger, in Hindi, Telugu or Hinglish, and asks back by voice when anything is unclear.

- **Driver speaks a spend** ("120 litre diesel bhara, 11,400 diya UPI se") and sees it as entry cards: category, amount in Indian format (₹11,400), litres, place, payment mode.
- **The app reads it back by voice** in the driver's language and saves it only after he says "haan" / "avunu" or taps ✓. Nothing is saved without a yes.
- **The owner sees every truck live:** balances, a ledger with the original voice clip, and red flags for padded diesel, repeated tolls and very large spends.
- **"Aaj ka hisaab"** speaks the day's summary in Hindi or Telugu, and **Settle trip** works out who owes whom and closes the trip.

Demo video: DEMO_VIDEO_URL
Live link: LIVE_URL

## Quick start

You need Docker (with Compose). No `.env` file and no keys.

```
docker compose up --build
```

Open http://localhost:3000 and pick a role:

- Driver: http://localhost:3000/driver
- Owner: http://localhost:3000/owner

Voice input works in **Chrome** (Edge may work) on `http://localhost` or an `https://` address (browsers only give the microphone to secure pages). Firefox has no voice input, and Safari's support is partial and untested here, so in those browsers use **"Type instead / लिखकर भेजें"**: the whole flow works by typing.

Stop it with `docker compose down`. Add `-v` (`docker compose down -v`) to delete the database and audio clips and start again from the seed data.

To run without Docker (Node 22.12 or newer):

```
npm ci
npm run dev
```

## How to use

### Driver (phone or laptop)

1. Choose the truck at the top ("Choose truck / ट्रक चुनें"). The header shows truck, driver and current balance (advance minus confirmed spends).
2. **Hold the big mic button and speak**, then let go. Or tap once to start and tap again to stop. The language chip picks the recogniser: "हिंदी / Hinglish" or "తెలుగు". It follows the driver's own language until you tap it.
3. Say a spend, for example: *"Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se"*.
4. The app shows one card (Diesel, ₹11,400, 120 litre, Nagpur, UPI) and reads it back: *"Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur. Theek hai?"*
5. Say **"haan"** (or "ok", "avunu", "sari") or tap **✓**. You hear a short chime, "Saved / सेव हो गया" appears and the balance drops. Say **"nahi"** / **"kaadu"** or tap **✗** to discard it.

More things you can say:

| Language | Say | Becomes |
|---|---|---|
| Hinglish | toll 850 fastag se kata, Hyderabad Outer Ring Road | Toll ₹850, FASTag |
| Hinglish | Loading charge 1500 aur unloading 1200, dono cash | Two loading-unloading cards: ₹1,500 and ₹1,200, cash |
| Hindi | saadhe gyarah hazaar ka diesel bhara | Diesel ₹11,500 |
| Hindi | hamali 800 nakad | Loading-unloading ₹800, cash |
| Telugu + English | diesel 80 litres kottinchanu, 7,600 cash | Diesel ₹7,600, 80 litre, cash |
| Telugu | bhojanam ki veyyi rupayalu | Food ₹1,000 |

### Owner (laptop or phone)

- **Truck cards:** today's spend, trip balance, diesel used against the limit for the trip, and a red badge with the number of flagged entries. "Show only this truck" filters the ledger.
- **Ledger:** time, truck, driver, category, amount, payment mode, **▶** to play the driver's original voice clip, and status (confirmed, cancelled, flagged). Cancelled rows stay visible and are never deleted.
- **Flags with reasons**, in English and Hindi:
  - diesel litres above trip distance ÷ the truck's mileage (for example 142 L allowed for 500 km at 3.5 km/l)
  - the same toll amount twice within 10 minutes on the same truck
  - any single spend above ₹20,000
- **🔊 Aaj ka hisaab:** a short spoken summary of today in Hindi or Telugu, also shown as text.
- **Settle trip:** advance, confirmed spends, cash with the driver, freight received and the amount due either way. Type the freight, tap "Settle trip / हिसाब बंद करें", confirm. A closed trip is read-only.

The screen refreshes every 5 seconds, so a spend confirmed on the driver screen shows up on the owner screen within 5 seconds.

Seed data: owner "Ramesh Transport"; truck **TS08 UA 4521** (driver Raju, Telugu, Hyderabad → Nagpur, 500 km, 3.5 km/l) and truck **AP39 TB 7788** (driver Suresh, Hindi, Nizamabad → Vijayawada, 420 km, 3.0 km/l), each with a ₹10,000 advance. All of it is fictional.

## Demo mode

A **"Play demo"** button on both screens runs five scripted sentences through the same pipeline a spoken sentence uses, so it works with no microphone:

1. Hinglish diesel spend → cards → read-back → confirmed.
2. Telugu toll → confirmed.
3. Unclear amount → the app asks "12,000 ya 12,500?" → a choice chip is tapped.
4. Padded diesel on truck 4521 → saved → flagged on the owner screen.
5. Owner presses "Aaj ka hisaab" → spoken summary.

**"Reset demo data"** puts the seed data back.

## No-key mode and optional AI mode

The app is complete without any key. A built-in rule parser (TypeScript, fully tested) understands Hindi, Telugu, Hinglish and English expense talk: Indian number formats (1,50,000, 11.4k, lakh, hazaar, sau), Hindi number words, fractions (saadhe, sava, paune, dedh, dhai), basic Telugu numbers, categories, payment modes, litres, places and vehicle numbers. The driver screen shows **"AI key not set, using built-in parser"**.

AI mode is optional. To turn it on, copy `.env.example` to `.env`, fill it in and restart (`docker compose up --build`).

| Variable | What it does | When empty |
|---|---|---|
| `AI_PROVIDER` | `bedrock` turns AI mode on | Built-in parser only |
| `AWS_REGION` | AWS region for Amazon Bedrock | `ap-south-1` (Mumbai) |
| `AWS_BEARER_TOKEN_BEDROCK` | Your Bedrock API key. Never commit it. | AI mode stays off |
| `AI_MODEL_ID` | Bedrock model or inference profile | `apac.amazon.nova-lite-v1:0` (Amazon Nova Lite, APAC cross-region) |
| `OLLAMA_URL`, `OLLAMA_MODEL` | Reserved for a future local model; not used in this version | Nothing changes |
| `DATA_DIR` | Folder for the database and audio clips when running without Docker | `./data` (Docker always uses its volume, `/app/data`) |

AI mode is on only when `AI_PROVIDER=bedrock` **and** the token is not blank.

How the AI is used, and what happens when it is slow, down or too costly:

- **The parser always runs first.** The AI is asked only about sentences the parser already reads as a clear expense. Silence, noise, yes/no, corrections, cancels and the parser's own questions never go to the AI.
- **Every AI answer is checked.** It must match the JSON schema in `seed/schema.json`, and each amount is cross-checked against the parser. If the amounts differ, the app does not guess: it asks the driver which one is right.
- **Slow or down:** the AI call has a 5-second limit. A timeout, an error or a bad reply means the parser's result is used, with a short note on screen. The driver is never stuck.
- **Too costly or switched off:** empty the variables and restart. Everything keeps working on the built-in parser.

## Architecture

```mermaid
graph TD
  subgraph DRIVER["Driver screen in the browser"]
    MIC["Mic button: hold or tap"]
    STT["Web Speech API: speech to text"]
    REC["MediaRecorder: keeps the audio clip"]
    TYPE["Type instead box"]
    CARDS["Entry cards"]
    TTS["Read-back by speechSynthesis"]
    YES["Driver says haan or taps tick"]
  end

  subgraph SERVER["Next.js server in Docker"]
    UND["POST /api/understand"]
    PARSER["Built-in rule parser, always runs"]
    AI["Amazon Bedrock Nova Lite, optional"]
    ENT["POST /api/entries"]
    DB[("SQLite database in Docker volume")]
    AUD[("Audio clips in Docker volume")]
    TRUCKS["GET /api/trucks"]
    LIST["GET /api/entries/list"]
    SUM["GET /api/summary"]
    SETTLE["POST /api/settle"]
    AUDIO["GET /api/audio/id"]
  end

  subgraph OWNER["Owner screen in the browser"]
    OWN["Truck cards, ledger, flags, Aaj ka hisaab, Settle trip"]
  end

  MIC --> STT
  MIC --> REC
  STT -->|"transcript"| UND
  TYPE -->|"transcript"| UND
  UND --> PARSER
  PARSER -.->|"clear expense only, if key set"| AI
  AI -.->|"checked against parser"| UND
  UND -->|"entries or a question"| CARDS
  CARDS --> TTS
  TTS --> YES
  YES -->|"entries"| ENT
  REC -->|"clip"| ENT
  ENT --> DB
  ENT --> AUD
  DB --> TRUCKS
  DB --> LIST
  DB --> SUM
  AUD --> AUDIO
  TRUCKS --> OWN
  LIST --> OWN
  SUM --> OWN
  AUDIO --> OWN
  OWN -->|"close trip"| SETTLE
  SETTLE --> DB
```

Other routes: `GET /api/driver/` + truck id (driver header and balance), `GET /api/config` (is AI mode on), `GET /api/health` (used by the Docker healthcheck).

Money is stored as whole rupees (integers), never decimals. Ledger rows are never deleted; a cancel only marks a row as cancelled.

### Project layout

- `src/app/` pages (`/`, `/driver`, `/owner`) and API routes (`src/app/api/`)
- `src/components/driver/` mic button, language chip, typing box, entry cards, confirm bar
- `src/components/owner/` truck cards, ledger table, summary button, settle panel
- `src/lib/parser/` the built-in rule parser (numbers, keywords, intents, spoken questions)
- `src/lib/speech/` browser speech: recognition, audio recorder, read-back voice
- `src/lib/ai/` optional Bedrock adapter and schema check
- `src/lib/` database, queries, money, flags, read-back, summary and settlement logic
- `tests/` Vitest tests
- `seed/` parser test cases (`parser_cases.jsonl`) and the entry schema (`schema.json`)
- `docs/` task plan, technical notes, demo script, pitch deck text

## When things go wrong

| Situation | What the app does |
|---|---|
| Silence, nothing recognised | Says "Kuch sunai nahi diya, phir se boliye"; the mic stays ready |
| Noise, low confidence or gibberish | Says "Awaaz saaf nahi aayi, phir se boliye", shows a "Noisy / शोर" hint and opens "Type instead" |
| Amount missing ("diesel bhara") | Saves nothing; asks "Kitne paise diye?"; the next sentence fills only the amount |
| Two possible amounts ("12000 ya 12500 yaad nahi") | Never guesses; asks "Baarah hazaar ya saadhe baarah hazaar?" with two tappable chips |
| One uncertain field | That field turns amber with "⚠ Check / जाँचें"; the app asks only about that field |
| Several spends in one sentence | Separate cards, one read-back listing all, one confirm |
| Correction ("nahi, 11,000 tha") | Edits the entry still waiting for a yes and reads it back again |
| Cancel ("kal wala advance cancel karo") | Asks to confirm, then marks the entry cancelled; it is never deleted |
| Possible duplicate (same category and amount within 2 minutes) | Asks "Ye pehle wala hi hai?" |
| Personal spend ("ghar pe 3000 bheje") | Asks "Ye trip ka kharcha hai ya personal?" |
| No spend at all ("aaj kuch kharcha nahi hua") | Says "Theek hai, koi entry nahi"; saves nothing |
| Hindi, Telugu and English mixed in one sentence | Understood as is; the language chip only picks the speech recogniser |
| No microphone permission or no voice support | Clear message in English and Hindi, and the typing box opens; the whole flow works by typing |
| AI slow, down or switched off | Uses the built-in parser (see above) |
| Trip already closed | Refuses to save and says the trip is closed |

## Tests

```
npm ci
npm test
npm run check
```

`npm test` runs 506 tests (Vitest). They cover:

- all **58 seed cases** in `seed/parser_cases.jsonl`, one test each: intent, number of entries, category, amount, quantity, unit and payment mode must match exactly
- the **soft-field rate** (place, vehicle, counterparty: who was paid or who paid) across all cases, which must stay at 80% or more (currently 100%)
- number words and formats, the optional AI path with a mocked service (timeouts, bad replies, amount mismatch), read-back text, the confirm step, speech helpers, flags, the database and money rules, the API routes, the evening summary and trip settlement

`npm run check` runs ESLint, the TypeScript check and the tests together. Tests make no network calls and need no keys.

## Privacy and data

- **Audio clips stay on your own server**, in the Docker volume next to the SQLite database. The app never sends them anywhere.
- **Speech recognition is done by the browser.** In Chrome the audio goes to Google's speech service; in Edge, to Microsoft's. Typing avoids this.
- **AI mode (off by default)** sends only the transcript text, never audio, to Amazon Bedrock. The default model is called from Mumbai (`ap-south-1`) through an APAC cross-region profile, so a request can be served from another AWS region in Asia Pacific.
- **All seed data is fictional:** owner, drivers, trucks, places and amounts.

## Limits and non-goals

- **No WhatsApp yet.** Drivers already send voice notes on WhatsApp; that is the launch path, not part of this build.
- No user accounts or login, no payments, no GPS, no multiple owners, no native mobile app.
- **No offline queue:** a note recorded while the network is down is not kept for later. The driver has to say it again.
- **Telugu read-back voice:** Chrome on Windows has no Telugu voice, so the read-back is spoken in Hindi with a note. Edge and Android have Telugu voices.
- **Android Chrome keeps no audio clip.** The microphone cannot feed speech recognition and recording at the same time there, so the entry is saved without a clip.
- **Firefox has no voice input.** Safari's support is partial and untested here, so use typing.
- Voice input needs `localhost` or HTTPS; a phone on a plain `http://192.168...` address gets no microphone.

## Built with

- Next.js 16.4.6 and React 19.3.0 (TypeScript 5.9)
- Tailwind CSS 4.3.5
- better-sqlite3 13.2.0 (SQLite)
- Ajv 8.20.0 (JSON schema check)
- Vitest 5.1.2 and ESLint 9.39.5
- Browser Web Speech API (speech to text), speechSynthesis (read-back) and MediaRecorder (audio clips)
- Optional: Amazon Bedrock (Amazon Nova Lite), called with plain `fetch`

Licence: MIT (see `LICENSE`).

---

Built by Goutham Tiwari for Build for Bharat (Scaler × Wispr Flow), November 2026.
