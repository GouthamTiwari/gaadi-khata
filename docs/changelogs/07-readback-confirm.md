# Task 07: Read-back + confirm loop
Agent: builder (Opus) | Branch: task/07-readback-confirm | Date: 2026-11-27
## What changed
- `src/lib/readback.ts` (new, pure): entries → one read-back sentence ending in the confirm question.
  - Per entry it says: category word (the parser's own `categoryLabel`: "Diesel", "Khana", "Bhojanam"), the amount in words (the parser's `amountToWords`, e.g. "gyarah hazaar chaar sau rupaye" / "padakondu vela naalugu vandalu rupayalu"), the payment mode, and the place. These are the fields the card shows. Payment is left out when it is `unknown`, because the card then says "Not said". Litres, vehicle and paid-to are not spoken.
  - pc001 → "Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur. Theek hai?" (the line from PROJECT_CONTEXT §3).
  - Several entries → one sentence: "Do entry: Khana, saath rupaye; Khana, do sau bees rupaye. Theek hai?". Telugu: "Rendu entries: … Sare na?" ("Sare" is a yes-word the parser already knows).
  - `buildReask()` for the one re-ask: "Haan ya nahi boliye. <read-back>" / "Avunu leka kaadu cheppandi. <read-back>".
  - English (`en`) drivers hear the Hindi read-back, like the parser's questions.
- `src/lib/speech/tts.ts` (new, SSR-safe; browser objects come in through `TtsEnv` so tests fake them):
  - `planVoice(voices, lang)` picks a voice by `voice.lang` prefix, never by name. It prefers `-IN` voices, then local ones, then the default. For `te` it uses a Telugu voice if there is one. Otherwise it uses Hindi and sets `teluguFallback` (TECH_NOTES §6).
  - `loadVoices()` waits up to 1.5 s for `voiceschanged` when `getVoices()` is still empty.
  - `speak(text, lang)` returns a promise and never rejects. It cancels any speech already playing. It resolves with `spoken | error | timeout | unsupported | cancelled`. A safety timeout (2.5 s + 90 ms per character, max 30 s) covers browsers that never fire `onend`. An older `speak()` settles as `cancelled` when a newer `speak()` or `cancelSpeech()` happens.
  - `playChime()`: a short two-note WebAudio beep for "saved". No new file, no package.
  - Bilingual notes: `TELUGU_FALLBACK_NOTE` ("Telugu voice not on this device, reading in Hindi" + Hindi + Telugu script) and `NO_TTS_NOTE`.
- `src/components/driver/ConfirmBar.tsx` (new):
  - Shows the read-back text exactly as it is spoken. On the Telugu fallback it also shows the Telugu text and the note.
  - Shows the step: reading back, listening for haan/nahi, waiting for a tap, saving, or not saved.
  - Shows the last unclear reply and any save error.
  - Two big buttons, "✓ Haan / Yes, save / हाँ, सेव करें" and "✗ Nahi / No, discard / नहीं, हटाएँ". They measure 140 × 91 px at 360 px wide.
- `src/components/driver/DriverScreen.tsx`:
  - **Real driver data.** A truck picker ("Choose truck / ट्रक चुनें", 48 px high) is filled from `/api/trucks`. It defaults to TS08 UA 4521 (Raju) and remembers the choice in `localStorage` (`gaadi-khata.driver.truckId`, read and written inside try/catch). The header comes from `GET /api/driver/<id>` (plate, driver, balance with `formatInr`). The sample header and its "Sample numbers" line are gone. The picker is locked while listening and while cards wait for yes/no.
  - **Language default.** The chip follows the driver's language from the DB (Raju → తెలుగు, Suresh → हिंदी) until the driver taps a chip. It is worked out from state, with no effect. The `header` prop was removed, since no caller used it.
  - **Flow after `/api/understand`.** If the result is an `expense` with entries and no clarification, a review starts:
    1. Voices are loaded and the voice plan decided first, so the screen shows exactly the sentence that is spoken.
    2. The read-back is spoken, then the app listens once for the reply.
    3. The listening reuses `startVoiceCapture` with an empty recorder env, so the yes/no reply is not kept as a clip. It stops as soon as the live text parses as `confirm_yes`/`confirm_no` (the parser intents), and after 7 s at most.
  - **On yes (spoken, typed "haan", or ✓):** POST multipart to `/api/entries` with entries, transcript, truckId, tripId and the clip if it is `audio/*` and ≤ 2 MB. Then the chime plays, the "✓ Saved / सेव हो गया" box shows the new balance, the header balance updates at once and is re-read from the server, and the mic is ready again.
  - **On no (spoken, typed "nahi", or ✗):** nothing is sent. The box says "✗ Not saved, mic is ready".
  - **On any other reply** (a new spend, a correction, noise), or a noisy reply: it counts as "not confirmed". The cards stay, the reply is shown, and the app re-asks **once** by speaking `buildReask` and listening again. After that it waits for the buttons. Silence or a mic error simply leaves the buttons. A mic-permission error shows the existing notice.
  - **While reviewing,** the mic button and the typing box answer the read-back instead of starting a new spend.
  - **Save failure:** 409 → "Trip is closed, cannot save". A network or other error → retry message. The cards and buttons stay.
  - If the trip is closed, no review starts and the cards say "Trip closed, cannot save".
  - Each capture gets a sequence number, so the late `aborted` result of a dropped session cannot reset a newer one. Speech is cancelled on unmount, on ✓/✗ and when the mic is pressed.
