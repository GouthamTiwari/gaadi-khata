# Task 06: Understand API + entry cards
Agent: builder (Opus) | Branch: task/06-understand-cards | Date: 2026-11-27
## What changed
- `src/lib/ai/bedrock.ts`: optional Bedrock adapter.
  - `readBedrockConfig()` turns AI on only when `AI_PROVIDER` is `bedrock` (trimmed, any case) **and** `AWS_BEARER_TOKEN_BEDROCK` is a non-blank string. An empty or spaces-only token counts as unset (Docker Compose sets declared vars to `""`). `AWS_REGION` empty → `ap-south-1`; `AI_MODEL_ID` empty → `apac.amazon.nova-lite-v1:0`.
  - `converseText()` makes one plain `fetch` POST to `https://bedrock-runtime.<region>.amazonaws.com/model/<encoded id>/converse` with `Authorization: Bearer <token>`, `temperature: 0`, `maxTokens: 400`. An `AbortController` cuts it off at 5 s. It returns `output.message.content[0].text`.
  - Errors become an `AiError` with a short, fixed message: "AI took longer than 5 s", "AI service replied HTTP 403", "AI service could not be reached", "AI reply had no text". The error body and the original error object are never read into the message, so the token cannot leak through them.
- `src/lib/ai/validate.ts`: Ajv (`ajv/dist/2020`, `allowUnionTypes`) compiled from `seed/schema.json`, imported as JSON. `validateExtraction()` also rejects amounts that are not whole rupees (`isRupees` from `money.ts`). `extractJson()` takes the outermost `{…}`, so a reply wrapped in ```` ```json ```` fences or with a chatty sentence still parses.
- `src/lib/ai/index.ts`: `understand(text, lang)` returns the parser's `ParseResult` plus `{ source: 'parser' | 'ai', aiNote? }`, and `aiEnabled()`.
  - The parser always runs. With no key the parser result is returned as is and there is no network call.
  - **The AI is asked only when the parser says `expense`.** Then the parser has heard every amount, so each AI amount can be cross-checked. Noise and gibberish (`unrecognised`) never reach the AI and stay "Awaaz saaf nahi aayi, phir se boliye" (PROJECT_CONTEXT §4). Dialogue intents (yes/no, correction, cancel, no expense, empty) always come from the parser. So do the parser's own questions (missing amount, two amounts, personal or trip, missing category). The AI therefore cannot invent an amount the parser could not hear, and cannot overrule "personal or trip".
  - Before validation, `pickSchemaFields()` (in `validate.ts`) keeps only the keys `seed/schema.json` defines, at the top level and per entry. A harmless extra key from the model, such as `confidence`, is dropped instead of forcing a fallback. Nothing is filled in or converted, so a missing or wrong-typed field still fails Ajv.
  - The system prompt is JSON-only. It includes the full schema and short rules (whole rupees, `unknown` payment when not said, `[]` when there is no spend, never guess an amount). The transcript goes in the user message.
  - The AI's own `needs_clarification` is ignored; the parser decides when to ask.
  - **Cross-check when the parser said `expense`:**
    - The AI found a different number of entries → the parser result is used, with `aiNote`.
    - Entries are paired by amount + category, then by amount, then by order.
    - Any amount differs → `clarify` / `two_amounts`. `options` holds both amounts, sorted. The `question` comes from the parser's `askWhichAmount` (in Hindi or Telugu). `target` is `{ category }`. The unsure entry is left out of `entries`, exactly like the parser's own two_amounts result. Other entries stay.
    - All amounts agree → the parser's values are kept, with source `ai`. A field only the AI heard (parser `null` / `unknown`) is filled in at confidence 0.6, which shows amber. A field where both heard different things keeps the parser value and is marked amber.
  - Any AI failure (timeout, HTTP error, network, not JSON, schema fail) → parser result plus `aiNote` (for example "AI took longer than 5 s; using built-in parser"). One `console.warn` line is logged with no transcript and no token.
- `src/app/api/understand/route.ts`: `POST { text, lang }`, `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`.
  - Body not JSON, not an object, `text` not a string, or `text` longer than 2000 characters → 400 `{ error }`.
  - An unknown or missing `lang` falls back to `hi` instead of a 400.
  - A last try/catch falls back to `parse()` and then to an `unrecognised` result, so odd text never gives a 500.
  - Nothing is saved.
- `src/app/api/config/route.ts`: `GET` → `{ aiEnabled }` and nothing else. It has `force-dynamic`, so the answer is read at request time, not frozen at build time. A Docker image built without keys would otherwise report "off" forever. The build output shows `ƒ /api/config`.
- `src/components/driver/EntryCard.tsx`: `EntryCard` and `EntryCardList` (one card per entry, "1/2" badge, `aria-label="Entry 1 of 2: Diesel / डीज़ल, ₹11,400"`).
  - Each card shows the category emoji + English/Hindi label, the amount with `formatInr`, quantity ("120 litre / लीटर"), place, payment mode label ("UPI / यूपीआई", "Not said / नहीं बताया"), and vehicle / paid-to when present.
  - A field with confidence < 0.7 (`LOW_CONFIDENCE`, `isLowConfidence`) gets an amber background and ring plus a text badge "⚠ Check / जाँचें". So the warning is not colour only, and screen readers read it.
  - `CATEGORY_DISPLAY` and `PAYMENT_LABELS` are exported for Tasks 07 and 09.
- `src/components/driver/DriverScreen.tsx`:
  - `onTranscript` still shows "You said" and the clip, and now also POSTs to `/api/understand`. Any older in-flight request is aborted, so an old answer never replaces a new one.
  - New state: `understanding` (`loading | done(result) | error`) and `aiEnabled` (from `/api/config` on mount). The request controller sits in the existing `session` ref and is aborted on unmount.
  - New `UnderstandingPanel`:
    - expense → "Check these / ये देखिए" + "Not saved yet / अभी सेव नहीं हुआ" + cards
    - clarify / cancel → "App asks / ऐप पूछ रहा है" + the parser's `question` (+ "Options / विकल्प: ₹12,000 · ₹12,500" as plain text; the chips come in Task 08)
    - empty / unrecognised / no_expense → the parser's fixed `reply()`
    - correction → "Correction heard / सुधार सुना: Amount / रकम → ₹11,000"
    - yes/no → "Abhi confirm karne ke liye kuch nahi hai"
    - a source line (built-in parser or "AI, checked by built-in parser") and `aiNote` if any
  - Banner while `aiEnabled === false`: "AI key not set, using built-in parser / AI key nahi hai, built-in parser chal raha hai".
  - The local `formatRupees` is replaced with `formatInr`, as the Task 05 changelog asked. A negative balance now shows as "-₹1,400" (ASCII hyphen) instead of "−₹1,400".
  - No TTS, nothing saved.
- `tests/understand.test.ts`: see Tests.

## How to verify
- `npm ci`, then `npm run lint` (clean), `npm run typecheck` (clean), `npm test`, `npm run build` (passes; `/api/config` and `/api/understand` are `ƒ` dynamic, `/driver` still static).
- Manual (done): `DATA_DIR=<temp> npx next dev -p 3006` with **no `.env`** and no AI vars in the shell. I opened `http://localhost:3006/driver` in the desktop app's browser pane (Chrome).
  - The banner "AI key not set, using built-in parser / AI key nahi hai, built-in parser chal raha hai" is visible under the header.
  - Type instead → typed pc001 "Nagpur cross kiya, 120 litre diesel bhara 11,400 diya UPI se" → Enter. Result: **one card ⛽ Diesel / डीज़ल, ₹11,400, Quantity 120 litre / लीटर, Place Nagpur, Paid by UPI / यूपीआई**, no amber, "Understood by built-in parser".
  - At 360 × 780:
    - "chai pani 60, khana 220" → two Food cards (1/2, 2/2) with "Not said" payment
    - "diesel 12000 ya 12500 yaad nahi" → "Baarah hazaar ya saadhe baarah hazaar?" + "₹12,000 · ₹12,500"
    - "fastag se 850 kata, Kamareddy toll pe" → Toll card with category and place amber, each with a "⚠ Check / जाँचें" badge
    - "aaj kuch kharcha nahi hua" → "Theek hai, koi entry nahi"
    - "nahi, 11,000 tha" → "Correction heard … ₹11,000"
    - `scrollWidth` is 360 (no sideways scroll), and there were no console errors
  - `curl` checks: `/api/config` → `{"aiEnabled":false}`; a non-JSON POST → 400.
  - I stopped the dev server afterwards (port 3006 is free). Port 3000 (Docker) was not touched.
