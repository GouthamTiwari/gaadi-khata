# Gaadi Khata: project context

Read this fully before doing anything. `CLAUDE.md` holds the rules; this file holds the what and why.

## 0. The situation (read first)

- **What:** Goutham Tiwari's Round 2 entry for **Build for Bharat** (Scaler × Wispr Flow), a voice-first India hackathon. Theme: **Livelihoods and small business**.
- **Deadline:** **Mon 30 Nov 2026, 11:59 pm IST**. One submission only. Target: submit by **Mon 30 Nov, 6 pm**.
- **Brief (organisers' words, summarised):** the main task in the product is done by speaking; something people in India do today by typing, tapping or filling forms, made to work by voice. **One core flow that works end to end. Not a full product.**
- **Owner:** Goutham builds with AI coding agents and is new to writing code himself. Explain decisions in plain English, briefly.

### What must be submitted (hard rules from the hackathon page)
1. **Code on GitHub:** public repo; a **`docker-compose.yml`** so judges start it with one command; it **must start and show its main screen without any secret keys** (a feature that needs a key shows a "key not set" message); **about 300+ lines of original code written during the hackathon** (a lightly edited template fails).
2. **YouTube demo:** public or unlisted, **3 minutes or less**, showing the product working.
3. **Pitch deck (PDF):** judges **read the words, not the pictures**, so key points are written as text. Must cover: problem and solution; who it is for and how many; **what it depends on (voice tools, AI models, services) and what happens if they get costly or stop working**; launch plan.
4. **Live link (optional):** small bonus if it works; must keep working until 2 Dec.

Organiser tip: before submitting, have someone download the code and start it with Docker on a clean machine.

## 1. The idea in one line

Indian truck drivers already report every rupee they spend as voice notes. **Gaadi Khata turns those voice notes into the fleet owner's ledger**, in Hindi, Telugu or Hinglish, and asks back by voice when anything is unclear.

## 2. Users and languages

| User | Who | Languages and accents | What they need |
|---|---|---|---|
| **Driver** | On the road for days, carries a cash advance, low comfort with typing | Hindi, Telugu, Hinglish, often mixed with English numbers; Telangana Telugu, Bihari and Rajasthani Hindi accents | Record a spend in 5 seconds, hear it confirmed, see his balance |
| **Owner** | Runs 1–10 trucks from a small town, manages by phone | Prefers listening in Hindi or Telugu over reading | See balances, catch leaks, hear a daily summary, settle trips fast |

Market (for the deck, already researched): about **3.5 million** truck operators in India, around **75%** own fewer than five trucks, about **12.5 million** trucks (Redseer, Dec 2024). Road carries about **66%** of freight demand; road freight market about **$153.9B** in 2025 (Nexdigm).

## 3. The one core flow (must work end to end)

**Driver speaks a spend → app shows it as entries → app reads it back → driver confirms → ledger and balance update → owner sees it.**

### Driver screen (mobile-first)
Header: truck number, driver name, **current balance** (advance minus confirmed spends). One **big mic button** (hold to talk, release to send; also tap-to-start/tap-to-stop for accessibility). A small **"Type instead"** link (for judges without a mic and for testing). A **language chip**: "हिंदी / Hinglish" (default) or "తెలుగు".

Step by step:
1. Driver holds the mic and speaks: *"Nagpur cross kiya, 120 litre diesel bhara, 11,400 diya UPI se."*
2. **Speech-to-text** shows the transcript live (see section 5 for engines).
3. **Understanding** turns the transcript into zero or more **entries**: `category, amount_inr, quantity, unit, place, payment_mode, confidence` (+ `needs_clarification`, `question`). Same schema as `seed/schema.json`.
4. Each entry appears as a **card**: category icon, amount (₹ formatted Indian style: 1,50,000), litres, place, payment mode. Low-confidence fields are **amber**.
5. **Read-back by voice** in the driver's language: *"Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur. Theek hai?"*
6. Driver says **"haan / ha / ok / sari / avunu"** or taps ✓ → saved, with a short chime. Says **"nahi / kaadu"** or taps ✗ → discarded, mic ready again. **Nothing is saved without confirmation.**
7. Balance updates immediately. The original **audio clip is stored** with the entry.

### Owner screen (laptop or phone)
- **Truck cards:** today's spend, trip balance, red badge with count of flags.
- **Ledger table:** time, truck, driver, category, amount, mode, ▶ play original audio, status (confirmed / cancelled / flagged).
- **Flags with reasons** (deterministic rules):
  - diesel litres exceed trip distance ÷ 3 km per litre (configurable mileage per truck)
  - same toll amount twice within 10 minutes for the same truck
  - any single spend above ₹20,000
- **"Aaj ka hisaab" (evening summary) button:** speaks a 20–30 second summary in Hindi or Telugu: *"Truck 4521 ne aaj 18,300 kharch kiya. Diesel 11,400. Ek entry check karni hai."* Also shown as text.
- **Settle trip:** advance, total confirmed spends, freight received, amount due either way, one tap to close the trip (closed trips are read-only).

### Seed data
Owner "Ramesh Transport". Trucks **TS08 UA 4521** (mileage 3.5 km/l, trip Hyderabad → Nagpur, 500 km) and **AP39 TB 7788** (mileage 3.0 km/l, trip Nizamabad → Vijayawada, 420 km). Drivers **Raju** (Telugu, truck 4521) and **Suresh** (Hindi, truck 7788), each with a **₹10,000 advance**. All fictional.

## 4. When things go wrong (judges weigh this heavily)

| Situation | What the app does |
|---|---|
| Silence / nothing recognised | Says *"Kuch sunai nahi diya, phir se boliye"*; mic stays ready |
| Noisy input, low STT confidence, or gibberish transcript | Says *"Awaaz saaf nahi aayi, phir se boliye"*; shows a "noisy" hint; offers "Type instead" |
| Amount missing (*"diesel bhara"*) | No entry saved; asks by voice *"Kitne paise diye?"*; next utterance fills only the amount |
| Two possible amounts (*"12000 ya 12500 yaad nahi"*) | Never guesses; asks *"Baarah hazaar ya saadhe baarah hazaar?"* with two tappable chips |
| One uncertain field (confidence < 0.7) | That field amber; asks only about that field |
| Several spends in one sentence | Splits into separate cards, one read-back listing all, one confirm |
| Correction (*"nahi, 11,000 tha"*) | Edits the last unconfirmed or most recent entry, re-reads it |
| Cancel (*"kal wala advance cancel karo"*) | Asks to confirm, then marks **cancelled** (never deletes; audit trail) |
| Possible duplicate (same category + amount within 2 minutes) | Asks *"Ye pehle wala hi hai?"* |
| Personal / out of scope (*"ghar pe 3000 bheje"*) | Asks *"Ye trip ka kharcha hai ya personal?"* |
| No expense at all (*"aaj kuch kharcha nahi hua"*) | Says *"Theek hai, koi entry nahi"*; saves nothing |
| Mixed languages and accents | No forced choice: understanding layer handles Hindi + Telugu + English words in one sentence; STT language chip only picks the recogniser |
| No microphone permission / unsupported browser | Clear message + "Type instead" path; the whole flow still works by typing |
| Network drop | Recorded notes queue locally with a "waiting for network" badge, processed in order when back, each still needs confirmation |

## 5. Architecture (no keys required)

```
Browser (Next.js app)
  Mic ─┬─ MediaRecorder (keeps the audio clip)
       └─ Speech-to-text engine (pluggable)
              • default: Web Speech API (Chrome/Edge, hi-IN / te-IN / en-IN), no key
              • optional: server STT if a key is set
  Transcript ──> POST /api/understand
                    • default: built-in rule parser (TypeScript, fully tested)  ← works with no key
                    • optional: LLM if a key is set (structured JSON), parser used as fallback and validator
  Entries ──> cards + read-back (speechSynthesis, hi-IN; te-IN if the browser has it, else Hindi/English with a note)
  Confirm ──> POST /api/entries  (SQLite)
Owner screen <── GET /api/trucks, /api/entries, /api/summary, /api/settle
```

- **Stack:** Next.js (App Router) + TypeScript + Tailwind; **SQLite** (better-sqlite3) in a mounted volume; Vitest for tests; Playwright smoke test optional. One `docker-compose.yml`, image based on a Debian-slim Node LTS (avoid Alpine native-build issues). Port 3000.
- **The rule parser is the heart of the no-key mode** and must handle everything in `seed/parser_cases.jsonl`:
  - numbers in digits with Indian commas (1,50,000), `k` (11.4k), `lakh` / `hazaar` / `sau`, Hindi number words 1–99 (all of them, as a table), fractions *saadhe, sava, paune, dedh, dhai*, and basic Telugu (*vanda, veyyi, laksha*, units *oka … padi*)
  - category keywords in Hindi, Telugu, English (diesel/dijal/disel, toll/tol, advance/adwans, loading/unloading/hamali, puncture/tyre/repair/mistri, khana/chai/bhojanam, police/challan/RTO, parking, freight/bhada/kiraya)
  - payment modes: cash/nakad, UPI/Gpay/Google Pay/PhonePe/Paytm/"phone pe", card, FASTag, credit/udhaar/"baad mein dena", bank/account/NEFT
  - quantities with units (litre/litres/ltr, tyre), place names (word before *cross/se/ke paas/lo*), vehicle numbers (Indian plate pattern)
  - correction, cancel, yes/no, "no expense" intents
  - returns a confidence per field and `needs_clarification` + a spoken `question` when unsure
- **Optional AI mode:** one provider adapter (spec-writer picks one; Amazon Bedrock is fine since Goutham already uses it). Env var empty → UI shows "AI key not set, using built-in parser". LLM output is validated against the schema and cross-checked with the parser (amount mismatch → ask the driver).
- **Optional extra (only if time on Sunday):** Goutham's own fine-tuned LoRA extraction model served locally (Ollama). Never required for the app to work.

## 6. Demo mode (for judges and the video)

A **"Play demo"** button on both screens runs scripted utterances through the real pipeline (transcript text is injected into the same `/api/understand` path; pre-recorded audio clips optional):
1. Hinglish diesel → cards → read-back → confirmed.
2. Telugu toll → confirmed.
3. Unclear amount → app asks "12,000 ya 12,500?" → chip tapped.
4. Padded diesel on truck 4521 → saved → **flagged** on owner screen.
5. Owner presses "Aaj ka hisaab" → spoken summary.
"Reset demo data" restores the seed.

## 7. Definition of done

- [ ] `docker compose up` on a clean machine starts the app on http://localhost:3000 with **no `.env`**, and the main screen loads
- [ ] the core flow works by voice in Chrome and by typing in any browser
- [ ] every case in `seed/parser_cases.jsonl` passes its blocking fields, and soft fields reach ≥ 80% (`npm test`)
- [ ] every row of section 4 is handled and shown in the demo or tests
- [ ] owner screen: truck cards, ledger with audio playback, flags with reasons, spoken summary, settle trip
- [ ] demo mode + reset
- [ ] README: what it is, 1-command start, how to use, no-key vs AI mode, architecture diagram (Mermaid), test command, limits
- [ ] public GitHub repo; every commit authored by Goutham Tiwari with no co-author lines (`bash .githooks/audit-authors.sh` prints OK)
- [ ] live link deployed (optional) and working
- [ ] demo video ≤ 3 min (script in `docs/DEMO_SCRIPT.md`) and pitch deck PDF (text in `docs/PITCH_DECK.md`)

## 8. Non-goals
Real WhatsApp integration (mention as the launch path), user accounts and auth, payments, GPS, multi-owner tenancy, native mobile app. Say so in the README.
