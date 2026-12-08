# Task 25: correcting a saved entry, a better voice, nothing hidden behind the menu
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-08
## What changed
- `src/lib/parser/intents.ts`, `keywords.ts`: many more ways to correct ("nhi nhi disel 800 nhi 100 tha", "it was not 500 it was 200", "500 ki jagah 200", "change it to 200").
- `src/lib/parser/native.ts`: yes, no, spends, ways of paying and corrections in the seven languages that only had digits before.
- `src/lib/dialogue.ts`: a spoken correction changes only an entry saved in the last two minutes, and only the one that was named. `EditEntry.tsx`: tap an entry in the list to change or cancel it later. Both ask for a yes.
- `POST /api/entries` takes `replaces`: the corrected copy is saved and the old row cancelled in one step. The copy keeps the date, place, voice note and bill photo. A row that was already changed is refused.
- `src/lib/voice/elevenlabs.ts`, `src/lib/speech/natural.ts`: Eleven v4 for all ten languages, steadier settings, and the sound is played while it arrives (first sound after about 0.9 s).
- `src/lib/voice/ask-phrases.ts`: the owner's answers as whole sentences in ten languages. `speakable.ts`: English amounts in words, with lakh and crore. The daily summary says the truck's name.
- `Screen.tsx`: the owner's pages leave room for the menu at the bottom; before, the last item (Sign out) was half hidden. Settings shows the language as one row.
## How to verify
- `npm run check`.
- As a driver: save "diesel 800 cash", then say or type "nhi nhi disel 800 nhi 100 tha" → old and new card → yes. Tap an entry under Recent entries → Change entry.
- As the owner on a phone: Settings → Sign out is fully visible.
## Tests
- Added `corrections` and `speakable` tests and more for the voice route and saving; 943 passing.
- 20 real sentences, two in each language, were spoken by Eleven v4 and transcribed back by Scribe: every amount was right.
## Out of scope / follow-ups
- How the voice sounds was not judged by a listener in each language.
- The new corrections were tried by typing in the browser, not yet by voice on the phone.
## Review log
- Round 1 (a fresh reviewer): FIXES, 14 findings, all fixed. The worst: bargained prices ("hamali 1000 bola lekin 800 diya") and repairs ("battery badal do 5500") were taken for corrections.
- The fixes were checked by the builder with tests and in the browser; there was no second review round.