- **Not checked by hand:** a real Bedrock call. I have no key, and tests must not use the network. The AI path is covered only by mocked `fetch` tests. Goutham should try it once with a real key:
  1. Set `AI_PROVIDER=bedrock` and `AWS_BEARER_TOKEN_BEDROCK=<key>` in `.env`.
  2. Restart, then type pc001. Expected: the banner is gone and the source line says "Understood by AI, checked by built-in parser".
  3. If the source line says built-in parser instead, read the `aiNote` (for example HTTP 400 for a wrong model ID; see TECH_NOTES §8 on confirming the `apac.` profile ID).

## Tests
- Added `tests/understand.test.ts` (43 tests after round 2), with `fetch` stubbed by `vi.stubGlobal` in every test (it rejects unless a test gives it a reply). All four AI env vars are stubbed to undefined before each test, so a key on the machine can never cause a real call.
  - **Config:** AI is off with no env, off with an empty-string token (including `/api/config` → `{aiEnabled:false}`), off with a spaces-only token, off with an empty or other `AI_PROVIDER`. It is on with bedrock + token, and the default region/model and the overrides are used.
  - **Parser path:** env empty → parser result and no fetch call. Empty-string token → no fetch call. The result equals `parse()` plus `source`.
  - **AI path:**
    - The request shape: URL, Bearer header, JSON-only system prompt containing the schema, transcript in the user message, `temperature 0`, a signal, token not in the body.
    - A valid agreeing reply → validated result, source `ai`, confidence unchanged.
    - A fenced reply is accepted.
    - A field only the AI heard is filled in amber.
    - A disagreeing category or payment keeps the parser value, amber.
    - Multi-entry replies are paired out of order.
    - **Amount mismatch → clarify `two_amounts` with options [11400, 14000] and a question.**
    - A mismatch in one of two entries keeps the other entry (Telugu question).
    - Entry count mismatch → parser + note.
    - Unrecognised text ("gaadi mein daal diya pura tank", "gaadi theek chal rahi hai", "asdf qwer") with the key on → `unrecognised`, no entries, source `parser`, and no fetch call.
    - Ten dialogue/clarify utterances never reach the AI.
    - An extra key per entry (`confidence`, `notes`) and at the top level is dropped; the reply is still validated and used (source `ai`, entry has exactly the schema keys).
  - **Fallbacks:**
    - **Invalid JSON → parser.**
    - Schema failures (unknown category, missing field even with an extra key present, wrong-typed quantity, 11400.5, missing top-level keys, a string instead of an entry object) → parser.
    - HTTP 403 → parser, and the note has only the status.
    - Network reject or throw → parser.
    - A reply with no text → parser.
    - **Timeout:** with fake timers, nothing at 4,999 ms, then parser + "AI took longer than 5 s" at 5,000 ms.
    - One warn line, without the token.
  - **Route:**
    - pc001 → one diesel ₹11,400 / 120 litre / Nagpur / UPI entry
    - **400 on bad input** (11 bodies: not JSON, empty, null, array, bare string, `{}`, no text, number, null, array text, 2001 chars)
    - exactly 2000 chars → 200
    - odd text (emoji, control and zero-width characters, Arabic, Telugu script, 1750 chars of "diesel", `<script>`) with an unknown lang → 200
    - `lang: "te"` gives the Telugu question
    - AI down → 200 from the parser
    - **the token never appears in any response body** (success, mismatch, non-JSON reply containing the token, schema-invalid reply containing the token, a 401 body echoing the token, a rejected fetch whose error contains the token, 400 bodies, `/api/config`) or in the warn logs
  - **validate:** accept and reject cases; `pickSchemaFields` keeps exactly the schema's keys (checked against `seed/schema.json` itself), fills nothing in and passes non-objects through; `extractJson` with fences, chatter and broken JSON.
  - **EntryCard** (rendered with `react-dom/server`, no jsdom needed):
    - every category and payment mode has an icon and an English + Hindi label
    - pc001 card text
    - fields under 0.7 get a "Check / जाँचें" text marker (0.7 itself is not low)
    - two entries → two `<article>` cards
