# Task 30: saves that survive a bad network and are never made twice
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-12
## What changed
- `src/lib/outbox.ts` (new): the phone's outbox. A save the driver said yes to is put in IndexedDB before it is sent and taken out once the server answers. No network, a 20-second timeout, 401, 408, 429 or 5xx keep it for later; any other 4xx gives it up and says so. Sends the signed-in driver's saves only, oldest first, and stops at the first one that still cannot go. Falls back to memory where IndexedDB is missing.
- `src/app/api/entries/route.ts`: optional `saveKey` (8 to 64 letters, digits or dashes) and `confirmedAt`. The same key from the same driver returns the first save's rows with `replayed: true` and writes nothing, checked before the trip, so a save made just before the owner settled is still answered as saved. Two copies arriving together: the second loses inside the transaction, its files are removed and it gets the first one's rows. A repeat shows the balance only while the truck is still the driver's.
- `src/lib/repo.ts`: `insertConfirmedEntries(..., options)` records the key in the same transaction; `entriesForSaveKey`; `entryTime` dates an offline save by when it was confirmed (never in the future, never before the trip opened, at most 7 days back). New error code `already_saved` (409).
- `src/lib/db.ts`: table `save_keys (user_id, key, entry_ids, created_at)`. `src/lib/sample-fleet.ts`: resetting the sample fleet forgets its keys with its entries.
- `src/components/driver/DriverScreen.tsx`: every save goes through the outbox with a fresh key. Offline: "Saved" with "No network. Kept on this phone; it will be sent by itself." and a "Waiting to send: N" badge; sent again on reopening, when the browser reports the network is back, every 15 seconds while something waits, and after any save that gets through. A kept save the server later refuses shows a message with a Close button. With no network the phone runs the same rule parser itself, so a spend can still be read back and confirmed (8-second limit on asking the server).
- Labels `entry.queued`, `queue.waiting`, `queue.refused` in all ten languages.
## How to verify
- Driver screen, then turn the network off (or flight mode after the page has loaded). Type "dedh hazaar ka diesel daala aur toll pe saadhe teen sau diye", answer Cash, Yes → "Saved, kept on this phone", badge "Waiting to send: 1". Network on → badge goes, cash drops by ₹1,850, the owner sees both entries.
- Checked in the browser with the network cut inside the page: offline save, back online, and a save whose answer was lost followed by a page refresh (one entry on the server, outbox empty).
## Tests
- New `tests/save-key.test.ts` (16) and `tests/outbox.test.ts` (27). 1,263 passing.
## Out of scope / follow-ups
- Opening the app with no network at all does not work (no installable offline app, by choice). The browser's own speech recognition needs the network on most phones; typing and the tap screen work offline.
- Owner actions (settle, rules, fleet changes) are not queued; they need the network.
## Review log
- Self-reviewed and checked in the browser; no separate reviewer agent this round.
