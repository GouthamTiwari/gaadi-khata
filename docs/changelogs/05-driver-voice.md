# Task 05: Driver screen + voice capture
Agent: builder (Opus) | Branch: task/05-driver-voice | Date: 2026-11-27
## What changed
- `src/app/driver/page.tsx`: server shell for `/driver` (title "Driver / ड्राइवर · Gaadi Khata") that renders the client `DriverScreen`. The build prerenders it as static, which shows nothing touches `window` during server render.
- `src/components/driver/DriverScreen.tsx` (`'use client'`): the screen. Header with placeholder truck/driver/balance (`SAMPLE_HEADER`, AP39 TB 7788 / Suresh / ₹10,000, labelled "Sample numbers for now / अभी नमूना आँकड़े"; it takes a `header` prop so Task 07 can pass real data), language chip, big mic, live "Hearing / सुन रहे हैं" box, message box, "You said / आपने कहा" card, and Type instead.
  - **Seam for Tasks 06–08 and 11:** `onTranscript(text, audio | null, via?)` (type `TranscriptHandler`). Every finished utterance (spoken `ok` result, typed text) goes through this one callback. For now it only shows the text and, if a clip was kept, an `<audio>` player plus its size. `via` (`"voice" | "typed"`) is optional and only affects display, because a spoken note can arrive without a clip (Android, tiny clip).
  - **State is small:** `lang`, `mic` (`idle | starting | listening | finishing`), `live` (interim text), `notice` (`{ kind, heard? }`), `typingChoice` (null = default), `lastHeard`. Non-render data (current capture handle, clip object URL) lives in one ref and is cleaned up on unmount (session aborted, object URL revoked).
  - Voice support is read with `useSyncExternalStore` (`"unknown"` on the server, real value after hydration), so there is no hydration mismatch and no setState-in-effect.
  - Balance uses a local `formatRupees` (Intl `en-IN`) because Task 03's `formatInr` is not merged yet. Swap it in Task 07.