- Result (round 1): `Tests 405 passed (405)`. After round 2: `npm test` → `Test Files 9 passed (9)`, `Tests 407 passed (407)` (43 in `tests/understand.test.ts`). Lint and typecheck are clean, and `npm run build` succeeds.

## Out of scope / follow-ups
- **Lost detail on AI amount mismatch:** like the parser's own two_amounts result, the unsure entry is not in `entries`, and `target` holds only the category. Its litres, place and payment are dropped from the result. Task 08 can re-parse the original transcript, or rebuild the entry from `target` + the chosen amount. If Task 08 wants the full entry kept, that needs a small agreed contract addition (for example a response-only `pendingEntry`).
- AI is used only for parser `expense` results, not for `unrecognised` or `clarify` (missing amount or category). This is deliberate, so it never guesses an amount or overrules "personal". It also means the AI cannot rescue an utterance the parser could not read at all, or one where the parser found a category but missed a spoken amount.
- The prompt and the Nova Lite reply format have not been tried against the real service (no key here). Extra keys are now dropped, but a reply with a missing or wrong-typed field still falls back with "did not match the schema". Watch for that note on the first real run.
- `UnderstandingPanel` renders the spoken line with the current language chip. If the chip changes while a result is on screen, the fixed reply text switches language. This is harmless, and Task 07 may store `lang` with the result.
- "Options / विकल्प" is plain text; tappable chips are Task 08 (`ChoiceChips.tsx`). Read-back and confirm are Task 07. No TTS was added.
- `DriverScreen.tsx` imports `reply` from `@/lib/parser/questions` (a pure module, so a few KB of question tables go into the client bundle). This is a read-only use; no parser file was edited.

## Review log
- Round 1: FIXES (3 items: AI on unrecognised text, test, changelog)
- Round 2:
  - `src/lib/ai/index.ts`: only a parser `expense` goes to the AI. `AI_INTENTS`, the `unrecognised` branch in `crossCheck` and `aiOnlyConfidence` are removed.
  - `tests/understand.test.ts`: the "AI entries used on unrecognised" test is replaced by a test that "gaadi mein daal diya pura tank" and "gaadi theek chal rahi hai" stay `unrecognised` / no entries / source `parser` with no fetch call. The "asdf qwer" test now also asserts no fetch call.
  - Orchestrator request: `pickSchemaFields()` drops keys the schema does not define before Ajv. Two new tests (extra keys still validated and used; pick keeps exactly the schema keys). The schema-failure test was updated: missing field + extra key, wrong-typed quantity, non-object entry.
  - Changelog lines on unrecognised + AI corrected.
  - Lint, typecheck, `npm test` (407 passed) and `npm run build` pass.
- Reviewer round 2: APPROVED (reviewer, Opus).
