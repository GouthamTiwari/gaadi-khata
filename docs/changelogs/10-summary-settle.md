# Task 10: Evening summary + settle trip
Agent: builder (Opus) | Branch: task/10-summary-settle | Date: 2026-11-29
## What changed
- `src/lib/summary.ts` (new, pure; no I/O, no clock, no DB). Builds "Aaj ka hisaab" in romanised Hindi or Telugu from trucks, today's entries and the ids of flagged entries.
  - Two forms from the same sentences. `display`: full plate and amounts as `₹18,300` (`formatInr`). `speech`: short truck number ("Truck 4521") and amounts in words from the parser's `amountToWords` ("atharah hazaar teen sau rupaye", "paddenimidi vela moodu vandalu rupayalu"). Category names come from the parser's `categoryLabel`, so the wording matches the driver read-back.
  - Per truck: total spend today, top spend category (ties go to schema order), and the flag count ("Ek entry check karni hai" / "Oka entry check cheyyali"). Trucks with no spend are grouped into one sentence. A total line is added when 2+ trucks spent. A "Koi entry check nahi karni" line is added when nothing is flagged.
  - Only **confirmed spends** count. Advances, freight and cancelled rows are left out. A cancelled row never counts as a flag.
  - **Word budget:** the spoken text stays at 60 words or fewer (`MAX_SPEECH_WORDS`). Busy trucks go most-spend first. Once the next truck would push the speech past 60 words, the rest become "Baaki N truck screen par dekhiye". The screen text drops the same trucks, so both forms say the same thing. The first truck is always said, even if it alone is long. With the 2 seed trucks this never cuts anything.
- `src/lib/settle.ts` (new, pure). `computeSettlement(money, freightAtCloseInr?)`, `dueFor`, `parseFreightInput` (digits with commas, spaces or ₹; empty = 0; no decimals, minus signs or words; cap ₹99,99,999 as a typo guard).
- **Settlement rule (integer rupees only):**
  - total advance = trip advance + `driver_advance` top-ups
  - spends = every confirmed spend (not advances, not freight)
  - **cash with driver = total advance − spends** (the same trip balance as repo/money.ts)
  - freight received = `freight_received` entries + freight typed in at close
  - trip earning = freight received − spends
  - **Due either way:** cash with driver > 0 → **driver returns** that amount to the owner. Cash with driver < 0 → **owner pays the driver** that amount (he paid from his own pocket). 0 → nothing due.
  - Freight is owner income (money.ts rule), so it never changes what is due.
  - **No double count:** the freight passed to `computeSettlement` *replaces* the stored close freight; it is never added on top. The panel's preview passes the typed value. A closed trip uses the stored value.
  - TASKS.md case: advance 10,000, spends 11,400, freight 45,000 → cash with driver −1,400 → owner pays driver ₹1,400; freight received 45,000; trip earning 33,600.
- `src/app/api/summary/route.ts` (new, `runtime = "nodejs"`). `GET /api/summary?lang=hi|te` (missing or empty → `hi`; anything else → 400 `invalid`). Returns `{ lang, display, speech, wordCount, trucks, speechHindi, since, serverTime }`.
  - Covers entries since midnight IST (`istDayStart`).
  - `speechHindi` (Telugu only): the Hindi speech text. tts.ts reads it as `hindiFallback` when the device has no Telugu voice.
  - Flags come from `ownerEntries` in owner-data.ts, which checks each entry against its whole trip. So a repeat toll is still caught when the first toll was before midnight.
  - **Flag count = today's flagged entries**, not the card badge (the badge counts the whole current trip).
- `src/app/api/settle/route.ts` (new, `runtime = "nodejs"`). `POST { tripId, freightInr }` → `closeTrip` → `{ totals, settlement }`.
  - Non-JSON body, a non-object, a missing or non-number field → 400.
  - Through RepoError: bad id or amount → 400, unknown trip → 404, second close → 409 `already_closed`.
  - Uses `errorResponse` from owner-data.ts. Closed trips stay read-only because repo already refuses inserts and cancels on them (409 `trip_closed`).
- `src/components/owner/SummaryButton.tsx` (new). A "🔊 Aaj ka hisaab / आज का हिसाब" button, a language toggle ("Hindi / हिंदी", "Telugu / తెలుగు", `aria-pressed`) and a Stop / रोकें button while speaking. It shows the display text (aria-live) and speaks the speech text.
  - Speech comes through `speak` and `cancelSpeech` from `src/lib/speech/tts.ts` (Task 07). They stay injectable as `speak`/`stop` props (`SpeakFn = (SpeakText, lang) => Promise<SpeakResult>`), so tests can fake them.
  - It passes `{ text: speech, hindiFallback: speechHindi }`. tts.ts picks the voice by language prefix. For Telugu with no `te` voice it reads the Hindi text with a Hindi voice (TECH_NOTES §6).
  - Notes after speaking:
    - Telugu fallback → tts.ts's `TELUGU_FALLBACK_NOTE` (English / Hindi).
    - No speech in the browser → `NO_TTS_NOTE`.
    - Speech error → "Voice did not play; please read the text".
  - **Timeout:** tts.ts caps its `onend` safety timeout at 30 s, which suits the short read-back. The summary can run about 30 s, so it passes `timeoutMs` = the same 90 ms-per-character rule, capped at 90 s instead.