- `src/components/driver/MicButton.tsx`: 96 × 96 px round button, `aria-pressed`, caption in English + Hindi linked with `aria-describedby`. Gestures:
  - **hold-to-talk:** pointerdown starts; pointerup after ≥ 400 ms (`HOLD_THRESHOLD_MS`) stops and sends.
  - **tap-to-start / tap-to-stop:** a press shorter than 400 ms keeps listening; the next press stops.
  - `setPointerCapture` keeps the release even if the finger slides off. `pointercancel`, `lostpointercapture` and an uncaptured `pointerleave` during a hold stop and send (they don't discard what was said).
  - **Keyboard and screen readers:** the native button click with `detail === 0` (Space or Enter, or an AT activation) toggles. Pointer clicks (`detail ≥ 1`) are ignored, so a press isn't counted twice. Holding Enter doesn't repeat-toggle.
  - `touch-action: none`, no context menu, no callout or selection on long press. The pulse ring uses `motion-safe:` so it respects reduced motion.
- `src/components/driver/LangChip.tsx`: two `aria-pressed` chips in a `fieldset` "Voice language / बोली की भाषा": "हिंदी / Hinglish" (hi → `hi-IN`, default) and "తెలుగు" (sub-label "Telugu / तेलुगु", te → `te-IN`). It is locked while listening, so a running session keeps its language. Height 51 px.
- `src/components/driver/TypeInstead.tsx`: link-style toggle "Type instead / लिखकर भेजें" opens a labelled textarea "Type what you spent / खर्चा लिखिए" and "Send / भेजें".
  - Enter sends and Shift+Enter adds a new line. Enter is ignored while an Indic IME is composing.
  - Text is trimmed and empty text is not sent. The box clears after sending.
  - It opens on its own when voice is unsupported or insecure, and after noisy, permission, network, language or start errors.
- `src/lib/speech/stt.ts` (SSR-safe, browser objects injected through `VoiceEnv` so all of it runs in Node tests):
  - pure: `toSpeechLang` (hi/te/en → hi-IN/te-IN/en-IN; unknown → hi-IN), `fromSpeechLang`, `classifyResult({ transcript, confidence })` → `empty | noisy | ok`, `collectTranscript` (final vs interim text, mean confidence), `mapRecognitionError` (no-speech, not-allowed/service-not-allowed, network, aborted, audio-capture → no-mic, language-not-supported → language), `decideOutcome`, `getSpeechRecognitionCtor` (`SpeechRecognition ?? webkitSpeechRecognition`), `detectVoiceSupport` (`unknown | supported | unsupported | insecure`), Android policy helpers, `pressOutcome`.
  - `VOICE_NOTICES`: every outcome's message as `say` (Hinglish line for Task 07/08 to speak), `hi` (Devanagari), `en`, optional hint, `offerTyping`. Silence is "Kuch sunai nahi diya, phir se boliye". Noisy is "Awaaz saaf nahi aayi, phir se boliye", with a "Noisy / शोर" badge, a hint, the text that was heard, and Type instead opened.
  - `startVoiceCapture({ lang, onListening, onInterim, onDone }, env)` runs one session.
    - It starts the clip recorder first, then recognition (TECH_NOTES §7), with `interimResults = true` and `maxAlternatives = 1`.
    - `onDone` is called exactly once and always asynchronously.
    - A 5 s watchdog finishes the session if the browser never fires `end`.
    - If the driver lets go while the mic is still opening (the first permission prompt), the session ends as `aborted` with `beforeStart`. The screen then says "Mic taiyaar hai, ab dabakar boliye".
    - If only an interim guess exists when the session ends, that guess is used.
- `src/lib/speech/recorder.ts` (SSR-safe, injected `RecorderEnv`):
  - `startRecorder()` returns `recording | not-allowed | no-mic | unavailable` and never throws.
  - The clip format is webm/opus, then mp4, then ogg, then the browser default. Recording uses a 250 ms timeslice.
  - `stop()` resolves to the `Blob`, or to `null` on any failure or a clip under 1 KB (`MIN_CLIP_BYTES`). It waits at most 1.5 s for MediaRecorder's `stop` event.
  - The mic tracks are always released.
- `tests/stt.test.ts`: see Tests.

### Decisions worth checking
1. **Confidence 0 = "not reported".** Chrome reports 0 for interim results, and some Android builds report 0 for every result. If 0 were treated as < 0.5, every Android utterance would be "noisy". So the confidence rule only applies when 0 < confidence < 0.5.
2. **"< 2 letters" counts letters, combining marks and digits.** Digits count so that a bare "11400" can answer "Kitne paise diye?" (Task 08). Marks count so that "हाँ" isn't called noise (it has one base letter plus two marks).
3. **No clip on Android, and no continuous mode there.** TECH_NOTES §7 says the two consumers fight for the mic on Android and recognition is the priority. So on Android (UA contains "Android") the recorder is skipped, `audio` is null, and the card says "Audio clip not saved on this device / इस फ़ोन पर आवाज़ की क्लिप सेव नहीं हुई". Continuous mode is off on Android because it repeats text there, so each Android session ends at the driver's pause. This matches proposed cut #4 in TASKS.md.
4. **getUserMedia "not-allowed" stops the session before recognition starts,** because recognition would fail the same way. `NotReadableError` (mic busy) still lets recognition try.
5. **Messages are shown, not spoken.** §4 says the app "says" them. Speaking needs `tts.ts` (Task 07), and `VOICE_NOTICES[kind].say` is ready for it.

## How to verify
- `npm ci`, then `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. All four pass (results below).
- `npx next dev -p 3005`, then open `http://localhost:3005/driver`. I checked this in the desktop app's browser pane (Chrome 156):
  - The page renders and the console shows no errors (only the React DevTools info and HMR lines).
  - **At 360 × 780:** `document.documentElement.scrollWidth` is 360, so there is no horizontal scroll. The mic is 96 × 96 px. The other tap targets are Home 106×48, chips 160×51, Type instead 224×48. Send uses `min-h-12` (48 px) but I didn't measure it in the browser.
  - **Typing path:** Type instead → type `toll 850 fastag se kata` → Enter. The card shows "You said / आपने कहा · Typed / लिखा · toll 850 fastag se kata" and the box clears.
  - **Real denied mic:** the pane blocks microphone access. Tapping the mic ran Chrome's real `SpeechRecognition`. The screen showed "Mic ki permission nahi mili…" plus the Hindi and English lines, and the typing box opened.
  - **Fake recogniser injected into the page** (`window.SpeechRecognition` replaced, because I can't speak):
    - tap starts, `aria-pressed=true`, caption "Listening…"
    - an interim result appears live in "Hearing / सुन रहे हैं"
    - a second tap stops and the final transcript appears in the card
    - Enter starts and Space stops from the keyboard
    - a hold of 700 ms with silence shows "Kuch sunai nahi diya, phir se boliye"
    - `pointercancel` during a hold stops and sends "parking 100 cash"
    - a confidence of 0.3 shows the Noisy badge, the "Awaaz saaf nahi aayi…" line, "Heard: dijal gya" and the hint, and opens typing
    - with the mobile UA, no `getUserMedia` call is made, `continuous=false`, and the card says "Audio clip not saved on this device"
    - with the desktop UA and a synthetic tone stream, the real MediaRecorder made a 15 KB `audio/webm;codecs=opus` clip, shown with an `<audio>` player
  - **Unsupported browser** (both constructors removed): the caption reads "Voice not available, type below…", the message reads "Voice not supported in this browser, please type…", and typing is open.
  - I stopped the server afterwards. Port 3005 is free.

### Manual checks for Goutham (real voice; I could not speak into a mic)
1. **Chrome desktop, Hindi:** `npm run dev`, open `http://localhost:3000/driver`, keep "हिंदी / Hinglish" selected. Tap the mic once and allow the mic when Chrome asks. Say *"Nagpur cross kiya, 120 litre diesel bhara, 11,400 diya UPI se"* and watch the red "Hearing" box fill in live. Tap again. Expected: the text is in "You said" and "Your clip (N KB)" plays your voice back.
2. **Hold-to-talk:** press and hold the mic, say *"toll 850 fastag se kata"*, then release. Expected: it stops on release and shows the text.
3. **Telugu:** tap "తెలుగు", tap the mic, say *"diesel ki padi veyyi ichanu"* (or any Telugu sentence), then tap to stop. Expected: Telugu text appears live. Note whether Chrome returns Telugu script or Latin script, because Task 04's parser should handle what Chrome really returns.
4. **Silence:** tap the mic, say nothing, tap again. Expected: "Kuch sunai nahi diya, phir se boliye".
5. **Noise:** play music or a video loudly and mumble. Expected: either the silence message or the Noisy box, with Type instead opened. Note which one you get.
6. **Deny mic:** click the lock icon in the address bar, set Microphone to Block, reload and tap the mic. Expected: "Mic ki permission nahi mili…" and the typing box opens. Typing still works.
7. **Firefox:** open `http://localhost:3000/driver`. Expected: the "Voice not supported in this browser, please type" message, typing open, and typing works.
8. **360 px:** in Chrome DevTools, use the device toolbar at 360 px wide. Expected: no sideways scroll, and the mic is a big circle.
9. **Android phone (needs HTTPS, so do this after Task 14):** voice should work with no clip saved and the line "Audio clip not saved on this device". The session ends on its own when you pause.

## Tests
- Added `tests/stt.test.ts` (50 tests):
  - language-code mapping both ways, including the `recognition.lang` set from the chip
  - `classifyResult`: empty, spaces, under 2 letters, confidence < 0.5, the 0.5 boundary, unreported confidence, bare amounts, short Hindi and Telugu replies
  - `collectTranscript`, `mapRecognitionError`, `decideOutcome`, the message table (exact §4 lines, a Devanagari line for every message)
  - feature detection: standard and webkit constructors, missing API (Firefox), no window (server), insecure page
  - Android policy and `pressOutcome`
  - recorder helpers and `startRecorder`: denied, no MediaRecorder, constructor throws, clip kept, clip under 1 KB → null, mic released
  - `startVoiceCapture` with fake recognition and recorder: unsupported, insecure, happy path with clip, silence, no-speech, noisy, interim-only, permission denied before recognition, network error with first error kept, no MediaRecorder, Android, released before the mic opened, abort, delivered exactly once, `start()` throws, watchdog with fake timers
- Result: `npm test` → `Test Files 2 passed (2)`, `Tests 53 passed (53)` (50 new plus the 3 smoke tests from Task 01).
- `npm run lint` clean (no warnings), `npm run typecheck` clean, `npm run build` → "Compiled successfully", `/driver` prerendered as static.

## Out of scope / follow-ups
- **Task 06** replaces the body of `onTranscript` in `DriverScreen.tsx` with the `/api/understand` call and entry cards. Typed text and spoken `ok` results already share that path.
- **Task 07:**
  - Pass the real `header` (truck, driver, balance from `/api/driver/[truckId]`) and `initialLang` (Raju's chip is te).
  - Replace `formatRupees` with `formatInr` from `money.ts`.
  - Speak `VOICE_NOTICES[kind].say` with `tts.ts`.
  - Send the clip `Blob` (currently only shown) with the entry.
- **Task 08:** the silence, noise and no-mic rows of §4 are handled here at the capture level. `dialogue.ts` can map `CaptureOutcome` onto its states.
- The chosen language is not remembered between visits (it goes back to हिंदी). Task 07 sets it from the driver record.
- **Real-browser facts to add to TECH_NOTES §5:**
  - Chrome 156 exposes the unprefixed `SpeechRecognition` as well as `webkitSpeechRecognition`, and we use whichever exists. The real recogniser's behaviour (languages, confidence values, how long it waits for silence) is unverified until Goutham's manual checks.
  - Not verified: Chrome is commonly reported to end a continuous session by itself after a long silence (with `no-speech`). If that happens, the app shows the silence message and the mic is ready again. Goutham's check 4 will confirm it.
- A spoken note with a reported confidence of exactly 0 is never "noisy" on confidence alone (decision 1 above). If Goutham's check 5 shows noise passing as `ok`, raise this in Task 08.

## Review log
- Round 1: APPROVED (reviewer, Opus). Unsupported-browser, denied-mic, 360 px and cleanup paths checked in Chrome; real-voice checks left for Goutham.
