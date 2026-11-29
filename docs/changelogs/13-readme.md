# Task 13: README + architecture
Agent: builder (Opus) | Branch: task/13-readme | Date: 2026-11-29
## What changed
- `README.md`: full rewrite of the Task 01 skeleton, in the order asked for: title + pitch + 4 bullets (only placeholders: `DEMO_VIDEO_URL`, `LIVE_URL`), Quick start, How to use (driver steps, 6 example phrases, owner screen, seed data), Demo mode, No-key vs optional AI mode (env var table from `.env.example`, fallback rules), Architecture (Mermaid `graph TD` + other routes + project layout), When things go wrong, Tests, Privacy and data, Limits and non-goals, Built with, footer and MIT licence.
- Facts were taken from the code and the merged changelogs (01–07, 09, 10), not from the plan alone:
  - Example phrases are seed cases (pc002, pc004, pc031, pc040, pc018, pc037) and were sent to `/api/understand` on the running build; card labels match `EntryCard.tsx` ("Loading-unloading").
  - UI labels quoted ("Choose truck / ट्रक चुनें", "Saved / सेव हो गया", "Show only this truck", "Settle trip / हिसाब बंद करें", "Type instead / लिखकर भेजें", "⚠ Check / जाँचें") were grepped in `src/components`.
  - `OLLAMA_URL` / `OLLAMA_MODEL` are in `.env.example` but nothing in `src/` reads them (Task 15 cut), so the README says "reserved, not used in this version".
  - The Bedrock section follows `src/lib/ai/index.ts`: AI only for parser `expense` results, Ajv schema check, amount cross-check → two_amounts question, 5 s timeout, any failure → parser + note.
- No other file touched.

### Rows and sections that depend on unmerged tasks (orchestrator: verify after merge)
"When things go wrong" describes rows as PROJECT_CONTEXT §4 says. Status on this branch (main with 01–07, 09, 10):

| README row | Built now? | Depends on |
|---|---|---|
| Silence → "Kuch sunai nahi diya…", mic ready | Shown on screen (Task 05); **not spoken yet** | **Task 08** (speaking it) |
| Noise / gibberish → "Awaaz saaf nahi aayi…", Noisy hint, Type instead | Shown + hint + typing opens (Task 05); **not spoken yet** | **Task 08** (speaking it) |
| Amount missing → "Kitne paise diye?", next sentence fills only the amount | Question shown (06); fill-in not built | **Task 08** |
| Two amounts → question + two tappable chips | Question + options as plain text (06) | **Task 08** (`ChoiceChips`) |
| One uncertain field → amber + "⚠ Check"; asks only about that field | Amber + badge done (06); asking not built | **Task 08** (the ask) |
| Several spends → separate cards, one read-back, one confirm | Done (06, 07) | none |
| Correction → edits waiting entry, re-reads | Not built (only "not confirmed" re-ask) | **Task 08** |
| Cancel → confirm, then marks cancelled | `cancelEntry` in repo; no PATCH route or flow yet | **Task 08** |
| Duplicate within 2 min → "Ye pehle wala hi hai?" | Not built (string not in code yet) | **Task 08** |
| Personal → "Ye trip ka kharcha hai ya personal?" | Question shown (04, 06) | **Task 08** (answer handling) |
| No expense → "Theek hai, koi entry nahi" | Done (04, 06) | none |
| Mixed languages | Done (04) | none |
| No mic / unsupported browser → message + typing | Done (05) | none |
| AI slow/down/off → parser | Done (06) | none |
| Trip already closed → refuses to save | Done (07) | none |

- **Network drop** row is left out of the table and listed under Limits ("No offline queue"), per Proposed cut 2. If Task 12 ever builds the queue, move it back.
- **"Demo mode" section: verify after Task 11 merges.** It describes PROJECT_CONTEXT §6 (Play demo on both screens, 5 steps, Reset demo data). Nothing of it exists on this branch.
- After Tasks 08 and 11 merge, the "Other routes" line should gain `PATCH /api/entries/` + id (cancel) and `POST /api/demo/reset`, and "Project layout" could mention `src/components/shared/` (DemoButton). Not added now because they do not exist yet.
- Test count (506) must be updated at the end.

## How to verify
Every command in the README was run on this branch on 2026-11-29 (Windows 11, Git Bash, Node 22, Docker Compose v5.7.0):
- `npm ci` → "added 394 packages … found 0 vulnerabilities".
- `npm test` (inside `npm run check`) → "Test Files 15 passed (15) / Tests 506 passed (506)". `npx vitest run tests/parser.test.ts` prints "Soft-field match rate: 100.0% (123/123)".
- `npm run check` → `eslint .` clean, `tsc --noEmit` clean, 506 tests pass, exit 0.
- `docker compose config -q` → exit 0, no output.
- `docker compose up --build`: port 3000 is taken by Goutham's running `gaadi-khata-app-1`, so this was run as a **separate project on port 3013** with a scratchpad override file (`ports: !override ["3013:3000"]`): `docker compose -p gk13test -f docker-compose.yml -f <override> up --build -d` → `gk13test-app-1 … Up 6 seconds (healthy) 0.0.0.0:3013->3000/tcp`; `curl /api/health` → `{"ok":true,"sqlite":"3.54.1"}`; `/`, `/driver`, `/owner` → 200. No `.env` present.
- `docker compose down -v` (same project + override) → volume `gk13test_gaadi-data` and network removed; test image deleted. Goutham's container stayed up and healthy.
- `npm run build` then `PORT=3013 DATA_DIR=<scratch> node .next/standalone/server.js` → `/api/health` `{"ok":true,"sqlite":"3.54.1"}`, `/api/config` `{"aiEnabled":false}`, `/driver` and `/owner` 200, `/api/trucks` returns both seed trucks, `/api/summary?lang=hi` returns the Hindi text, and `/api/understand` with the pc001 sentence returns diesel ₹11,400, 120 litre, Nagpur, UPI.
- `npm run dev` (run as `next dev -p 3014` to avoid port 3000) → `/api/health` OK, `/driver` 200. No stray files left in the worktree.
- Mermaid: checked by hand only (no new packages allowed). Kept to `graph TD`, three `subgraph ID["title"]` blocks, quoted labels, `-->|"label"|` and `-.->|"label"|` edges, two cylinder nodes `[("…")]`, no reserved ids (`end`), no HTML. **Please confirm it renders in GitHub's preview** after pushing.
- Placeholder scan: outside the Mermaid block the README has no `[`, `]`, `<`, `>` and no "TODO"; the only placeholders are `DEMO_VIDEO_URL` and `LIVE_URL`.

## Tests
- No code changed, no tests added. `npm run check`: lint clean, typecheck clean, Tests 506 passed (506).

## Out of scope / follow-ups
- Browser wording (after round 2): README says Chrome for voice, "Edge may work" (TECH_NOTES §5). If Goutham's Edge check passes, it can be promoted.
- Fill `DEMO_VIDEO_URL` and `LIVE_URL`; if there is no live link, delete that line.
- Update the test count and re-check the §4 table after Tasks 08, 11 (and 12 if it lands) merge.

## Review log
- Round 1: FIXES (3 items: Edge privacy, Safari wording, counterparty)
- Round 2: fixed. Quick start says voice works in Chrome (Edge may work), Firefox has no voice input, Safari partial and untested; privacy line now covers Chrome (Google) and Edge (Microsoft); Limits line reworded the same way; soft fields named as place, vehicle, counterparty (who was paid or who paid). Re-ran npm run check: lint and typecheck clean, 506 tests pass.
- Reviewer round 2: APPROVED (reviewer, Opus).
