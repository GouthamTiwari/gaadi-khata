# Task 09: Owner screen
Agent: builder (Opus) | Branch: task/09-owner-screen | Date: 2026-11-27
## What changed
- `src/lib/flags.ts` (new, pure; no I/O, no clock, no DB imports, safe in client code): the three flag rules, each with reason text in English and Hindi that names the numbers.
  - `diesel_over_mileage`: the trip's confirmed diesel litres add up, in time order. The fill that takes the total above the allowed litres is flagged, and so is every later fill on that trip. A single fill reads "Diesel 200 L is more than 142 L allowed for 500 km at 3.5 km/l". A total over several fills reads "Diesel 210 L on this trip (this fill 90 L) is more than 142 L allowed …".
  - `toll_repeat`: the same toll amount on the same truck at most 10 min (`<=`) after an earlier toll. Only the later entry is flagged, because it is the likely double entry: "Toll ₹850 entered twice within 10 min (5 min apart)".
  - `big_spend`: one spend strictly above ₹20,000. Only spend categories count (see below).
  - Only **confirmed** entries are checked or counted. A cancelled row never gets a flag and never adds litres.
  - Helpers: `computeFlags(entries, trips)`, `flagsByEntry`, `flaggedEntryCountByTruck` (badge = number of flagged entries, not reasons), `dieselLitresByTrip`, `allowedDieselLitres`, `dieselLitres`, `formatMileage`.
- **Rounding of "allowed litres": rounded down to whole litres,** using integer maths on the ×10 mileage: `floor(distance_km × 10 / mileage_kmpl_x10)`. 500 km at 3.5 km/l = 142.86, which gives **142 L** (as TASKS.md says). 420 km at 3.0 km/l gives exactly 140 L. Rounding down is the stricter choice for the owner, and the number in the reason is exactly the number the rule compares with: 142 L is fine and 143 L is flagged.
- **Diesel litres:** a diesel quantity counts as litres when the unit is empty or is a litre word (`l, ltr, litre(s), liter(s), लीटर`). Any other unit, or no quantity, is not judged. A trip with no distance/mileage data is skipped, not guessed.
- **Big spend excludes `freight_received` (owner income) and `driver_advance` (top-up),** using `categoryEffect` from money.ts, so a ₹45,000 freight payment is not a "leak".
- `src/lib/owner-data.ts` (new, server only, **not in the Task 09 file list**): shared glue for the two routes, so the flag logic is not copied into both. It reads through repo.ts (no SQL here), runs flags.ts over the **whole confirmed trip** of every listed row and shapes the JSON. A `since` slice alone would miss earlier diesel fills or the first of two tolls. It also holds the shared query-param parser (`intParam`) and `errorResponse`, which maps a RepoError to the HTTP status from the 03 changelog (`not_found` 404, `invalid` 400, `trip_closed`/`already_closed` 409, anything else 500 with a generic message). Rows go out without `audio_path` (a server path) and with `audio_url = /api/audio/<id>`, or `null` when there is no clip.
- `src/app/api/trucks/route.ts` (new, `runtime = 'nodejs'`): `GET` → `{ trucks, serverTime }`. Each truck is repo's `TruckSummary` (truck, driver, current trip, totals, `balanceInr`, `todaySpendInr`) plus `flagCount` (flagged entries on the current trip), `dieselLitres` and `dieselAllowedLitres`.
- `src/app/api/entries/list/route.ts` (new, `runtime = 'nodejs'`): `GET ?truckId=&since=&limit=` → `{ entries, serverTime }`, newest first, cancelled rows included, each row with `flags: [{ rule, en, hi }]`. Junk values return 400 `invalid`: non-digits, `truckId=0`, `since=-5`, `limit=0`. An unknown truck returns 404 `not_found`. Empty values count as not given.
- `src/app/owner/page.tsx` (new): server shell, title "Owner / मालिक · Gaadi Khata", renders `OwnerScreen`.
- `src/components/owner/OwnerScreen.tsx` (new, client):
  - Polls `/api/trucks` and `/api/entries/list` together every 5 s (`POLL_MS`).
  - **Polling stops while the tab is hidden** (`visibilitychange`) and the request in flight is aborted. When the tab is visible again it refreshes at once and restarts. A tick is skipped while the previous request is still running.
  - States: loading, "Could not load / refresh" with a "Try again / फिर से" button (the last data stays on screen), and empty ledger.
  - A red summary line when any entry is flagged. A "Show only this truck" toggle on each card filters the ledger on the client.
  - **Slots left for later tasks** (comments in the JSX): header `<SummaryButton />` (Task 10), header `<DemoButton />` (Task 11), and `TruckCard footer={<SettlePanel … onSettled={refresh} />}` (Task 10). `useOwnerFeed` returns `refresh` so those can force a reload after an action.
