# Tasks (draft; the spec-writer finalises)

Deadline: **Mon 30 Nov 2026, 11:59 pm IST**. Target submit: **Mon 6 pm**. Each task = one builder session in its own worktree. "∥" = can run in parallel with the tasks next to it.

## Day 1: Fri 27 Nov (foundation + the core flow)
| # | Task | Files | Acceptance |
|---|---|---|---|
| 01 | Repo setup | `package.json`, Next.js App Router + TS + Tailwind scaffold, `vitest`, lint, `.gitignore`, `.env.example`, `LICENSE` (MIT, Goutham Tiwari), README skeleton, `package.json` author "Goutham Tiwari" | `npm run dev` shows a placeholder home; `npm test` runs; hooks active |
| 02 | Docker | `Dockerfile` (Debian-slim Node LTS, multi-stage), `docker-compose.yml` (one service, port 3000, named volume `/app/data`, healthcheck) | `docker compose up` with **no `.env`** serves the home page |
| 03 | Domain + DB ∥ | `src/lib/types.ts`, `src/lib/db.ts` (SQLite: owners, trucks, drivers, trips, entries, audio), seed loader, `src/lib/money.ts` (integer rupees, Indian formatting) | seed data from PROJECT_CONTEXT §3 loads on first start; unit tests for money formatting and balance maths |
| 04 | Rule parser ∥ | `src/lib/parser/*` (number words table Hindi 1–99, fractions, lakh/hazaar/sau, k-suffix, Telugu basics, English number words, category + payment keywords, intents), `tests/parser.test.ts` reading `seed/parser_cases.jsonl` | all blocking fields pass; soft fields ≥ 80% (see `seed/README.md`) |
| 05 | Driver screen + voice capture | `src/app/driver/*`, `src/components/MicButton.tsx`, `src/lib/speech/stt.ts` (Web Speech API, `hi-IN`/`te-IN`/`en-IN`, interim transcript), MediaRecorder clip capture, "Type instead" fallback, browser-support detection | in Chrome: hold mic, speak, transcript appears; in Firefox: clear message + typing works |

## Day 2: Sat 28 Nov (understanding, confirmation, owner)
| # | Task | Files | Acceptance |
|---|---|---|---|
| 06 | Understand API + cards | `src/app/api/understand/route.ts` (parser; optional AI adapter with "key not set"), entry cards UI with amber low-confidence fields | transcript → cards; with no key the UI shows "AI key not set, using built-in parser" |
| 07 | Read-back + confirm loop | `src/lib/speech/tts.ts` (speechSynthesis, voice selection, fallback note), confirm by voice ("haan/avunu/ok", "nahi/kaadu") or ✓/✗, `POST /api/entries`, audio stored, balance update, chime | nothing saved without confirmation; balance updates; audio plays back |
| 08 | Clarify + error paths | dialogue state machine: missing amount, two amounts (chips), single uncertain field, correction, cancel (marks cancelled), duplicate within 2 min, personal-or-trip, no-expense, silence, noise | each row of PROJECT_CONTEXT §4 has a test or a scripted demo step |
| 09 | Owner screen ∥ | `src/app/owner/*`: truck cards, ledger table with ▶ audio, flags (`src/lib/flags.ts`: diesel vs distance, duplicate toll in 10 min, > ₹20,000) with reasons | flag unit tests; owner sees driver entries live (polling every 5 s is fine) |
| 10 | Evening summary + settle trip | `src/lib/summary.ts` (Hindi + Telugu text), speak button, `POST /api/settle` (closes trip, read-only after) | summary text unit-tested; settlement maths tested (advance − spends + freight) |

## Day 3: Sun 29 Nov (demo, polish, deploy)
| # | Task | Files | Acceptance |
|---|---|---|---|
| 11 | Demo mode | "Play demo" (5 scripted steps from PROJECT_CONTEXT §6 through the real pipeline), "Reset demo data" | demo runs end to end with no mic and no key |
| 12 | Offline queue + polish | queued notes with "waiting for network" badge; 360 px layout; ≥ 48 px targets; English + Hindi labels; loading and empty states | Lighthouse accessibility ≥ 90 on both screens |
| 13 | README + architecture | README: pitch, 1-command start, usage, no-key vs AI mode, Mermaid diagram, tests, limits, credits for libraries | a stranger can start and use it from the README alone |
| 14 | Deploy live link | Dockerised deploy (Render, Railway, Fly.io, or Goutham's own Amazon EC2), HTTPS (needed for the mic) | public HTTPS link works in Chrome on a phone |
| 15 | Optional: LoRA local model | `OLLAMA_URL` adapter behind the same interface | only if 01–14 are done; never required |

## Day 4: Mon 30 Nov (ship)
- Fresh-clone test: `git clone` → `docker compose up` on another machine, no `.env`.
- `bash .githooks/audit-authors.sh` prints OK; repo set to **public**.
- Record the demo video (`docs/DEMO_SCRIPT.md`), upload to YouTube (unlisted).
- Export the pitch deck PDF from `docs/PITCH_DECK.md`.
- Submit by 6 pm IST.
