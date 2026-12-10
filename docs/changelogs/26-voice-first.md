# Task 26: voice first on phones: one-word answers, payment by voice, details after saving
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-10
## What changed
- `src/lib/speech/stt.ts`, `DriverScreen.tsx`: on Android and iPhone, with an ElevenLabs key, yes/no answers are recorded as a short clip and read by ElevenLabs Scribe, the same as spends. Chrome's own recogniser on the Samsung S26 Ultra returned "no match" for a one-word "हाँ" every time, so the driver had to say it up to three times. Without a key, phones use the browser recogniser as before.
- `src/lib/speech/level.ts`: the end of speech is found from the loudness of the voice. Short answers stop after 0.7 s of quiet (`ANSWER`). Sound quieter than 15% of the loudest word (a TV, people talking nearby) does not keep the mic open (`NEAR_SHARE`). If the loudness meter reads nothing (it can stall right after the app speaks), the size of each recorded piece is used instead (`levelOfChunk`): silence is about 86 bytes per quarter second, speech 1,300 to 4,800.
- `src/lib/speech/recorder.ts`: hands each recorded piece to the caller (`onChunk`).
- `src/lib/dialogue.ts`: if the driver does not say how they paid, the app asks once "cash or UPI?" in their language. "Don't know" or a second miss moves on to the read-back.
- `src/lib/dialogue.ts`, `src/lib/parser/details.ts`: within two minutes of saving, details about the saved entry update it after a yes: "okay so that 1800 mechanic was UPI", "woh mechanic ka 1800 PhonePe se kiya", "upi tha", "80 litre", "Nagpur mein", or a bare "cancel". The old row is cancelled and a corrected copy saved, never deleted. If the answer is no, the same words become a new spend instead of being lost. "Ek aur mechanic 1800" is always a new spend.
- `src/lib/dialogue.ts` (`revise`): anything said while a read-back waits for its yes (a way of paying, a new amount for the same spend, "dono cash", one more spend) changes the read-back instead of being ignored. Silence there asks once more.
- `src/lib/parser/keywords.ts`, `intents.ts`: more ways to say yes ("okay", "sure", "chalega", "ji", "ho", and the same in Devanagari and Telugu script); "mechanic wala UPI tha" changes the payment.
- `src/lib/voice/phrases.ts`: "how did you pay?" in ten languages.
## How to verify
- `npm run check` → 1,031 tests pass.
- On an Android phone with the ElevenLabs key: say "मैकेनिक को दो हज़ार दिए" → the app asks how it was paid → "नहीं" → "हाँ" saves it. Then "नहीं नहीं, दो हज़ार नहीं, अठारह सौ था" → "हाँ" → then "वो मैकेनिक का अठारह सौ फ़ोन पे से किया था" → "हाँ" → the newest entry reads Repair ₹1,800, UPI.
## Tests
- Added `tests/voice-first.test.ts` (payment question, details after saving, answers in all ten languages) and new cases in `clip-capture.test.ts` (iPhone, a TV in the room, a horn mid-sentence, one-word answers, a stalled meter with real S26 piece sizes). 1,031 passing.
- On the Samsung S26 Ultra (10 Dec): the mic stopped by itself 5 out of 5 times, about 2.3 s after the last word. The whole Hindi story above saved at every step on the first try, the mic stopping by itself all seven times. Telugu "అవును" saved on the first try. English "yes" and "Okay, so that 1800 mechanic was UPI" were understood.
## Out of scope / follow-ups
- Not tried on an iPhone.
- The English follow-up was only tried after a duplicate of the same spend, where the app rightly asked "same one or new?" first.
## Review log
- Round 1 (a fresh reviewer): FIXES, 2 findings, both fixed. (1) "1800 upi wala cancel karo" right after saving was read as "change the payment to UPI", so a yes would have kept the entry the driver wanted cancelled; a sentence that says cancel now always goes to the cancel question. (2) One loud reading in the middle of a sentence (a horn, a slammed door) made the rest of normal speech look quiet and could cut the clip short; only a level that lasts three readings now sets how loud the speaker is. Tests added for both.
- The fixes were checked by the builder with tests; there was no second review round.