- `src/components/owner/TruckCard.tsx` (new): plate, driver, route and km. Then today's spend, trip balance (red when negative), and diesel this trip against the limit (red when over). A red badge "⚑ N flags / N जाँच", or a green "No flags / सब ठीक". "Trip closed / ट्रिप बंद" when settled. A `footer` prop for Task 10.
- `src/components/owner/LedgerTable.tsx` (new):
  - Columns: time (IST, with the date when not today), truck, driver, category (+ litres and place), amount (`formatInr`), mode, ▶ audio, status.
  - Status is "Confirmed / पक्का", "Cancelled / रद्द" (grey row, amount struck through, **never hidden**), or "⚑ Flagged / जाँचें" with every reason in English and Hindi.
  - **▶ is hidden when `audio_url` is null** (all seed data). It plays `/api/audio/<id>` through one shared `Audio` object. If the clip fails (the route arrives in Task 07), it shows "Clip not available / क्लिप नहीं मिली".
  - The table sits in its own `overflow-x-auto` region (focusable, labelled), so at 360 px the table scrolls sideways and the page does not.
  - Exports `CATEGORY_LABELS` / `MODE_LABELS` (English + Hindi).
- `tests/flags.test.ts`, `tests/owner-api.test.ts` (new). `tests/owner-api.test.ts` is not in the Task 09 list; the orchestrator asked for it.

## How to verify
- `npm ci`, then `npm run lint` (clean), `npm run typecheck` (clean), `npm test` (`Tests 137 passed (137)` after Round 2), `npm run build` ("Compiled successfully"; `/owner` static, `/api/trucks` and `/api/entries/list` dynamic).
- Manual check done by me in the desktop app's browser pane (Chrome). I ran `next dev -p 3009` with `DATA_DIR` set to a temp folder and inserted 6 rows straight into that SQLite file (two diesel fills of 120 L + 90 L on 4521, two ₹850 tolls 5 min apart on 7788, the second with a fake `audio_path`, one cancelled ₹25,000 repair, one ₹300 food):
  - `/owner`: two cards. 4521 shows ₹19,900 today, balance -₹9,900, diesel "210 / 142 L" in red and "⚑ 1 flag". 7788 shows ₹2,000 today (the cancelled repair is excluded), ₹8,000 and "⚑ 1 flag". The banner says "2 entries need a check".
  - In the ledger, the 90 L fill shows the running-total diesel reason and the second toll shows the toll reason. The repair row shows "Cancelled / रद्द" and no flag, even though ₹25,000 > ₹20,000.
  - **Polling:** I inserted a parking row while the page was open. It was not on screen at once and appeared after waiting 6 s.
  - **Hidden tab:** I faked `document.hidden = true` and fired `visibilitychange`. No `/api/trucks` request was made in 11 s. Back to visible → one request at once.
  - **▶:** shown only on the row with a clip. Clicking it gives a 404 from `/api/audio/4` (the route does not exist yet) and the row shows "Clip not available / क्लिप नहीं मिली". That 404 is the only console error.
  - **360 × 780:** `documentElement.scrollWidth` = 360 (no page scroll). The ledger region is 325 px wide with 1076 px of table inside, so it scrolls sideways. Tap targets: Home 110×48, "Show only this truck" 293×48, ▶ 48×48.
  - The truck filter works: the ledger shows only TS08 UA 4521 rows and its title gets the plate.
  - I stopped the dev server afterwards, so port 3009 is free. The container on port 3000 was not touched.
