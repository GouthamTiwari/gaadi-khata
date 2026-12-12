# Task 31: a voice language apart from the app language, and a full robustness pass
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-12
## What changed
- Settings → Language now has two rows: **App language** (every word on screen) and **Voice language** (what the app listens for and speaks in). The voice language starts as "Same as app language", so nothing changes for anyone who does not set it. A driver can read the screen in English and speak Telugu; an owner can read Hindi and hear English.
- `src/lib/i18n/LangProvider.tsx`: `voiceLang`, `voiceChoice`, `setVoiceLang`, `adoptVoiceLang`. Kept on the phone in localStorage (`gk.voiceLang`, a code or "same") and on the account. The account's choice is used until this phone picks one.
- `users.voice_lang` (NULL = same as the app language), `setUserVoiceLang`, `voiceLang` in `/api/me`; `PATCH /api/me` takes `lang`, `voiceLang` (a code or null) or both, and refuses anything outside the ten languages with nothing changed.
- Driver screen: listening, reading the words, the read-back, questions and spoken lines all use the voice language; cards, buttons and notes stay in the app language. "Hear my pay" speaks in the voice language.
- Owner: "Ask your khata" listens and answers aloud in the voice language and shows the answer card in the app language (`/api/owner/ask` takes `voiceLang`); "Today's account" is shown in the app language and spoken in the voice language (`/api/summary?voice=`, with `speechLang`).
- Five labels in all ten languages.
- Robustness fix found in the pass: a very long typed or recorded sentence (over 2,000 characters) could be read back but then refused at save. The save now keeps the first 2,000 characters; the limit is one shared constant (`MAX_TRANSCRIPT_CHARS`).
## How to verify
- Settings → Voice language → తెలుగు, app language English. Driver: type "టోల్ కి మూడు వందల యాభై క్యాష్" → card and buttons in English, read-back "టోల్, మూడు వందల యాభై రూపాయలు, క్యాష్. సరేనా?". Back to "Same as app language" → read-back in English.
## Tests
- New `tests/voice-lang.test.ts` (16): account storage, PATCH validation, summary and ask shown in one language and spoken in another, a Telugu question while the screen is English. A long-transcript test in `tests/outbox.test.ts`. 1,280 passing.
- Checked in the browser:
  - Every owner and driver page (Today, Map, Ledger, Reports, Fleet, trip sheet, Settings, driver) at 375 px in English, Telugu and Urdu (right to left), and at 1366 px: nothing wider than the screen, no raw label keys, no "undefined"/"NaN", no broken images.
  - Triple tap on "Yes, save" → one request, one entry. The same spend again → "Is this the same as the last one?". "Nahi nahi, 70 nahi 80 tha" → old one cancelled, new one saved. An amount alone → "What were the 500 rupees for?". "Nahi" → nothing saved. Gibberish and emoji → "not clear", nothing saved.
  - Owner offline → last data kept with "Couldn't refresh"; a question → "No network. Try again."
  - 10 saves with one key fired at once → 1 entry; 10 different keys → 10 entries.
## Out of scope / follow-ups
- Typed gibberish is answered with "The voice wasn't clear", the same line as for speech.
- Real phone with the microphone not tried here (the browser pane blocks the mic).
## Review log
- Self-reviewed and checked in the browser; no separate reviewer agent this round.
