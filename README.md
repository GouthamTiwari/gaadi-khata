# Gaadi Khata / गाड़ी खाता

Truck drivers in India already report every rupee they spend as voice notes. Gaadi Khata turns those voice notes into the fleet owner's ledger. The driver speaks the way he talks, in Hindi, Telugu, English or a mix of them in one sentence, and the app writes the entry, reads it back by voice and saves it only when he says "haan".

- **Driver speaks a spend** ("bara hazar, 80 liters petrol, PhonePe se") and sees it as an entry card: category, amount in Indian format (₹12,000), litres, place, payment mode.
- **The app reads it back by voice** in the driver's own language and script, and saves only after "haan" / "avunu" / "ok" or a tap on ✓. Nothing is saved without a yes. When something is unclear it asks back ("12,000 or 12,500?").
- **The owner sees every truck live:** spend today and this week, trip balances, a ledger with the driver's original voice clip, and flags for padded diesel, repeated tolls and very large spends.
- **The owner asks out loud** ("Lakshmi mein is mahine kitna diesel laga?") and hears the answer, with a card that shows the number and what it is made of. Every answer is a sum over the ledger by fixed rules, so the app can fail to understand a question but cannot invent a number.
- **Proof with the entry:** the driver can add a photo of the bill before saying yes, and a photo of the signed delivery slip at the end. The owner sees them next to the voice note. One tap writes the trip's account as a WhatsApp message in the driver's language.
- **Reports that answer "did this truck earn?":** freight, spends and earning over 7, 30 or 90 days, cost per km and real km per litre per truck, every closed trip with a printable trip sheet, and Excel downloads.
- **Trucks on a map**, only when the driver turns on location himself, and **reminders** before insurance, fitness, permit or PUC runs out.
- **Fleets with a join code:** the owner creates a fleet and gets a code, drivers join with it, the owner adds trucks, assigns them, starts and settles trips, and removes a driver in one tap.
- **Ten languages:** हिन्दी, বাংলা, मराठी, తెలుగు, தமிழ், ગુજરાતી, اردو, ಕನ್ನಡ, മലയാളം and English. The whole screen and the voice use the language the user picks, and **Settings → Voice language** can set the voice apart: read the screen in English, speak and hear Telugu.

Demo video (2:54): https://github.com/GouthamTiwari/gaadi-khata/blob/main/docs/demo/GaadiKhata_Demo.mp4
Live link: https://gaadi-khata-production.up.railway.app (pick a language, then tap **Owner Ramesh** under "Look around a sample fleet")

## Quick start

You need Docker (with Compose). No `.env` file and no keys.

```
docker compose up --build
```

Open http://localhost:3000, pick a language, and choose one under **Look around a sample fleet**:

- **Owner Ramesh**: the fleet owner (Ramesh Transport, join code `DEMO42`)
- **Driver Raju** (Telugu) or **Driver Suresh** (Hindi): a driver with a truck and an open trip

Sample sign-ins without the buttons: `ramesh` / PIN `1234`, `raju` / `1111`, `suresh` / `2222`.

Voice input works in **Chrome** (Edge may work) on `http://localhost` or an `https://` address (browsers only give the microphone to secure pages). Firefox has no voice input and Safari's support is partial, so there use **Tap instead** (big buttons and a number pad) or **Type instead**: the whole flow works without voice.

Stop it with `docker compose down`. Add `-v` (`docker compose down -v`) to delete the database and audio clips and start again from the seed data.

To run without Docker (Node 22.12 or newer): `npm ci`, then `npm run dev`.

## How to use

### Driver (phone first)

1. Sign in (or open the sample fleet as a driver). The screen shows the truck, the trip, the cash in hand and today's spends.
2. **Hold the big mic button and speak**, then let go. Or tap once to start and once to stop.
3. Say a spend, for example *"Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se"*.
4. A card appears (Diesel, ₹11,400, 120 litre, Nagpur, UPI) and the app reads it back: *"डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर। ठीक है?"*
5. Say **"haan"** (or "ok", "avunu", "sari") or tap **✓**: a chime, "Saved", and the balance drops. Say **"nahi"** / **"kaadu"** or tap **✗** to discard.
6. Optional: **Add bill photo** on the card before saying yes. At the end of the trip, **Delivery slip → Take photo**.

