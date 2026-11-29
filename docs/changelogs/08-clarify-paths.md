# Task 08: Clarify + error paths
Agent: builder (Opus) | Branch: task/08-clarify-paths | Date: 2026-11-29
## What changed
- `src/lib/dialogue.ts` (new, pure: no React, no fetch, no timers): the driver dialogue as a state machine. `step(state, event, ctx) → { state, effects }`.
  - **States:** `idle`, `review` (read-back waiting for haan/nahi), `asking` with kind `amount | category | choice | field | personal | duplicate | cancel | edit_saved`, the in-flight states `checking` (duplicate check), `saving`, `looking` (fetching the truck's entries for a cancel or correction), `cancelling`, and `saved`. "Listening" is the screen's mic state; a `say` effect says "listen for the answer after speaking this".
  - **Events:** `utterance` (text + real `ParseResult`), `silence`, `tap_yes`, `tap_no`, `chip`, and the effect results `duplicates_checked`, `lookup_done`/`lookup_failed`, `save_done`/`save_failed`, `cancel_done`/`cancel_failed`, plus `reset` (truck changed).
  - **Effects:** `say(text, listen)`, `check_duplicates`, `lookup_entries`, `save(entries, transcript, audio, replaces)`, `cancel_entry(id)`, `offer_typing`, `chime`.
  - Every state carries the prompt shown on screen (= the text spoken), plus the Telugu text when Telugu is wanted but only a Hindi voice exists. Questions reuse the parser's `askAmount`, `askWhichAmount`, `askPersonal`, `askCategory`, `askCancel` and the readback helpers, so spoken words match what the parser understands.
  - **Missing amount / category:** the pending entry keeps what was said; the next utterance fills only the missing piece (`amountFromAnswer` / `categoryFromAnswer`), then read-back. "500" asks what it was for with category chips (incl. Other).
  - **Two amounts:** chips with both amounts; tap or speak one. Only one of the two offered amounts is accepted (never a guess; another number re-asks). For the AI-mismatch shape (other entries kept, `target` = category) the other entries stay in the read-back.
  - **One uncertain field:** the first field under 0.7 (order amount, category, payment, place, quantity) gets ONE question ("Ye Toll tha na?"). "haan" accepts, a spoken value replaces it, "nahi" asks the open question (amount/category) or leaves the detail empty (payment/place/quantity). Other amber fields stay amber on the card; the read-back still guards them.
  - **Correction while reviewing:** edits the last unconfirmed entry and reads it back again (needs a new yes).
  - **Correction with nothing under review:** the newest CONFIRMED row of this trip is shown with the change ("Pichhli entry: … Isko … karein?"). On yes the screen POSTs a corrected copy, then PATCHes the old row to cancelled. A ledger row is never edited in place. The new row's transcript is `old transcript | sudhar: <what was said>`; it has no audio clip.
  - **Cancel:** finds the newest confirmed row of this trip matching category / amount / day ("kal", "aaj", "parson"; "pichhla" = any day), asks "… cancel karein?", PATCH only after yes; "Aisi koi entry nahi mili" if none.
  - **Duplicate:** after the yes to the read-back, the screen checks each entry; a match asks "<entry> abhi save hua tha. Ye pehle wala hi hai?". "haan" → that entry is not saved (others in the same utterance still are); "nahi" → saved.
  - **Personal:** "Ye trip ka kharcha hai ya personal?" with Trip / Personal chips. Personal → not saved, the app says so. Trip → asks the category (chips incl. Other), then the read-back. Answer words are matched in `personalOrTrip()` (the parser has no "personal"/"trip" words).
  - **No expense / empty / noise:** the parser's fixed replies, spoken and shown; noise also offers Type instead.
  - **Never stuck:** in any asking state an unclear answer or silence re-asks once; the second time the dialogue goes back to idle, says "Theek hai, abhi kuch save nahi kiya…" and opens Type instead. In `review`, silence leaves the ✓/✗ buttons waiting (Task 07 behaviour); an unclear reply re-asks once.
  - A closed trip never reaches the read-back or a cancel.
- `src/app/api/entries/[id]/route.ts` (new): `PATCH { "status": "cancelled" }` only. Junk id, non-JSON body, or any other body (other status, extra keys, arrays…) → 400; unknown → 404; closed trip → 409 (from `repo.cancelEntry`). `runtime = 'nodejs'`. Never deletes; cancelling twice is a no-op 200. The reply has no server audio path.
- **Extra file:** `src/app/api/entries/duplicate/route.ts`: read-only `GET ?truckId&category&amount` → `{ duplicate: { id, created_at } | null }` using `repo.findRecentDuplicate` with the 2-minute window (`DUPLICATE_WINDOW_MS` in dialogue.ts). Bad query 400, unknown truck 404.
- `src/components/driver/ChoiceChips.tsx` (new): chip grid, each chip ≥ 48 px (56 px measured), English + Hindi labels, `data-chip` id.
- `src/components/driver/DriverScreen.tsx`: the Task 07 `Review` state is replaced by the dialogue.
  - `dispatch(event)` runs `step()` and the effects: `speak()` from tts.ts, then (for questions) one answer capture; `fetch` for the duplicate check, `/api/entries/list` lookup, POST save, PATCH cancel.
  - New utterances in idle still go through `/api/understand` (AI cross-check possible). Answers while the app waits (review or asking) are parsed on the device with `parse()` (dialogue intents always come from the parser anyway).
  - The answer capture stops early on a settled answer the parser understands (not only yes/no), still with the 0.7 s settle time and 7 s cap from Task 07.
  - Every question and reply is shown as text (QuestionBox, "App says" box) and spoken. Silence / noise on a new voice note is now also spoken.
  - Truck picker and language chip are locked while a dialogue is open. ✓/✗, chips and "✗ Not now" stop speech and listening first.
  - After a corrected save the balance is re-read after the PATCH (the POST reply still counted the old row).
  - The old `UnderstandingPanel` cards/question/"Correction heard" blocks moved into `DialoguePanel`; the panel now only shows loading/error and the parser/AI source line.

## How to verify
- `npm ci`, `npm run lint` (clean), `npm run typecheck` (clean), `npm test` → `Test Files 15 passed (15)`, `Tests 503 passed (503)`, `npm run build` → compiled; `/api/entries/[id]` and `/api/entries/duplicate` are dynamic.
- Manual (done): `DATA_DIR=<temp> npx next dev -p 3008`, no `.env`, desktop app browser pane (mic blocked there, English voice only, so every answer was typed or tapped; `speechSynthesis.speak` was wrapped to log what was spoken). Results:

| §4 row | Test name (`tests/dialogue.test.ts`) | Manual step at /driver (typed) → result |
|---|---|---|
| Silence / nothing recognised | `Silence / nothing recognised` + `every asking state leaves on two silences (never stuck)` | Not reproducible in the pane (mic blocked gives "permission", not silence). Goutham: say "diesel bhara", stay silent twice → re-ask once, then "Theek hai, abhi kuch save nahi kiya…" + typing box |
| Noisy input, low STT confidence, or gibberish transcript | `Noisy input, low STT confidence, or gibberish transcript` | "hmm aaa ha" → "Awaaz saaf nahi aayi, phir se boliye" shown + spoken, typing open |
| Amount missing ("diesel bhara") | `Amount missing (diesel bhara)` | "diesel bhara" → "Diesel ke kitne paise diye?" → "11400" → read-back "Diesel, gyarah hazaar chaar sau rupaye. Theek hai?" → ✓ → balance ₹10,000 → -₹1,400 |
| Two possible amounts | `Two possible amounts (12000 ya 12500 yaad nahi)` | pc021 → "Baarah hazaar ya saadhe baarah hazaar?" + chips ₹12,000 / ₹12,500 (142×56 px at 360 px wide) → tap ₹12,500 → read-back → "haan" → saved |
| One uncertain field (confidence < 0.7) | `One uncertain field (confidence < 0.7)` | "fastag se 850 kata, Kamareddy toll pe" → "Ye Toll tha na?" → chip ✓ → read-back with FASTag, Kamareddy → saved |
| Several spends in one sentence | `Several spends in one sentence` | "chai pani 60, khana 220" → one read-back "Do entry: …" → "haan" → "Saved (2 entries)" |
| Correction ("nahi, 11,000 tha") | `Correction (nahi, 11,000 tha)` | pc001 → "nahi, 11,000 tha" → card ₹11,000 and re-read → saved. Then idle "nahi, 10,500 tha" → "Pichhli entry: … Isko … saadhe das hazaar … karein?" → "haan" → new row 10,500 confirmed, old 11,000 row cancelled (both in the ledger) |
| Cancel ("kal wala advance cancel karo") | `Cancel (kal wala advance cancel karo)` | "aaj wala 10500 diesel cancel karo" → "Aaj wala saadhe das hazaar ka Diesel cancel karein?" → "avunu" → "Cancel ho gaya.", balance back by 10,500, row still listed as cancelled. "kal wala 2000 advance cancel karo" → "Aisi koi entry nahi mili." |
| Possible duplicate (same category + amount within 2 minutes) | `Possible duplicate (same category + amount within 2 minutes)` | "diesel 12500" right after saving 12,500 → "haan" → "… abhi save hua tha. Ye pehle wala hi hai?" → chip "Haan, wahi hai" → not saved, balance unchanged. Toll 850 twice → chip "Nahi, naya hai" → saved |
| Personal / out of scope ("ghar pe 3000 bheje") | `Personal / out of scope (ghar pe 3000 bheje)` | pc030 → Trip / Personal chips → Personal → "Theek hai, ye personal hai…" nothing saved. Again → "trip ka kharcha" → category chips → Other → "Doosra kharcha, teen hazaar rupaye. Theek hai?" → saved |
| No expense at all | `No expense at all (aaj kuch kharcha nahi hua)` | pc029 → "Theek hai, koi entry nahi", nothing saved |
| Mixed languages and accents | `Mixed languages and accents` | Raju (Telugu chip): every question also shown in romanised Telugu with the "Telugu voice not on this device" note; "avunu" confirmed a cancel |
| No microphone permission / unsupported browser | `No microphone permission / unsupported browser` | Mic blocked in the pane: notice shown, every path above completed by typing and tapping |
| Network drop | not in this task (Task 12) | — |

  - Also: "✗ Not now" on "Diesel ke kitne paise diye?" → "Theek hai, save nahi kiya."; at 360 × 780 `scrollWidth` = 360; no console errors. Dev server stopped (port 3008 free); Docker and port 3000 untouched.
- **Real-voice checks for Goutham** (Chrome, mic allowed): say "diesel bhara", then "gyarah hazaar chaar sau" → the answer capture should stop by itself shortly after you finish; say pc021 and answer "saadhe baarah hazaar"; say "ghar pe 3000 bheje" and answer "personal" (this answer waits for the 7 s cap, as "personal" is not a parser word); stay silent on a question twice.

## Tests
- `tests/dialogue.test.ts` (new, 19 tests): the 13 §4-row tests above, each driven by real `parse()` output for seed transcripts (pc009 → "11400"; pc021 → chip 12500 / spoken; pc052 and pc053 after pc001; pc020 → lookup → confirm → `cancel_entry`; pc030; pc029; pc054; pc055; duplicate), plus closed trip, failed save needs a new yes, `personalOrTrip`, "nahi" drops pending entries, every asking kind leaves on two silences.
  - **Invariant test:** 3,000 seeded random walks × 25 events over real utterances, taps, chips and effect results. Every `save` effect must follow a yes to the read-back of exactly those entries (or a yes to the edit question for `replaces`), and every `cancel_entry` a yes to the cancel question. The walks reach > 50 saves and > 5 cancels.
- `tests/entry-cancel-api.test.ts` (new, 6 tests): **cancelled row still exists with status cancelled** (count unchanged, `cancelled_at` set, balance restored, second cancel harmless); other bodies → 400 with the row unchanged; junk ids 400, unknown 404, closed trip 409; duplicate GET finds same truck + category + amount only within 2 minutes (fake clock), ignores cancelled rows, 400/404 on bad input.
- Result: `Test Files 15 passed (15)`, `Tests 503 passed (503)` (25 new, 478 existing).

## Out of scope / follow-ups
- **Lost details on a filled entry:** when the parser asks for a missing amount or the two-amounts choice, it returns only `target.category`, so litres, place and payment said in that first sentence are not on the filled entry (read-back shows exactly what will be saved). Needs a parser/understand contract addition (e.g. a `pendingEntry`), not done here.
- An answer gives only the asked piece: "toll 850" in answer to "Diesel ke kitne paise diye?" fills 850 into diesel.
- Corrections in review apply to the LAST entry of a multi-entry read-back.
- Idle correction edits the newest confirmed row of the open trip, at any age; the question names it so the driver can say "nahi". The corrected copy has no audio clip; its `created_at` is now.
- Duplicate check failure (network) counts as "no duplicate"; the save then reports the network problem itself.
- If the PATCH after a corrected save fails, both rows stay confirmed and the Saved box says "Old entry could not be cancelled, please cancel it".
- "Not a clear answer" in `review` after the re-ask leaves ✓/✗ waiting (Task 07), rather than going idle like the asking states.
- `personalOrTrip` is a small word list in dialogue.ts (romanised Hindi/Telugu + a few script words); "trip nahi, personal" counts as unclear and re-asks.
- The `discarded` Outcome variant in DriverScreen is no longer set (the "App says" box shows the discard line); left in place.

## Review log
- Round 1: APPROVED (reviewer, Opus).