- **Still to check by hand once Task 07 is merged:** confirm a spend on `/driver` → it appears on `/owner` within 5 s, and ▶ plays the clip.

## Tests
- `tests/flags.test.ts` (25 tests). Acceptance cases:
  - 4521, 200 L → flagged; the reason is exactly "Diesel 200 L is more than 142 L allowed for 500 km at 3.5 km/l" and the Hindi text has 200 and 142.
  - 140 L → not flagged; 142 L fine and 143 L flagged.
  - Two ₹850 tolls 5 min apart → the later one is flagged; 15 min apart → not flagged.
  - ₹20,000 → not flagged; ₹20,001 → flagged.
  
  Also covered:
  - the 7788 limit (140 L), running totals over several fills, and cancelled fills ignored
  - unit handling and unknown trips
  - exactly 10 min vs 10 min + 1 ms, a different amount or truck, a cancelled first toll, three tolls in a row
  - freight and advance not counted as big spends
  - two reasons on one entry counted once on the badge
  - litres per trip, and that the output is the same whatever the input order
- `tests/owner-api.test.ts` (10 tests). Each test gets a temp `DATA_DIR` and `closeDb()` before and after, and calls the route `GET` functions directly:
  - seed trucks: balances 10,000, no flags, limits 142/140
  - flag count, spend and balance after inserts
  - an empty ledger
  - newest-first order, plate and driver, flag reasons, no `audio_path` sent, `audio_url` null without a clip and `/api/audio/<id>` with one
  - a cancelled ₹25,000 row kept with status `cancelled` and no flag
  - the toll repeat is still flagged when `since` hides the first toll
  - the `truckId` filter
  - 400 for six bad query values and 404 for an unknown truck
  - empty query values accepted
- Result: `Test Files 6 passed (6)`, `Tests 137 passed (137)` (35 new + 102 existing; was 136 before the Round 2 test).

## Out of scope / follow-ups
- **Two extra files beyond the Task 09 list:** `src/lib/owner-data.ts` (explained above) and `tests/owner-api.test.ts` (asked for by the orchestrator). No changes to `package.json`, `types.ts`, `db.ts`, `repo.ts` or any driver file.
- **Badge scope:** the truck badge counts flagged entries on the truck's **current trip** (open, or the latest closed one). The ledger shows flags on every row, whatever the trip.
- **"Today's spend"** comes from repo's `todaySpendInr` (since midnight IST, spend categories only), so freight and advances are not counted.
- Polling re-reads the whole ledger every 5 s (repo default limit: 500 newest rows) instead of only new rows, because a cancel changes an old row. That is fine for the demo. With thousands of rows, use `since` and `cancelled_at` for an incremental feed.
- `errorResponse` / `intParam` live in `owner-data.ts`. If Tasks 07/08/10 write their own RepoError → HTTP mapping, they could move into one shared `src/lib/http.ts` later.
- Task 07 must serve `GET /api/audio/[id]`. The owner screen already links there and hides ▶ when `audio_path` is null.
- `flags.ts` assumes `entries.created_at` is when the spend happened. Entries recorded late (offline queue, Task 12) could make a real repeat toll look far apart, or the other way round.

## Review log
- Round 1: FIXES (1 item: sub-minute Hindi toll reason)
- Round 2: `src/lib/flags.ts` `minutesApart()` replaced by `gapText()`, which words the gap separately per language, so tolls under 30 s apart read "(under 1 min apart)" in English and "(1 मिनट से कम के फ़र्क़ पर)" in Hindi (before, "under 1" leaked into the Hindi text). Added a test in `tests/flags.test.ts` (two ₹850 tolls 20 s apart: exact English and Hindi text, no Latin letters in the Hindi apart from the ₹ amount). Checks: lint and typecheck clean, `Tests 137 passed (137)`, build "Compiled successfully".
- Round 2: APPROVED (reviewer, Opus).