**Said it wrong?** Within two minutes of saving, tap the mic and say *"nahi nahi, diesel 800 nahi 100 tha"* or *"it was not 500, it was 200"*. The app shows the old and the new entry and changes it only after a yes. Later, **tap the entry** in the list to change or cancel it while the trip is running. The old entry stays in the owner's ledger as cancelled; the corrected one keeps its date, voice note and bill.

**My pay** (when the owner has set a daily bhatta or the diesel reward): bhatta so far (days × rate), what every litre of diesel saved earns the driver, and what settling now would mean. **🔊** reads it out. After the trip is settled the card shows what he gets, his diesel reward (*"Well done! 28 L saved: ₹1,300 reward"*) and asks **"Did you get this money?"**; the owner sees the answer.

If voice fails twice in a row, the app opens **Tap instead** by itself: pick what it was, type the amount on big keys, and it is read back like a spoken spend.

More things you can say (mixing languages is fine):

| Say | Becomes |
|---|---|
| bara hazar, 80 liters petrol, PhonePe se | Diesel ₹12,000, 80 litre, UPI |
| toll 850 fastag se kata, Hyderabad Outer Ring Road | Toll ₹850, FASTag |
| Loading charge 1500 aur unloading 1200, dono cash | Two loading-unloading entries, ₹1,500 and ₹1,200, cash |
| saadhe gyarah hazaar ka diesel bhara | Diesel ₹11,500 |
| diesel 80 litres kottinchanu, 7,600 cash | Diesel ₹7,600, 80 litre, cash |
| bhojanam ki veyyi rupayalu | Food ₹1,000 |

### Owner (laptop or phone)

Five sections (a sidebar on a laptop, tabs on a phone): **Today**, **Map**, **Ledger**, **Reports**, **Fleet**.

