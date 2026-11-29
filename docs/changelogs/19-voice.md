# Task 19: Voice (native-script speech + optional ElevenLabs)
Agent: builder (Opus) | Branch: task/19-voice | Date: 2026-11-29

## What changed
- `src/lib/voice/*` (new): spoken text in all ten app languages, written in each language's own script. `readbackSpeech`, `questionSpeech` (missing amount, two amounts, missing category, personal or trip, duplicate, cancel confirm, uncertain field, yes/no, no expense, silence, noise, saved, discarded), `summarySpeech`, `speakPlate`. Hindi and Telugu say amounts as words ("ग्यारह हज़ार चार सौ रुपये"); the other eight use Indian-grouped digits plus the rupee word ("11,400 টাকা"). Vehicle numbers are spelled letter by letter and digit by digit ("टी एस, शून्य आठ, यू ए, चार पाँच दो एक"), never "four thousand…". Tamil keeps Latin capitals for plate letters because Tamil script writes B/P and D/T the same way.
- `src/lib/readback.ts`: the read-back now speaks the native script (`buildReadback(entries, "hi")` → "डीज़ल, ग्यारह हज़ार चार सौ रुपये, यूपीआई, नागपुर। ठीक है?"). English gets English. `ReadbackLang` stays `"hi" | "te"` so the Task 08 dialogue type-checks unchanged.
- `src/lib/summary.ts`: the summary text (screen and voice) comes from the per-language templates. The voice spells the truck number digit by digit. `parseSummaryLang` accepts all ten codes.
- `src/lib/speech/tts.ts`: browser voices are ranked by name first ("Natural", "Online", "Neural", "Google" and similar), then exact locale (hi-IN), then any India region. The old offline Windows voices (e.g. "Microsoft Kalpana") sounded robotic, so they now come last. Every app language asks for its own BCP-47 voice. If the device has none, `plan.noVoice` is set and `NO_VOICE_NOTE[lang]` gives a short note in that language. The Telugu → Hindi fallback, the promise-based `speak()`, `cancelSpeech()` and SSR safety stay as they were. One guard keeps the current driver screen working: Lang "en" with Devanagari text still uses a Hindi voice.
- `src/lib/speech/natural.ts` (new): `speakNatural(text, lang)` uses `/api/tts` when `/api/config` says `ttsProvider: "elevenlabs"`. Long text is split into chunks of up to 400 characters. Any error (404/502/504, network failure, audio that will not play) falls back to the browser voice. `cancelSpeech()` also stops the MP3.
- `src/lib/speech/stt.ts`: the recogniser language comes from the app language (all ten BCP-47 codes). Task 05 behaviour is otherwise unchanged.
- `src/app/api/tts/route.ts` (new): `POST { text, lang }` → `audio/mpeg`. It needs a signed-in user (`requireUser`), so strangers cannot spend Goutham's characters (401 otherwise). It answers 404 `key_not_set` unless `TTS_PROVIDER=elevenlabs` and `ELEVENLABS_API_KEY` is non-empty. Other limits: ≤ 400 characters, an 8 s timeout (→ 504) and a disk cache at `${DATA_DIR}/tts-cache/<sha256>.mp3`. The key is sent only in the `xi-api-key` header to api.elevenlabs.io. It is never logged and never appears in a response.
- `src/lib/voice/elevenlabs.ts`: the default model is now `eleven_v4` for all ten languages. ElevenLabs' models page (checked 29 Nov 2026) lists all ten of our languages for Eleven v4, v4 Turbo and v3. Multilingual v2 and Flash v2.5 cover only Hindi, Tamil and English. `language_code` is sent except for multilingual v2, where the API reference says it is unsupported. Overrides: `ELEVENLABS_MODEL_ID`, `ELEVENLABS_VOICE_ID`.
- `src/app/api/config/route.ts`: adds `ttsProvider: "browser" | "elevenlabs"`.
- `.env.example`: `TTS_PROVIDER`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID` (all empty, with comments).
- Outside my files: `tests/dialogue.test.ts` and `tests/understand.test.ts` had expectations updated only. The dialogue now hears the native-script read-back, and `/api/config` has the new field. `dialogue.ts` itself is untouched.

## How to verify
- `npm run lint && npm run typecheck && npm test && npm run build` → all green.
- No `.env`: `GET /api/config` → `ttsProvider: "browser"`. `POST /api/tts` signed in → 404 `key_not_set`.
- **Goutham, to hear ElevenLabs with your own key:**
  1. In the repo folder, copy `.env.example` to `.env` (or open your existing `.env`).
  2. Set `TTS_PROVIDER=elevenlabs` and `ELEVENLABS_API_KEY=<your key>`. Optional: set `ELEVENLABS_VOICE_ID=<a voice ID from My Voices>` to use one of the voices from your video projects. Otherwise a built-in default voice is used.
  3. Restart the app (`npm run dev` again, or `docker compose up --build`).
  4. Open `http://localhost:3000/api/config`. It should show `"ttsProvider":"elevenlabs"`.
  5. Sign in (for example "Try the demo" → Driver Raju). In the browser console, run `fetch("/api/tts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:"डीज़ल, ग्यारह हज़ार चार सौ रुपये। ठीक है?",lang:"hi"})}).then(r=>r.blob()).then(b=>new Audio(URL.createObjectURL(b)).play())`. You should hear the natural voice. The second time it comes from `data/tts-cache` and costs no characters.

## Tests
- Added `tests/voice.test.ts`: native script for every language (read-back, every question kind, summary), plates digit by digit in every language, amounts, chunking.
- Added `tests/tts-api.test.ts`: unset → `key_not_set` with no fetch; set → one fetch, then a cache hit; 8 s timeout → 504; signed out → 401; the key never appears in any response; model choice; config `ttsProvider`; `speakNatural` playing, falling back and cancelling.
- Updated `tests/tts.test.ts` (voice ranking, `noVoice`, ten languages), `tests/stt.test.ts` (ten BCP-47 codes), and `tests/readback.test.ts` and `tests/summary.test.ts` (native script).
- Result: 22 files, 593 tests pass. Lint, typecheck and build are green. `npm ci` was not re-run: no dependency changed, and the existing `node_modules` was used.

## Out of scope / follow-ups
- Nobody owns `src/lib/dialogue.ts`, and it still builds its own romanised lines around the read-back (e.g. "Ye Toll tha na?", "… abhi save hua tha"). Those utterances mix scripts until the dialogue calls `questionSpeech` (Task 18 or a small follow-up).
- The screens still call `speak()`. Task 18 should call `speakNatural()` to get ElevenLabs, and show `NO_VOICE_NOTE[lang]` when `plan.noVoice` is set.
- Place names the lexicon does not know (e.g. "Kamareddy") stay in Latin letters.
- The default ElevenLabs voice ID was not checked against a live account. If it fails, the route answers 502 and the browser voice plays, so set `ELEVENLABS_VOICE_ID` to a voice you own.
- The Telugu "A or B?" wording ("… ఆ, లేక … ఆ?") is understandable but could be smoother.

## Review log
- Round 1: APPROVED (orchestrator review; reviewer agent skipped at Goutham's request to save tokens).
