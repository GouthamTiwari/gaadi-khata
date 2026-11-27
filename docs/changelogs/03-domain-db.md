# Task 03: Domain + DB
Agent: builder (Opus) | Branch: task/03-domain-db | Date: 2026-11-27
## What changed
- `src/lib/money.ts` (pure, safe to import in client components):
  - `formatInr(n)` → `₹1,50,000` via `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })`. Negative balances show as `-₹1,400`. Throws `RangeError` on fractions/NaN/Infinity so a float never reaches the screen silently.
  - `isRupees`, `assertRupees(n)` (safe integer > 0), `assertRupeesOrZero(n)` (for freight at settlement), `sumRupees`, `balance(advance, spends)` (`spends` = one total or a list).
  - `categoryEffect(category)` and `computeTripMoney(advance, confirmedLines, freightAtClose)`: the single place the balance rule lives (see "Money rules" below).
- `src/lib/seed-data.ts`: PROJECT_CONTEXT §3 seed as plain data (Ramesh Transport; TS08 UA 4521, 3.5 km/l stored as `mileage_kmpl_x10 = 35`, Hyderabad → Nagpur 500 km, Raju/te; AP39 TB 7788, 3.0 km/l = 30, Nizamabad → Vijayawada 420 km, Suresh/hi; ₹10,000 advance each).
- `src/lib/db.ts` (server only):
  - `SCHEMA_SQL`: `owners`, `trucks`, `drivers`, `trips`, `entries` with the columns from TASKS.md, all `STRICT` tables so SQLite itself refuses a fractional amount. Every `*_inr` column is `INTEGER` with `CHECK` (> 0 for entries, >= 0 for trip advance/freight). Category, payment mode, lang and status have `CHECK ... IN (...)` lists built from the `types.ts` constants. Extra columns beyond TASKS.md: `trucks.owner_id`, `trips.opened_at`, `entries.cancelled_at` (audit time of cancel). Timestamps are INTEGER epoch milliseconds (UTC). The only `REAL` column is `entries.quantity` (litres, not money).
  - `openDb(path)`: creates the folder, `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, applies the schema, seeds when `owners` is empty (`seedIfEmpty`). Used by tests with `':memory:'` or a temp file.
  - `getDb()`: one shared connection at `${DATA_DIR || './data'}/gaadi-khata.sqlite`, kept on `globalThis.__gaadiKhataDb` so Next.js dev hot reload does not open a new connection per reload. Empty `DATA_DIR` counts as unset. Opened lazily (importing the module touches nothing). `closeDb()` resets it (for tests that switch `DATA_DIR`). `dataDir()` exported for routes that save audio.
- `src/lib/repo.ts`: all queries. Every function takes the DB as its **last** argument, defaulting to `getDb()`, so routes call `listTrucks()` and tests call `listTrucks(db)`. Readers return `null` when missing; writers throw `RepoError` with `code` = `not_found` (404) | `invalid` (400) | `trip_closed` / `already_closed` (409).
  - Reads: `listTrucks()` (one `TruckSummary` per truck: truck, driver, current trip, totals, `balanceInr`, `todaySpendInr` since midnight IST), `getDriverView(truckId)` (truck, driver, open trip or else latest closed trip, totals, `balanceInr`), `getTruck`, `getTrip`, `getEntry`, `getTripTotals(tripId)`, `listEntries({ truckId?, tripId?, since?, status?, limit? })` (newest first, joined `truck_plate` + `driver_name`, cancelled rows included unless `status` is given), `findRecentDuplicate(truckId, category, amount, withinMs)` (confirmed only), `spendSince(truckId, sinceMs)`, `istDayStart(now)`.
  - Writes: `insertConfirmedEntries(tripId, entries, transcript, audioPath|null)` validates every entry first (known category and payment mode, `assertRupees`, quantity positive or null, text fields trimmed, empty → null) and writes all-or-nothing in one transaction; driver and truck come from the trip; rejects closed trips. `audioPath` must be a plain relative path inside `DATA_DIR` (`isSafeAudioPath`: no `..`, no absolute/drive paths, only `[A-Za-z0-9_-./]`) because Task 07 streams it back. `cancelEntry(id)` sets `status = 'cancelled'` + `cancelled_at`, never deletes; idempotent; refused on a closed trip. `closeTrip(tripId, freightInr)` stores freight (integer >= 0), sets `closed`/`closed_at`; second close → `already_closed`.
  - `resetDemoData()`: **demo only.** Deletes every row in every table, resets AUTOINCREMENT counters and re-inserts the seed (ids start at 1 again). This is the only delete in the codebase. Returns `{ audioPaths }` so the Task 11 route can remove the clip files.
- `tests/money.test.ts`, `tests/repo.test.ts`: new (see Tests).

### Money rules (balance and trip totals)
Only **confirmed** entries count; cancelled ones are ignored everywhere.

| Category | Effect | Driver balance | Trip totals field |
|---|---|---|---|
| `diesel`, `toll`, `loading_unloading`, `repair`, `food`, `police_rto`, `parking`, `other` | spend | − amount | `spendsInr`, `spendsByCategory` |
| `driver_advance` | top-up of the advance (extra cash handed to the driver) | + amount | `advanceTopUpsInr` (part of `totalAdvanceInr`) |
| `freight_received` | owner's income | **no change** | `freightEntriesInr` |

- `totalAdvanceInr = trip.advance_inr + advanceTopUpsInr`
- `balanceInr = totalAdvanceInr − spendsInr` (negative = driver paid from his own pocket)
- `freightReceivedInr = freightEntriesInr + trip.freight_inr` where `trip.freight_inr` is the amount the owner enters at `closeTrip` (freight not already logged by voice; 0 while open). Task 10's settle formula ("due either way") should build on these fields.

## How to verify
- `npm ci` → 0 vulnerabilities.
- `npm run lint` → clean. `npm run typecheck` → clean. `npm test` → `Tests 52 passed (52)`.
- No servers or routes in this task; nothing imports `db.ts` yet, so the app's runtime behaviour is unchanged.

## Tests
- Added `tests/money.test.ts` (formatInr incl. `₹1,50,000`, `₹11,400`, `₹1,25,00,000`, `-₹1,400`, fraction rejection; assertRupees accept/reject table; balance; categoryEffect; computeTripMoney with advance, freight and top-up) and `tests/repo.test.ts` (in-memory DBs; temp-file DBs under the OS temp folder for the reopen and `getDb()` tests, never `./data`). Acceptance items covered: seed loads 2 trucks, 2 drivers, 2 open trips with advance 10000; balance −1400 after 11,400 against 10,000; cancel keeps the row as `cancelled` and drops it from the balance; insert into a closed trip throws; no `REAL` money column (checked both in `SCHEMA_SQL` text and with `PRAGMA table_info`). Extra: SQLite refuses `11400.5` directly; all-or-nothing insert; invalid category/mode/quantity/empty list; unsafe audio paths; freight does not reduce balance and driver_advance raises it; close twice; duplicate window (90 s found, 121 s not, other truck/category/amount not, cancelled not); listEntries filters and order; today's spend uses IST midnight and excludes freight/advance; reset re-seeds and returns audio paths; `getDb()` singleton under a temp `DATA_DIR`.
- Result: `Test Files  3 passed (3)` / `Tests  52 passed (52)` (includes the 3 smoke tests from Task 01).

## Out of scope / follow-ups
- **`driver_advance` meaning is my interpretation:** the category name says "advance to the driver", so it is treated as a top-up that raises the balance. Seed case pc017 ("advance 5000 diya Ramesh ko, phone pe") could also be read as the driver paying someone an advance. If the orchestrator wants it to be a spend instead, change one line in `categoryEffect` and the related tests.
- **No `openTrip()`:** after `closeTrip`, the truck has no open trip, so the driver screen cannot record until `resetDemoData()`. Fine for the demo; add a "start new trip" function if time allows.
- **Audio path convention for Task 07:** store `audio_path` relative to `DATA_DIR` (e.g. `audio/<clipId>.webm`) and join with `dataDir()` when streaming. Since one utterance can produce several entries, pick the clip name before calling `insertConfirmedEntries` (all entries from one utterance share the clip).
- **`listEntries({ since })` takes epoch milliseconds**; routes must parse the query string to a number.
- `formatInr` throws on fractions by design; client code must pass integers (all stored values are).
- `getDb()` keeps the connection for the process lifetime and never closes it on shutdown; WAL is checkpointed by SQLite automatically. Acceptable for one container.

## Review log
- Round 1: APPROVED (reviewer, Opus). No failure modes found; driver_advance/freight balance rule judged consistent with PROJECT_CONTEXT §3.