- `src/app/api/entries/route.ts` (new): `POST` multipart (`runtime = 'nodejs'`). Everything is checked **before anything is written**:
  - the body size (Content-Length over 2 MB + 64 KB → 413)
  - the ids (positive whole numbers → else 400)
  - the transcript (text, ≤ 2000 characters)
  - the entries: a non-empty JSON array, ≤ 20 items, validated with the Task 06 Ajv validator against `seed/schema.json` plus whole rupees. Extra keys are rejected here, not stripped.
  - the trip: it exists (404), belongs to the truck (400) and is open (409 `trip_closed`)
  - the clip: not empty (400), ≤ 2 MB (413), and an accepted audio type (415). A text field named `audio` → 400.

  Then the clip is written to `${DATA_DIR}/audio/<uuid>.<ext>` and all entries are inserted in one transaction with `insertConfirmedEntries`. If the insert fails, the clip file is removed. It returns 201 with `{ entries (with audio_url, no audio_path), audioSaved, balanceInr, balanceText }`.
- `src/app/api/driver/[truckId]/route.ts` (new): `GET` returns `{ truck, driver {name, lang}, trip, balanceInr, balanceText }`. Junk id → 400, unknown truck → 404.
- `src/app/api/audio/[id]/route.ts` (new): `GET /api/audio/<entryId>` sends the clip with the right `Content-Type`, plus `nosniff` and `Cache-Control: private`. Only the entry id comes from the URL; the file path always comes from the DB and is checked again. It returns 404 for a junk id, an unknown entry, an entry with no clip, a missing file, or a stored path outside `${DATA_DIR}/audio`.
- **Extra file, not in the Task 07 list:** `src/lib/audio-store.ts` (server only).
  - What it holds: `MAX_AUDIO_BYTES` (2 MB), `checkClip`, the type ↔ extension maps, `resolveClipPath`, `saveClip` and `removeClip`.
  - Accepted types: webm, ogg, mp4/m4a, aac, mp3 and wav. A Safari `audio/mp4` clip is stored as `.m4a` and served as `audio/mp4`.
  - `resolveClipPath` uses repo's `isSafeAudioPath`, requires the `audio/` prefix, and checks that the resolved path stays inside the audio folder.
  - Why a separate file: Next route files may only export HTTP handlers, and two routes need these helpers.
- **Reused, not edited:** `errorResponse` and `audioUrlFor` from `src/lib/owner-data.ts`, and `validateExtraction` from `src/lib/ai/validate.ts`. Frozen files (`types.ts`, `db.ts`, `repo.ts`, `parser/**`, `ai/**`, `package*.json`) are untouched.
- Chime: a WebAudio beep in `tts.ts`, so `public/chime.mp3` is not added.

