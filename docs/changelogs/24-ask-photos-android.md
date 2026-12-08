# Task 24: Android voice, asking the ledger, photos and WhatsApp
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-08
## What changed
- `src/lib/speech/stt.ts`, `level.ts`, `transcribe.ts`: with an ElevenLabs key, Android records one clip, stops when the speaker does, and keeps the voice note. If ElevenLabs fails, the browser's recogniser listens for two minutes.
- `src/components/driver/TapEntry.tsx`: a spend by tapping (what, amount on big keys, how paid). Opens by itself after two misses; ends in the same read-back, so nothing is saved without a yes.
- `src/lib/ask/`, `POST /api/owner/ask`, `AskPanel.tsx`: the owner asks by voice, tap or typing. Fixed rules turn the words into a lookup; the answer is a sum over the ledger, shown and spoken in ten languages. Reads only; nothing is stored.
- `src/lib/photo.ts`, `photo-store.ts`, `/api/photos/...`, `/api/driver/slip`: a photo of the bill with an entry, and up to six of the delivery slip per trip. Made smaller on the phone, kept in the data volume, seen by the owner and the driver who took it.
- `src/lib/trip-message.ts`, `/api/owner/trips/<id>/whatsapp`: the trip's account as a WhatsApp message in the driver's language, without freight or earning.
- Database: new table `trip_photos`, new column `entries.photo_path`, added in place.
- 30 new texts in all ten languages.
## How to verify
- `npm run check`.
- Sample fleet → Owner Ramesh → Today → **Ask your khata** → "How much diesel did Lakshmi use this month?".
- Driver Raju → **Tap instead** → Diesel → 11400 → Continue → **Add bill photo** → Yes, save. Then the owner's Ledger → that row shows the photo; choose Lakshmi → **Send on WhatsApp**.
## Tests
- Added `ask-question`, `ask-answer`, `clip-capture` and `photos-whatsapp` tests; 855 passing.
- A database made by the submitted version was opened by this version in Docker: the old entry stayed, and photos and questions worked on it.
## Out of scope / follow-ups
- Not tried on a real Android phone, with a real microphone, or with the real ElevenLabs service.
- The app does not read amounts from bill photos.
- New translations and question words were not checked by native speakers.
## Review log
- Round 1 (a fresh reviewer): FIXES, 11 findings, all fixed.
  - Ask answered some everyday questions with a wrong hidden filter ("bata do" read as an allowance, "in this month" as today, an unknown name dropped). It now compares sounds only between scripts people really mix, takes no typo guesses, and asks back for any part it cannot use. About 50 of these questions are now tests.
  - A delivery slip sent just after a trip was closed could land on the next trip: the trip is now named and checked.
  - The driver's screen could go on speaking and listening after he left it, a bill photo could be lost when ✓ was tapped early, and a voice over a loud engine was cut off after 8 seconds.
- The fixes were checked by the builder with tests and in the browser; there was no second review round.