- `src/components/owner/SettlePanel.tsx` (new). In each TruckCard footer.
  - **Open trip:** advance (with top-ups noted), spends, cash with driver, freight received, trip earning, and the due line in English + Hindi. These update live as the freight is typed.
  - The freight box takes whole rupees only; anything else shows an error and disables the button. "Settle trip / हिसाब बंद करें" leads to a confirm step ("Yes, close / हाँ, बंद करें" or "Back / वापस").
  - After closing it shows "Closed / बंद · Final settlement / आख़िरी हिसाब" with no inputs. It keeps the server's answer until the next poll brings the closed trip. A 409 shows "already closed" and refreshes.
- `src/components/owner/OwnerScreen.tsx`:
  - `<SummaryButton />` sits as a full-width block under the header, not inside the header's button row, because the summary text needs the width at 360 px.
  - `footer={<SettlePanel truck={t} onSettled={() => void refresh()} />}` fills the Task 09 slot.

## How to verify
- `npm ci`, then `npm run lint` (clean), `npm run typecheck` (clean), `npm test` (`Tests 506 passed (506)` after rebasing on main with Task 07), `npm run build` (compiled; `/api/summary` and `/api/settle` dynamic).
- Manual check, done: `next dev -p 3010` with `DATA_DIR` in a temp folder, in the desktop app's browser pane at 375 px wide. I inserted 3 confirmed rows straight into that SQLite file: diesel ₹11,400 / 200 L and toll ₹6,900 on 4521, and toll ₹850 on 7788.
  - Pressing "Aaj ka hisaab" (Hindi) showed "Aaj ka hisaab. Truck TS08 UA 4521 ne aaj ₹18,300 kharch kiye. Diesel ₹11,400. 1 entry check karni hai. Truck AP39 TB 7788 ne aaj ₹850 kharch kiye. Toll ₹850. Kul kharcha ₹19,150." `speechSynthesis.speaking` was true and Stop / रोकें appeared.
  - First pass, before the rebase: Telugu showed "Ivalti lekka. Truck TS08 UA 4521 ivala ₹18,300 kharchu chesindi. …".
  - After wiring tts.ts (re-checked on a fresh temp DATA_DIR):
    - Telugu showed the same Telugu text on screen. The utterance actually spoken was the **Hindi** text with lang `hi-IN` (captured by wrapping `speechSynthesis.speak`), because the pane has no `te` voice.
    - When it finished, the screen showed "Telugu voice not on this device, reading in Hindi / इस फ़ोन/ब्राउज़र में तेलुगु आवाज़ नहीं है, हिंदी में पढ़ रहे हैं".
    - Settle by curl → 200, then a second settle → 409.
  - Settle on 4521: typing `450.5` showed the error and disabled the button. `45,000` updated the preview (freight ₹45,000, earning ₹26,700, "Owner pays driver ₹8,300"). Settle → confirm text → Yes, close. The card then showed "Trip closed / ट्रिप बंद" and "Closed / बंद · Final settlement", with no inputs.
  - A second settle (curl) → 409 `already_closed`. Trip 99 → 404. Non-JSON body → 400.
  - Page `scrollWidth` 375 (no sideways scroll). No button or input under 48 px tall. No console errors.
  - I stopped the dev server afterwards; port 3010 is free.
- **Not checked by hand:** a real Telugu voice (try Edge or Android). The summary with entries confirmed by voice on `/driver` (rows were inserted directly).

## Tests
- `tests/summary.test.ts` (15 tests):
  - exact Hindi display and speech text for the seed + 2 entries (truck number, ₹18,300, flag count, no digits or ₹ in speech)
  - the Telugu variant: non-empty, different from Hindi, exact text
  - a total and plural flags, the "no flags" line, a day with no spends, no trucks
  - only confirmed spends counted, and a cancelled row is not a flag; top-category tie
  - 8 busy trucks stay within 60 words in both languages, with the "Baaki / Migata" line
  - `shortPlate`, `parseSummaryLang`
  - Route: seed + 2 real inserts (200 L diesel is flagged) → Hindi text has "TS08 UA 4521", "₹18,300" and "1 entry check karni hai"; Telugu differs; Telugu's `speechHindi` equals the Hindi speech and Hindi has none; an entry from before midnight IST is excluded; default `hi`; `lang=fr` → 400.
- `tests/settle.test.ts` (13 tests):
  - the TASKS.md case (full object), top-ups and the driver returning cash, freight entries + close freight with nothing due
  - no double count on a closed trip; fractional or negative freight refused; `dueFor`; `parseFreightInput` good and bad values
  - Repo: close → second close throws `already_closed`, an insert after close throws `trip_closed`, totals unchanged
  - Route: 200 with settlement, then 409 (first freight kept); 0 freight; 404; ten bad bodies → 400 with the trip still open
- Result after rebasing on main (Task 07 merged): `Test Files 15 passed (15)`, `Tests 506 passed (506)` (28 new: 15 summary + 13 settle).

## Out of scope / follow-ups
- The Telugu fallback note appears when speaking ends, not when it starts, because `speak()` only reports the voice plan when it resolves. Pressing Stop hides it.
- Freight entries are treated as paid to the owner (money.ts rule). If a driver collects freight in cash, he is holding the owner's money, and this rule does not add it to "due". It needs a rule change in money.ts/repo, not here.
- The summary reads at most 2000 of today's ledger rows (repo cap); fine for 1–10 trucks.
- After a trip closes there is no "open next trip" button; the card stays on the closed trip (out of scope; repo has no open-trip writer).
- Files outside the Task 10 list: none. owner-data.ts is only imported (`ownerEntries`, `errorResponse`), not changed. The parser's `numbers.ts` and `questions.ts` are imported read-only.

## Review log
- Round 1: APPROVED (reviewer, Opus).