## How to verify
- `npm ci`, then `npm run lint` (clean), `npm run typecheck` (clean), `npm test` (`Tests 465 passed (465)`), `npm run build` ("Compiled successfully"). `/api/entries`, `/api/driver/[truckId]` and `/api/audio/[id]` are dynamic and `/driver` is still static.
- **Manual checks I did.** I ran `npx next dev -p 3007` with `DATA_DIR` in a temp folder, no `.env` and no AI vars, in the desktop app's browser pane (Chrome). The pane blocks the mic, and its only voices are English (no `hi-IN` or `te-IN`). I wrapped `speechSynthesis.speak` to log what was spoken.
  - **First load:** the picker shows "TS08 UA 4521 · Raju", the header shows Raju and ₹10,000, and the **తెలుగు chip is selected** (from the DB).
  - **Typed pc001 → Enter:** the diesel card shows ₹11,400 / 120 litre / Nagpur / UPI. The screen shows "Diesel, gyarah hazaar chaar sau rupaye, UPI, Nagpur. Theek hai?" plus the Telugu line and the **Telugu fallback note** (no Telugu voice here). `speak()` was called once with exactly that Hindi text and `lang=hi-IN`. Then the auto-listen tried the mic, the pane blocked it, and the bar moved to "Tap ✓ or ✗…".
  - **✓:** POST returned 201, the "✓ Saved" box showed "New balance -₹1,400", and the header went from **₹10,000 to -₹1,400 (a drop of 11,400)**. `/owner` showed the diesel row and "Trip balance -₹1,400".
  - **Typed "toll 850 fastag se kata" → read-back "Toll, saadhe aath sau rupaye, FASTag. Theek hai?" → ✗:** "✗ Not saved, mic is ready". No POST was made, `/api/driver/1` was still -1,400, and the ledger still had 1 row.
  - **Typed "chai pani 60, khana 220":** read-back "Do entry: Khana, saath rupaye; Khana, do sau bees rupaye. Theek hai?".
    - Then I typed "parking 100 diya" (not yes/no). The cards stayed, "Not a clear haan / nahi: 'parking 100 diya'" appeared, and the re-ask "Haan ya nahi boliye. Do entry: …" was spoken.
    - Then I typed "haan". "✓ Saved (2 entries)" appeared and the balance became -₹1,680.
  - **Owner within 5 s, with audio:** with `/owner` visible, I made a real 16 KB `audio/webm;codecs=opus` clip in the page (oscillator → MediaRecorder) and posted it as Suresh's ₹150 parking through the same multipart API. The row appeared on `/owner` after **3.3 s**.
    - ▶ played it: the button turned to ■ and there was no "Clip not available".
    - `/api/audio/4` → 200 `audio/webm`. `/api/audio/1` (no clip) → 404. `/api/audio/..%2F..%2Fgaadi-khata.sqlite` → 404.
  - **360 × 780 with the confirm bar open:** `scrollWidth` is 360. ✓/✗ are 140 × 91 px and the picker is 328 × 48 px (disabled during review).
  - **Picker memory:** I chose "AP39 TB 7788 · Suresh" and reloaded. The page came back on Suresh / ₹9,850 with the **हिंदी chip** selected, and `localStorage` held "2". I removed that key afterwards.
  - I stopped the dev server (port 3007 is free). The Docker container on port 3000 was not touched.
- **Real-voice checks for Goutham** (I cannot speak, and the pane has no mic or Indian voices):
  1. **Chrome desktop, Hindi:** pick Suresh, hold the mic and say pc001. Expected: the read-back is heard in the Hindi voice, the red "Hearing your answer" box opens on its own, and saying "haan" saves with a chime. The balance drops by 11,400.
  2. Same, but say **"nahi"**. Expected: nothing saved, and the balance is unchanged.
  3. Same, but answer **"toll 850"**. Expected: the app re-asks once ("Haan ya nahi boliye…"). If you then stay silent, ✓/✗ wait.
  4. **Raju (Telugu chip) in Chrome on Windows:** you should hear the Hindi read-back with the "Telugu voice not on this device" note. **In Edge:** you should hear a Telugu voice reading romanised Telugu. Check whether it sounds understandable (see follow-ups). Answer "avunu" or "sare".
  5. After a voice save, open `/owner` and press ▶ on the new row. Expected: your own voice plays.
  6. Check that the read-back is not picked up by the mic as the reply. Listening starts only after `onend`, but on some speakers there may be an echo.

