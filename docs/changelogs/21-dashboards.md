# Task 21: Informative dashboards + truck names + polish
Agent: builder (Opus) | Branch: task/21-dashboards | Date: 2026-11-30
## What changed
- src/lib/db.ts, src/lib/seed-data.ts: nullable `trucks.name` column added in place (ALTER only when missing); seed names TS08 UA 4521 → "Lakshmi", AP39 TB 7788 → "Bahubali"; an old volume gets the seed names once, when the column is first added.
- src/lib/repo.ts: `Truck.name`, `truck_name` on ledger rows, `cleanTruckName` (trimmed, spaces collapsed, ≤ 24 chars, "" → null) and `renameTruck`; `istDayStart` now comes from dashboard.ts (one rule).
- src/lib/auth/views.ts, src/app/api/driver/[truckId]/route.ts: `name` on every truck view (/api/me, /api/fleet, /api/trucks via Truck rows, driver header).
- src/app/api/fleet/trucks/[id]/route.ts: PATCH accepts `{ name }` and/or `{ driverId }` (owner only), applied in one transaction.
- src/lib/dashboard.ts (new, pure): spend by IST day / by category, totals, share, diesel tone (amber > 90 %, red over), trip day, chart scale (`niceMax`, `barHeights`).
- src/lib/overview.ts (new, server): `driverOverview` and `ownerOverview`; routes GET /api/driver/overview (signed-in driver, own truck only) and GET /api/owner/overview (owner, own fleet).
- src/components/ui/Dash.tsx (new): SectionLabel, Panel (1px border at 8 % of --gk-text), Meter, TruckTitle (name over mono plate), BarList, timeAgo / clockTime via Intl.
- src/components/driver/DriverDashboard.tsx (new) + DriverScreen.tsx (render only): compact header (driver, truck name, plate), trip + cash card (from → to, km, day N, cash with you, advance/spent/left bar), mic unchanged as the hero, then today's spend by category, diesel used vs allowed, last 5 entries with ▶ for clips. Voice capture and dialogue code untouched; `data-testid="driver-balance"` kept.
- src/components/owner/OwnerScreen.tsx, TruckCard.tsx, WeekChart.tsx (new), OwnerContext.tsx: Today tab with KPI tiles (today, this week, open trips, to check), Today's account button, 7-day SVG bar chart with a text alternative, today's spend by category, upgraded truck cards (name + plate, driver, route + trip day + km, spent today, cash with driver, diesel bar with near/over words), recent activity feed (8 entries: driver, truck name, amount, time ago).
- src/components/owner/FleetView.tsx: truck rows show name over plate; edit sheet has a "Truck name" field (Save, empty clears). LedgerTable and SettlePanel show the name when set.
- src/lib/i18n/dict/*.ts: 21 new keys in all 10 languages.
## How to verify
- `npm test` → 26 files, 646 tests pass; `npm run lint`, `npm run typecheck`, `npm run build` green.
- `next start -p 3021` with a temp DATA_DIR and no .env → sign in as Driver Raju: name "Lakshmi" over TS08 UA 4521, trip card, cash bar, mic, today's bars, diesel 120 of 142 L, recent list. Owner → Today shows KPIs, chart, categories, cards, feed; Fleet → tap Lakshmi → rename.
- Screenshots (360×780): scratchpad/shots21/01–08 (driver en, full page, Telugu, Hindi, owner Today, full page, Fleet, edit sheet).
## Tests
- Added tests/dashboard.test.ts (13 tests): pure maths (day buckets, category totals, share, diesel tone, trip day, chart scale), truck name views + PATCH rules + one-transaction rollback + migration backfill, driver overview (own trip only, cancelled left out, driver-only, no truck), owner overview (owner-only). Result: 646/646 pass.
## Out of scope / follow-ups
- The trip "progress" on owner cards is the trip day and distance, not GPS; there is no live location.
- Add-truck sheet has no name field; name a truck from its edit sheet after adding it.
- The recent-entries ▶ on the driver dashboard plays one clip at a time per row (no shared player).
## Review log
- Round 1: APPROVED (orchestrator review incl. screenshots; reviewer agent skipped to save tokens).
