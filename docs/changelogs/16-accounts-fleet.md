# Task 16: Accounts + fleet (backend)
Agent: builder (Opus) | Branch: task/16-accounts-fleet | Date: 2026-11-29

## What changed
- `src/lib/db.ts`: new `fleets` and `users` tables; `fleet_id` / `driver_id` on trucks, `driver_id` on trips, `driver_user_id` on entries, all added with `ALTER TABLE ADD COLUMN` only when missing (`migrate()` runs on every start). A v1 database (owners/trucks/drivers, no fleets) is adopted once in one transaction: the demo names get the demo usernames, PINs and join code `DEMO42`; any other row gets `owner<id>` / `driver<id>` with an unknown random PIN. No row is rebuilt or deleted. One truck per driver is a partial unique index.
- `src/lib/seed-data.ts`: demo accounts ramesh/1234 (Ramesh Transport, DEMO42), raju/1111 (te, TS08 UA 4521), suresh/2222 (hi, AP39 TB 7788); `DEMO_LOGINS` for the demo buttons.
- `src/lib/auth/*` (new): `pin.ts` scrypt with a per-user salt; `session.ts` HMAC-SHA256 token in the `gk_session` cookie (httpOnly, SameSite=Lax, Secure only over HTTPS, 30 days), secret created once at `${DATA_DIR}/session.secret`; `lockout.ts` 5 wrong PINs lock the username for 60 s; `guard.ts` `requireUser` (401 / 403 removed / 403 wrong_role) and `truckAccess` (404 other fleet, 403 not your truck); `validate.ts`, `views.ts`, `signin.ts`, `http.ts`.
- `src/lib/repo.ts`: accounts, assign/unassign, remove driver (status `removed`, truck unassigned, rows kept), add truck, start trip (409 when one is open), fleet-scoped listings.
- New routes `src/app/api/auth/{owner-signup,driver-join,login,logout,demo}`, `src/app/api/me`, `src/app/api/fleet/**`.
- Existing routes now need a session: `/api/trucks`, `/api/entries/list`, `/api/summary`, `/api/settle`, `/api/audio/:id`, `/api/entries/:id` (cancel), `/api/entries/duplicate`, `/api/driver/:truckId`, `POST /api/entries` (driver only, own truck, open trip). `/api/health` and `/api/config` stay public.
- `src/lib/owner-data.ts`: fleet scope for cards and the ledger; new error codes map to 409.

### API
| Method + path | Who | Result |
|---|---|---|
| POST `/api/auth/owner-signup` | anyone | 201 `{ user, fleet }` + cookie; 400; 409 username_taken |
| POST `/api/auth/driver-join` | anyone | 201 `{ user, fleet }` + cookie; 404 bad_join_code |
| POST `/api/auth/login` | anyone | `{ user, fleet }` + cookie; 401 wrong_pin; 429 locked; 403 removed |
| POST `/api/auth/demo` | anyone | `{ as: owner \| raju \| suresh }` → same as login |
| POST `/api/auth/logout` | anyone | clears cookie |
| GET / PATCH `/api/me` | signed in | `{ user, fleet, truck, trip }` / `{ lang }` |
| GET `/api/fleet` | owner | `{ fleet, drivers, trucks }` |
| POST `/api/fleet/trucks` | owner | 201 `{ truck }`; 409 plate_taken |
| PATCH `/api/fleet/trucks/:id` | owner | `{ driverId \| null }` → `{ truck }`; 409 driver_removed |
| POST `/api/fleet/drivers/:id/remove` | owner | `{ driver }` status removed |
| POST `/api/fleet/trips` | owner | 201 `{ trip }`; 409 trip_open |

## How to verify
- `npm run lint && npm run typecheck && npm test && npm run build` → all green.
- `DATA_DIR=<temp> npx next start -p 3016` (no `.env`), then curl: `/api/me` 401; `POST /api/auth/demo {"as":"owner"}` → Set-Cookie `gk_session=…; HttpOnly; SameSite=Lax; Max-Age=2592000`, `/api/me` shows DEMO42; owner sign-up → new join code; driver join → assign truck → start trip (second start 409); other owner gets 404 on the demo ledger and settle; removed driver gets 403; 5 wrong PINs → 429. Done on 29 Nov, all as expected.

## Tests
- Added `tests/auth-fleet.test.ts` (17 tests): sign-up, join, login, logout, demo; wrong PIN 401 and lockout 429; removed driver 403; bad join code 404; owner A cannot see owner B's fleet, trucks, entries, summary, clips, trips or settle; driver cannot post to another truck; assign / unassign / move; remove keeps ledger; trip 409; v1 database migration keeps data; session secret created once and reused.
- Added `tests/support/session.ts` (signed cookie helper). Updated `entries-api`, `entry-cancel-api`, `owner-api`, `settle`, `summary` tests to sign in, and `repo` tests for the v2 columns (assertions unchanged otherwise).
- Result: 548 passed, 0 failed (18 files).

## Out of scope / follow-ups
- The current `/driver` and `/owner` pages call the guarded APIs without a sign-in screen, so they show 401 until Task 17 (sign-in UI) and Task 18 (screens on `/api/me`) land.
- `resetDemoData()` (for Task 11) wipes every fleet and account, not just the demo one; Task 11 should limit it to the demo fleet before exposing it.
- Sessions are stateless: logout clears the cookie, but a copied token stays valid until it expires (a removed driver is still cut off at once, because every request re-reads the user).
- Lockout counters live in memory and reset on restart.

## Review log
- Round 1: APPROVED (orchestrator review: diff, auth code, tests 548/548, authorship; reviewer agent skipped at Goutham's request to save tokens).