## Tests
- `tests/readback.test.ts` (16 tests):
  - 11400 → "gyarah hazaar chaar sau"; 12500 in Hindi and Telugu
  - every amount phrase parses back to the same number with the parser
  - the exact pc001 sentence in Hindi and Telugu; payment and place left out when absent; every payment mode has a word
  - **two entries → one read-back listing both, with one question**; mixed spends keep their order; Telugu list
  - empty → ""; `en` → Hindi; the re-ask text
  - the expected answers ("haan", "theek hai", "sare", "avunu", "nahi", "kaadu", "vaddu"…) parse as `confirm_yes`/`confirm_no`, and a spend does not
- `tests/tts.test.ts` (16 tests, extra file, fake `speechSynthesis`):
  - voice choice by prefix, including the `-IN` and local preference
  - Telugu voice present → Telugu; missing → Hindi + fallback flag
  - SSR (no window): unsupported and no throw; missing synth → unsupported
  - `voiceschanged` wait and its timeout
  - speak with the chosen voice; the Hindi fallback text is used
  - **cancel-before-speak** (the older call settles as `cancelled`)
  - **safety timeout when onend never fires** (fake timers: nothing at 2,999 ms, `timeout` at 3,000 ms)
  - error and throw resolve and never reject; `cancelSpeech()`
- `tests/entries-api.test.ts` (26 tests; temp `DATA_DIR` per test with `closeDb()` before and after; calls the route handlers directly):
  - **POST with no audio saves `audio_path = null`** and returns balance -1400; the driver route balance drops by exactly 11,400
  - multi-entry save
  - with a clip: the file is at `audio/<uuid>.webm`, the stored path is relative, the owner ledger row has `audio_url`, and `/api/audio/<id>` returns the same bytes as `audio/webm`
  - one shared clip per utterance (ogg); mp4 stored as `.m4a` and served as `audio/mp4`
  - **a non-integer amount → 400**; 0 / negative / string / null amounts → 400
  - **nothing is written for a request without entries** (missing, `[]`, an object, bad JSON). Every reject test also checks: 0 rows, no clip files, balance still 10,000
  - one bad entry rejects all (bad category or mode, an extra key, a missing field, a string quantity); more than 20 entries → 400
  - bad, unknown or mismatched ids; missing or too-long transcript
  - **closed trip → 409**, even with a clip; a JSON body → 400
  - clip over 2 MB → 413, `text/html` / `video/webm` / no type → 415, empty clip or a text field → 400, Content-Length over the cap → 413, exactly 2 MB accepted
  - audio route: **404** for no clip, an unknown entry or junk ids; 404 when the file is missing; **traversal ids** (`../gaadi-khata.sqlite`, encoded `..%2F`, `%2e%2e`) → 404
  - **paths outside `DATA_DIR/audio` planted in the DB** (`secret.webm`, `other/x.webm`, `audio/../secret.webm`, `/etc/passwd`, `C:/Windows/win.ini`, `audio/x.txt`) → 404, and the secret is never returned
  - `resolveClipPath` unit cases
  - driver route: both seed drivers with their language, 404 and 400, closed trip shown as closed
- Result: `npm test` → `Test Files 12 passed (12)`, `Tests 465 passed (465)` (58 new + 407 existing).

## Out of scope / follow-ups
- **Task 08:** a spend, correction or cancel said while the cards wait is only "not confirmed" (re-ask once). It does not edit or replace the cards. Clarify results (missing amount, two amounts…) still show the question without read-back.
- **Early stop on a settled yes/no (after round 2):** listening stops 0.7 s after a FINAL result that is a clear yes/no with nothing still being guessed. A reply with a pause longer than Chrome's final-result gap ("nahi … 11,000 tha") can still end at "nahi". That discards the cards and is safe (nothing is saved). Task 08's correction flow may want a longer settle time.
- **Telugu read-back is romanised Latin text.** A Telugu voice (Edge "Shruti", Android) may read "padakondu vela" with odd pronunciation. If Goutham's check 4 sounds bad, add Telugu-script output for `te` voices. The parser's questions have the same issue (noted in the 04 changelog).
- **No Hindi voice on a device:** `langCode` stays `hi-IN` with `voice = null`, so the browser picks its default voice. In the test pane that was an English voice. There is no note for this case, only for the missing Telugu voice.
- **Messages are still not spoken:** silence, noise and other errors are shown, not spoken. `VOICE_NOTICES[].say` and `speak()` are ready for Task 08.
- **Truck list:** it comes from the owner endpoint `/api/trucks`, which also computes flags. That is fine for 2 trucks. A slimmer `GET /api/driver` list could replace it later.
- **The "Saved" box has no clip check:** after a voice save it says "audio clip not saved on this device" only when a clip existed and the server did not store it. Android (no clip) shows the existing line on the "You said" card.
- **`/api/audio` sends the whole file** (clips ≤ 2 MB) without Range support. Chrome plays it. Safari, which likes Range requests, is not verified.
- Clip files whose entries are later reset by Task 11's `resetDemoData()` must be deleted by that route (it returns `audioPaths`). `/api/audio` already returns 404 for a missing file.

