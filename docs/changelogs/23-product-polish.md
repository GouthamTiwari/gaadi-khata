# Task 23: reports, map and a finished look
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-08
## What changed
- `src/lib/reports.ts`, `src/lib/owner-feed.ts`, `src/lib/repo-live.ts`: report maths, one live owner feed with an ETag, trip sheets, driver location, truck papers, PIN reset.
- `src/lib/geo.ts`: about 130 Indian towns for "near X" and trip progress, so no location service is called.
- `src/lib/sample-fleet.ts`, `src/instrumentation.ts`: two more sample trucks and 13 weeks of made-up trips, added once at server start; a reset for the sample fleet only.
- Owner screens: sidebar on laptops, wider layouts, new Map and Reports sections, a printable trip sheet, ledger by day with a "To check" filter, paper dates and a new PIN on Fleet.
- Driver screen: "Share my location" switch (off by default); the "AI key not set" line moved to Settings.
- Welcome page: sign in / create / join first, the sample fleet below; a logo and a browser-tab icon.
- `src/lib/i18n/`: a page now carries one language instead of ten; 67 new texts in all ten languages.
- Database: new tables `locations` and `truck_docs`, new columns on `users` and `entries`, all added in place.
## How to verify
- `npm run check`; then open the sample fleet as Owner Ramesh → Reports, Map, Ledger, Fleet.
- As Driver Raju: turn on Share my location, record a spend → the owner's Map shows Lakshmi.
## Tests
- Added `tests/reports-live.test.ts` and `tests/product-ui.test.ts`; 690 passing.
## Out of scope / follow-ups
- Android Chrome still keeps no voice clip and does not use Scribe.
- New translations were not checked by native speakers.
- Location was tested with a simulated position, not on a phone in a moving truck.
