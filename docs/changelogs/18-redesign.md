# Task 18: Driver + owner redesign + fleet UI
Agent: builder (Opus) | Branch: task/18-redesign | Date: 2026-11-29

## What changed
- `src/components/ui/useSession.ts`, `nav-logic.ts` (new): `/driver` and `/owner` load `GET /api/me`; 401/403 → `/`, the wrong role → its own screen. `TabBar` now marks the longest matching tab, so Fleet (not Today) is active on `/owner/fleet`. `Icon`: category icons (fuel, road, cash, box, wrench, food, shield, parking, receipt) plus share, home, arrow and person-remove.
- Driver (`src/components/driver/*`): large plate title, the driver's name, a big balance in Indian format with the route as a caption, one 160 px mic (hold or tap, pulses while listening, stop square while active) with a one-line hint, a "Type instead" button that opens a sheet, and a gear icon linking to `/settings`. There is no language chip: everything uses the user's language through `t()`. Cards, read-back, ✓/✗, question chips and "Saved" (check, chime, new balance) appear in a frosted non-modal bottom sheet, which slides away 4 s after the dialogue is done. The sheet also has a small mic and a keyboard button, so the driver can answer while it covers the big mic. If there is no truck or no open trip, the screen shows an empty state ("Ask your owner…") and checks `/api/me` again every 10 s. All Task 08 dialogue behaviour is kept unchanged: read-back, yes/no on the final reply, review ids, chips, corrections, cancel, duplicate, personal, and silence/noise. `LangChip.tsx` is deleted.
- Voice (after rebasing on Task 19): every spoken line goes through `speakNatural()`. ElevenLabs is used when it is on, otherwise the browser voice. What is said and shown comes from `readbackSpeech`/`reaskSpeech`/`questionSpeech` in the user's own script (`components/driver/speech.ts` maps the dialogue state and ask kind to a question kind). The dialogue's romanised line is kept only for the few lines it alone words (edit-saved, cancelled, lookup failures). `NO_VOICE_NOTE[lang]` is shown when the phone has no voice for the language. Silence and noise are spoken with `questionSpeech("silence" | "noise")`. Speech recognition uses the app language. The parser and `/api/understand` still get hi/te/en (`coreLang`).
- Owner: `src/app/owner/layout.tsx` + `OwnerContext` give one session check and one 5 s poll (paused while the tab is hidden) for `/api/trucks`, `/api/entries/list` and `/api/fleet`. The poll is shared by four tabs:
  - **Today** (`/owner`): fleet spend today, flag pill, "Today's account" (speaks in the owner's language through `speakNatural`), and truck cards (plate, driver, route, spent today, trip balance, diesel bar against the limit, flag pill). Tapping a card opens that truck's ledger.
  - **Ledger** (`/owner/ledger`): truck filter chips and clean rows (category icon, amount, plate · time, status pill, ▶ play). Tapping a row shows details and the flag reason in the user's language.
  - **Fleet** (`/owner/fleet`): join code card with Copy and Share, trucks list, Add truck sheet (plate, mileage), and a truck sheet. The truck sheet has a driver picker (assign or unassign), a Start trip form (from, to, km, advance) and, for an open trip, the restyled `SettlePanel` (confirm step kept). The drivers list has one-tap Remove behind a confirm sheet.
  - **Settings** (`/settings`, which now shows the owner tab bar).
- `src/lib/i18n/dict/*.ts`: 24 new keys in all ten languages (answer chips, dialogue status, cancel/correction notes, new balance, Telugu-voice fallback, "All good", plate taken, whole rupees, settle confirm, share/save). This file is owned by Task 17, but the strings were needed for "user's language only". No existing key changed.
- Pages: `src/app/driver/page.tsx`, `src/app/owner/{page,ledger/page,fleet/page,layout}.tsx`. The English + Hindi metadata titles are dropped (the root layout's title is used).

## How to verify
- `npm run lint && npm run typecheck && npm test && npm run build` → all green.
- `next start -p 3018` with a temporary `DATA_DIR` and no `.env`, driven at 360×780 by headless Edge: Driver Raju demo → `/driver` (₹10,000) → Type instead → "Nagpur cross kiya, 120 litre diesel bhara, 11,400 diya UPI se" → diesel card plus "Diesel, 11,400 rupees, UPI, Nagpur. Is that right?" → Yes → Saved → balance −₹1,400 → Owner demo → Today shows ₹11,400 → Ledger shows the row → Fleet: add KA01 GK 1818, assign Suresh, start Bengaluru → Chennai (350 km, ₹8,000), remove Raju (confirm sheet, "Removed" pill). `scrollWidth` is 360 on every screen.

## Tests
- Added `tests/ui-screens.test.ts` (13 tests): tab matching, session redirects, `coreLang`, category icons, chip labels per ask kind, error/flag keys, native-script spoken lines and the discard reason, and fleet form parsing and error mapping.
- Updated the EntryCard tests in `tests/understand.test.ts`: labels now come from the dictionary (rendered in English, with no Hindi pair), and the Check pill is counted.
- Result: 23 files, 605 passed, 0 failed.

## Out of scope / follow-ups
- `dialogue.ts` still writes a few romanised lines (edit-saved question, cancelled, not found, lookup failed). These are shown and spoken as they are.
- The parser and `/api/understand` only know hi/te/en. The other seven languages parse as Hindi until Task 20.
- A real phone was not tested. In headless Edge the mic is denied, so the voice path was checked only through its fallbacks.
- The driver-sheet screenshot was taken just before the ✓/✗ buttons went from size xl to lg (so that "Yes, save" stays on one line).

## Review log
- Round 1: APPROVED (orchestrator review incl. screenshots; reviewer agent skipped at Goutham's request to save tokens).