## Review log
- Round 1: FIXES (2 items: interim yes/no decision, stale review on new utterance)
- Round 2:
  - **Fix 1 (yes/no is decided on the final reply).**
    - New pure `src/lib/confirm-flow.ts`:
      - `decideReply`: the parser intent of the WHOLE reply
      - `canStopEarly`: true only when the settled (final) text is a clear yes/no and no interim text is pending
      - `finalReplyText`: judges the longest text heard, so a stop mid-sentence ("sari" + interim "kaadu") is judged as "sari kaadu"
      - `canSaveReview`
    - `DriverScreen.tsx` no longer stops on interim text. On a settled yes/no it waits 0.7 s (`CONFIRM_SETTLE_MS`) and is re-armed by any new result, so a word said straight after still counts. The 7 s cap stays.
    - **`src/lib/speech/stt.ts` (reviewed in Task 05) got one minimal, additive change:** an optional `onHeard(heard)` callback in `VoiceCaptureOptions`, called in `onresult` with the existing `HeardText` (final vs interim). Without it the screen only sees the joined live text and cannot tell final text from interim. Nothing else in stt.ts changed and its 50 tests still pass.
  - **Fix 2 (a review never outlives its cards).**
    - `onTranscript` first closes any open review: `cancelSpeech()`, drop a running confirm capture, bump `reviewSeq` (so a review still being prepared is dropped too), and `setReview(null)`.
    - `listenForReply` sets the step to "waiting", never "listening", when a capture is already running.
    - The mic is disabled while `/api/understand` is loading. It sits in a `<fieldset disabled>`, and `startListening` also refuses while a request is in flight. The Type-instead Send is disabled then as well.
    - ✓ / ✗ and spoken replies carry the review id. `confirm(id)` and `discard(id)` act only when `canSaveReview(current, id)` holds, so a stale tap is dropped and a second save cannot start while one is running.
  - **Tests:** new `tests/confirm-flow.test.ts` (13 tests):
    - "sari kaadu", "theek nahi hai", "sahi nahi hai", "avunu kaadu" and "haan nahi nahi" are not yes
    - interim "sari" → keep listening; settled "sari" + interim "kaadu" → keep listening; final "haan" → yes; final "nahi" → no
    - `finalReplyText("sari", "sari kaadu")` is not yes
    - stale review id / null / saving → no save
  - **Checks:** lint and typecheck clean; `npm test` → `Test Files 13 passed (13)`, `Tests 478 passed (478)`; `npm run build` compiles.
  - **Manual (port 3007, temp DATA_DIR, Chrome pane):**
    - Typed pc001 → read-back → real click on ✓ → 201, header ₹10,000 → -₹1,400. Typed toll → ✗ → nothing posted, API balance still -1,400.
    - With a fake recogniser injected, on "parking 100 diya":
      - interim "sari": no stop, still listening after 1.2 s
      - final "sari kaadu": no stop; the 7 s cap ended it, it was judged "other", the app re-asked, and nothing was posted
      - final "nahi" after the re-ask: "✗ Not saved"
    - With `/api/understand` delayed 1.5 s: the mic matched `:disabled` and Send was disabled while "Understanding…" showed. A pointerdown + click on the mic started no capture. After loading, the read-back appeared and the mic was enabled again.
    - `/owner` showed only the confirmed diesel row.
    - The dev server is stopped. A stale `.next` from `npm run build` made the dev server reload-loop on first start; deleting `.next` (git-ignored) fixed it.
- Reviewer round 2: APPROVED (reviewer, Opus). 'sari kaadu' and stale-review reproductions no longer save.