- **Today:** spend today and in the last 7 days, cash with drivers, what needs attention (flagged entries, papers about to expire), a 7-day chart, one card per truck and the latest entries. **Today's account** speaks a short summary of the day.
- **Ask your khata** (on Today): tap the mic and ask, or tap a ready question, or type. See [What you can ask](#what-you-can-ask).
- **Bhaada check** (in Ask your khata, by voice or the **Bhaada check** form): *"Lakshmi Pune se Indore 700 km, 32,000 bhaada, return khaali, faayda hoga?"* → good load, only just pays, or loses money, the lowest price without a loss, the price for a 10% margin, and every part of the cost. *"Nagpur 500 km, kitna bhaada lu?"* gives the price to ask for. See [How the bhaada check counts](#how-the-bhaada-check-counts).
- **Map:** where each truck on a trip is, the route so far, the nearest town and how much of the way is done. A truck appears only after its driver turns on **Share my location**.
- **Reports:** see [How reports count](#how-reports-count).
- **Ledger:** the newest 300 entries by day with time, truck, driver, category, amount, payment mode, **▶** to play the driver's original voice note, the bill photo, and its status. Choose a truck to open its trip sheet or **Send on WhatsApp**: WhatsApp opens with the account written, and you pick the chat. The message has the driver's side only (advance, spends, who owes whom), never the freight or the earning. The Excel file in Reports has every entry of the period. Cancelled entries stay visible; nothing is ever deleted.
- **Flags with reasons:** a trip's diesel above its distance ÷ the truck's mileage plus the owner's margin (142 L for 500 km at 3.5 km/l; +10% by default), worded as *"check the tyres, air filter and load first"*; the same toll twice within 10 minutes on one truck; and any single spend above ₹20,000. Drivers never see flags.
- **Fleet → Trip money rules:** daily bhatta, the diesel savings reward (off, 25% or 50% of the value of saved diesel goes to the driver) and the diesel check (on or off; exact, +10% or +20%). All off or 0 for a new fleet except the diesel check. Why it works this way: [docs/WHY.md](docs/WHY.md).
- **Fleet:** the join code to share with drivers, drivers (remove one in one tap; their past entries stay), a new PIN for a driver who forgot his, trucks (add, name, assign to any driver, paper expiry dates), start a trip (from, to, distance, advance) and **Settle trip** (advance, spends, bhatta, diesel reward, freight, who owes whom; a settled trip is read-only, and its pay stays as settled even if the rules change). Each truck can have its EMI, insurance and permit per month for the bhaada check.

The owner screens refresh every 5 seconds with one small request; when nothing changed the server answers with an empty "304".

#### What you can ask

| About | For example |
|---|---|
| Spends by truck, driver, category, way of paying and time | "How much diesel did Lakshmi use this month?", "aaj ka kharcha", "How much by UPI yesterday?" |
| Cash with a driver, or what you owe him | "Raju ke paas kitna cash hai?" |
| Earning or loss, and freight | "Last month profit", "kitna bhada mila?" |
| Mileage against what the truck should give | "Bahubali ka mileage" |
| Entries to check | "kuch gadbad hai kya?" |
| Where a truck is, if its driver shares it | "Toofan kahan hai?" |
| Papers about to expire | "Lakshmi ka insurance kab khatam hoga?" |

Times: today, yesterday, the last 7 days, this month (when none is said) and last month. **It never leaves out a part it did not understand:** for a name it does not have, two names, a time it cannot answer ("this year") or two kinds of spend it asks back with buttons, and for anything else it says what it can answer. Each answer also says what it covers ("All trucks · Today"). It understands the main words in all ten languages; Hindi, Telugu and English are the most complete.

#### How the bhaada check counts

Fixed sums over the owner's own numbers, no AI: diesel = km (× 2 if the truck comes back empty) ÷ the truck's mileage × the fleet's diesel price from its own recent fills; tolls, repairs and other road costs = km × this fleet's own ₹ per km on trips settled in the last 120 days; bhatta = days × the daily bhatta; EMI and insurance = the truck's monthly cost × days ÷ 30; broker commission is a share of the bhaada, so the lowest price is solved for, not added. Days, if not said, are guessed at 350 km a day. Under the answer it says where each number came from and what was assumed.

#### How the driver's pay counts

Bhatta = days on the trip (the first and last day count) × the daily bhatta. Diesel reward = litres saved below what the trip should need, at most 20% of it, × the trip's own price per litre × the owner's share, in tens of rupees. A fill said without litres (or with an impossible price, outside ₹60–130 a litre) is counted at the trip's own price, so leaving litres out never looks like saving. At settlement: due = cash with the driver − bhatta − reward.

#### How reports count

- **Freight, spends, earning, the chart and categories go by date:** what was recorded in the period. Freight typed in when a trip is settled counts on the day it was closed. Earning = freight − spends − bhatta and rewards of trips settled in the period.
- **Trips, cost per km and km per litre go by trip:** only trips closed in the period, each with all its entries, so a half-finished trip never looks cheap. Km per litre uses only trips where the litres of every diesel fill were said.
- **What stands out** lists plain facts by fixed rules: trips that lost money, a truck more than 10 % under its own mileage, a truck at least 15 % above the fleet's cost per km, spends 10 % up or down on the period before, and the biggest category. No AI is involved.

Seed data: owner Ramesh Transport; truck TS08 UA 4521 (driver Raju, Hyderabad → Nagpur, 500 km, 3.5 km/l) and truck AP39 TB 7788 (driver Suresh, Nizamabad → Vijayawada, 420 km, 3.0 km/l), each with a ₹10,000 advance. When the server starts it also gives this sample fleet two more trucks and about 13 weeks of past trips, so reports and the map have something to show. All fictional, including the two trucks' positions. The sample owner can put it back to fresh data in Settings → **Reset sample data**; other fleets are never touched.

## No-key mode and optional keys

**The app is complete without any key.** Listening uses the browser's speech recognition, understanding uses a built-in rule parser (fully tested), and the voice uses the browser's text-to-speech. Optional features show "key not set" and fall back.

Optional keys go in a `.env` file (copy `.env.example`), then `docker compose up -d`:

| Variable | Turns on | When empty |
|---|---|---|
| `ELEVENLABS_API_KEY` | **ElevenLabs Scribe** for listening: it understands mixed-language sentences in 90+ languages; the recorded clip is sent to ElevenLabs and its transcript replaces the browser's guess. On Android it also makes it possible to keep the voice note | Browser speech recognition |
| `TTS_PROVIDER=elevenlabs` (+ the key) | **ElevenLabs voices** for read-back, questions and the summary, in all ten languages, cached on disk | Browser voice |
| `ELEVENLABS_VOICE_ID` | Which ElevenLabs voice speaks | A default voice |
| `STT_PROVIDER=browser` | Keeps the browser recogniser even when a key is set | ElevenLabs listening is on whenever the key is set |
| `AI_PROVIDER=bedrock`, `AWS_BEARER_TOKEN_BEDROCK`, `AWS_REGION`, `AI_MODEL_ID` | Amazon Bedrock (Nova Lite) as a second opinion on clear expense sentences | Built-in parser only |

What happens if a paid service is slow, down or too costly:

- **The parser always runs.** The AI is asked only about sentences the parser already reads as an expense, every AI answer is checked against a JSON schema and against the parser, and if the amounts differ the app asks the driver instead of guessing. A 5-second limit, an error or a bad reply means the parser's result is used.
- **ElevenLabs listening** has a 20-second limit; on any failure the browser's transcript is used. On Android and iPhone only the clip is recorded (spends and yes/no answers alike), so there the driver is asked to say it again and the browser's recogniser listens for the next two minutes. **ElevenLabs speaking** falls back to the browser voice.
- **Too costly:** empty the variable and restart. Everything keeps working without it.

## Architecture

```mermaid
graph TD
  subgraph DRIVER["Driver screen in the browser"]
    MIC["Mic button: hold or tap"]
    STT["Browser speech recognition"]
    REC["MediaRecorder keeps the clip"]
    TYPE["Tap or type instead"]
    CAM["Camera: bill, delivery slip"]
    SHEET["Entry cards, read-back, yes or no"]
  end

  subgraph SERVER["Next.js server in Docker"]
    AUTH["Sign-in: username + PIN, signed cookie"]
    SCRIBE["POST /api/stt: ElevenLabs Scribe, optional"]
    UND["POST /api/understand"]
    PARSER["Built-in rule parser, always runs"]
    AI["Amazon Bedrock, optional"]
    VOICE["POST /api/tts: ElevenLabs voice, optional"]
    ENT["POST /api/entries, PATCH cancel"]
    DB[("SQLite in a Docker volume")]
    AUD[("Audio clips and photos in the volume")]
    ASK["POST /api/owner/ask: fixed rules, reads only"]
    LOC["POST /api/driver/location, only if he shares it"]
    OWNAPI["One live feed, reports, trip sheets, fleet, settle, audio"]
  end

  subgraph OWNER["Owner screen in the browser"]
    OWN["Today, Map, Ledger, Reports, Fleet"]
    ASKMIC["Ask your khata: mic, tap or type"]
  end

  MIC --> STT
  MIC --> REC
  REC -.->|"clip, if key set"| SCRIBE
  STT -->|"transcript"| UND
  SCRIBE -.->|"better transcript"| UND
  TYPE -->|"text"| UND
  UND --> PARSER
  PARSER -.->|"clear expense, if key set"| AI
  UND -->|"entries or a question"| SHEET
  SHEET -.->|"text to speak, if key set"| VOICE
  SHEET -->|"after yes"| ENT
  REC -->|"clip"| ENT
  CAM -->|"photo, made smaller"| ENT
  ENT --> DB
  ENT --> AUD
  SHEET -.->|"position, if shared"| LOC
  LOC --> DB
  DB --> OWNAPI
  AUD --> OWNAPI
  OWNAPI --> OWN
  ASKMIC --> ASK
  DB --> ASK
  ASK -->|"answer, card and voice"| ASKMIC
  AUTH --> DB
```

Every API route except `/api/health`, `/api/config` and sign-in needs a session: a driver can record only for his own assigned truck and open trip; an owner sees only his own fleet. PINs are hashed with scrypt; every 5 wrong PINs lock that username for longer (1 minute, 15 minutes, 1 hour, then 24 hours) and 20 from one network address lock that address, kept in the database so a restart does not reset it; the session signing secret is generated into the data volume on first start, so no key is needed. Money is stored as whole rupees, never decimals. The driver's cash goes down only for what he paid himself (cash, UPI, or no mode said); FASTag, card and bank transfer are paid by the owner, and credit is still to pay. Every spend still counts in the trip's totals. If the driver has spent more than his advance, the app says "Owner owes you ₹X", never a negative amount. Ledger rows are never deleted; a cancel only marks a row as cancelled.

### Project layout

- `src/app/` pages (welcome and sign-in `/`, `/driver`, `/owner`, `/owner/map`, `/owner/ledger`, `/owner/reports`, `/owner/fleet`, `/settings`) and API routes (`src/app/api/`)
- `src/components/ui/` the design system (buttons, sheets, PIN field, charts, icons)
- `src/components/driver/`, `src/components/owner/` the two apps
- `src/lib/parser/` the built-in rule parser; `src/lib/dialogue.ts` the confirm-and-clarify state machine
- `src/lib/voice/`, `src/lib/speech/` native-script speech text for ten languages, browser speech, ElevenLabs
- `src/lib/i18n/` the ten-language dictionaries; `src/lib/auth/` PINs and sessions
- `src/lib/ask/` the owner's questions: words in ten languages, the reader and the answers
- `src/lib/reports.ts` report maths, `src/lib/geo.ts` towns and distances, `src/lib/sample-fleet.ts` the sample history
- `src/lib/` database, queries, money, flags, summary and settlement
- `tests/` Vitest tests; `seed/` the 58 parser test cases and the entry schema

## When things go wrong

| Situation | What the app does |
|---|---|
| Silence, nothing recognised | Says so in the user's language; the mic stays ready |
| Noise or gibberish | Says the voice was not clear; after two misses in a row it opens big buttons and a number pad |
| A question it does not understand | Says what it can answer; never guesses a number |
| Amount missing ("diesel bhara") | Saves nothing; asks "डीज़ल के कितने पैसे दिए?"; the next answer fills only the amount |
| Two possible amounts ("12000 ya 12500 yaad nahi") | Never guesses; asks with two tappable choices |
| One uncertain field | Marks it "Check" and asks only about that field |
| Several spends in one sentence | Separate cards, one read-back, one confirm |
| Correction ("nahi, 11,000 tha") before the yes | Fixes the entry waiting for a yes and reads it back again |
| Correction after saving | Within two minutes by voice, later from the list; always asks for a yes first |
| How it was paid not said ("mechanic ko 2000 diye") | Asks once "cash or UPI?"; "don't know" moves on to the read-back |
| A detail after saving ("that 1800 mechanic was UPI", "woh mechanic ka 1800 PhonePe se kiya") | Within two minutes, asks for a yes, then cancels the old row and saves the corrected copy; a no makes it a new spend |
| A one-word answer on a phone ("haan", "ok", "అవును") | With an ElevenLabs key it is recorded and read by ElevenLabs, because Chrome on Android often hears nothing in one word |
| Cancel ("kal wala advance cancel karo") | Asks to confirm, then marks the entry cancelled |
| Possible duplicate (same category and amount within 2 minutes) | Asks if it is the same one |
| Personal spend ("ghar pe 3000 bheje") | Asks "trip or personal?"; personal is not saved |
| No spend ("aaj kuch kharcha nahi hua") | Says no entry; saves nothing |
| Several languages in one sentence | Understood; with an ElevenLabs key, listening also hears the mix |
| No microphone or no voice support | Clear message and the tap screen; the whole flow works by tapping or typing |
| A paid service slow, down or off | Falls back (see above) |
| Trip already closed, or driver removed | Refuses to save, or refuses the sign-in, with a clear message |
| Network gone after the app has opened | The phone understands the words itself; after the yes it says "Saved, kept on this phone" and shows "Waiting to send". It sends by itself when the network is back, also after a refresh |
| Slow network, or the answer to a save is lost | Waits 20 seconds, keeps the save and sends it again later with the same one-time key, so the server keeps it once |
| A kept save the server refuses later (trip settled meanwhile) | Says it could not be sent and asks to say it again |

## Tests

```
npm ci
npm test
npm run check
```

`npm test` runs 1,280 tests (Vitest), with no network calls and no keys. They cover all **58 seed cases** in `seed/parser_cases.jsonl` (intent, entries, category, amount, quantity, unit and payment mode must match exactly; soft fields at 100%), a stress test that nothing is ever saved without a yes, sign-in, sessions and fleet isolation, flags, money, summary and settlement, reports, the owner's questions in ten languages and their answers, photos and who may open them, driver location and its consent, the ten-language dictionaries and speech text, and the optional ElevenLabs and Bedrock paths with mocked services. `tests/security.test.ts` finds every API route by itself and checks sign-in, roles, other fleets' data and bad input on each; `tests/robustness.test.ts` sends thousands of random sentences through every reader. `tests/save-key.test.ts` and `tests/outbox.test.ts` check that a save sent twice is kept once, including one whose answer was lost; `tests/voice-lang.test.ts` checks a screen in one language and a voice in another.

## Privacy and data

- **Audio clips and photos stay on your own server**, in the Docker volume. Photos are never sent anywhere; clips are not either, without keys. A photo is made smaller on the phone first, which also removes the place and phone details a camera writes into the file. Only the fleet's owner and the driver who took it can open it.
- **The owner's questions** are not stored.
- **Browser speech recognition:** in Chrome the audio goes to Google's speech service; in Edge, to Microsoft's. Typing avoids this.
- **With an ElevenLabs key**, the clip is sent to ElevenLabs for transcription and the read-back text is sent for speech. **With a Bedrock key**, only transcript text (never audio) goes to Amazon Bedrock.
- **Driver location is off until the driver turns it on**, and his phone asks him too. It is read only while the app is open on a trip, seen only by his own fleet's owner, and kept for 30 days. When he turns it off, his saved route is deleted; a spend he recorded with a position keeps it. Town names come from a list inside the app, not from a location service. The sample fleet is public, so its drivers are warned first.
- **The owner's map** loads its pictures from OpenStreetMap, which therefore sees which area is being looked at. No key is needed and no truck data is sent.
- PINs are stored only as scrypt hashes. All seed data is fictional.

## Limits and non-goals

- **WhatsApp is one way:** the app writes a message and the owner sends it. Drivers cannot record a spend by sending a WhatsApp voice note yet.
- **Photos are only pictures:** the app does not read the bill's amount.
- No Google sign-in or email, no payments, no native mobile app.
- **Location is not a GPS tracker:** a web page can read the position only while it is open, so the map shows "last seen", not a constant feed. Distance and progress are straight-line estimates.
- **An owner who forgets his own PIN** cannot reset it in the app; an owner can reset a driver's.
- **Offline needs the app already open:** a save made with no network waits on the phone and is sent later, but the app cannot be opened for the first time with no network (no installable app, by choice), and the browser's own speech recognition needs the network on most phones. Typing and the tap screen work offline.
- **Deep understanding** (number words, every phrase type) is built for Hindi, Telugu and English; for the other seven languages the parser understands digits, the names of spends and ways of paying, yes, no and corrections. With an ElevenLabs key, listening covers all of them.
- **Browser voices:** some phones and Windows have no voice for some languages (for example Telugu on Chrome for Windows); the app then reads in Hindi with a note, or uses ElevenLabs when a key is set.
- **Android Chrome keeps no voice note without an ElevenLabs key:** the mic there cannot be shared between recording and the browser's recogniser. With a key the app records and ElevenLabs listens, so no words appear on screen while the driver speaks.
- Voice input needs `localhost` or HTTPS.

## Built with

- Next.js 16.4.6, React 19.3.0, TypeScript 5.9, Tailwind CSS 4.3.5
- better-sqlite3 13.2.0 (SQLite), Ajv 8.20.0 (JSON schema check), Node `crypto` (scrypt, HMAC)
- Leaflet 1.9.4 with OpenStreetMap tiles (map), Anek Latin font (OFL, self-hosted)
- Vitest 5.1.2, ESLint 9.39.5
- Browser Web Speech API, speechSynthesis and MediaRecorder
- Optional: ElevenLabs (Scribe v3 speech-to-text, Eleven v4 voices), Amazon Bedrock (Nova Lite), all called with plain `fetch`

Licence: MIT (see `LICENSE`).

---

Built by Goutham Tiwari for Build for Bharat (Scaler × Wispr Flow), November–December 2026.
