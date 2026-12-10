# Task 27: trip money: bhaada check, driver pay, diesel savings reward, the owner's diesel switch
Agent: builder (Opus) | Branch: finals/prep | Date: 2026-12-11
## What changed
- `src/lib/bhaada.ts` (pure) and `src/lib/ask/bhaada-answer.ts`: will a load pay? Reads *"Lakshmi Pune se Indore 700 km, 32,000 bhaada, return khaali, 3 din, 5% commission"* in ten languages (numbers with digits, "32 hazar", "1.5 lakh"; a truck by name, plate end or "MH12"). Costs from the fleet's own numbers: truck mileage, diesel price from its own fills, tolls, repairs and road costs per km from trips settled in 120 days, bhatta, the truck's monthly fixed cost, broker commission solved for. Verdict (good, only just, loss), lowest price without loss, price for 10%, every part, and what was assumed. No bhaada said: the price to ask for. Wired into Ask your khata (`answer.ts`, `/api/owner/ask` takes `bhaada`); `BhaadaCheck.tsx` has the form and the card; spoken in ten languages (`ask-phrases.ts`).
- `src/lib/pay.ts`, `repo.ts`, `settle.ts`: the owner's trip money rules (daily bhatta; reward share 0/25/50%; diesel check on/off with 0/10/20% margin) on `fleets`. A trip's pay: bhatta = days × rate; reward = litres saved (at most 20% of what the trip needs) × the trip's own price × share. Fills without litres, or at an impossible price, count at the trip's price. Live while open (the settle preview equals the result), fixed in `trips` columns at settlement. Due = cash with driver − pay; earning = freight − spends − pay (also in Reports and Ask).
- `/api/fleet/rules`, `MoneyRules.tsx` (Fleet tab); `trucks.fixed_monthly_inr` with a form in the truck sheet.
- `/api/driver/ack`, `DriverPay.tsx`, `overview.ts`, `pay-phrases.ts`: the driver's "My pay" card, read out in his language; after settlement "Did you get this money?", shown to the owner in `SettlePanel.tsx`. Only his own trips.
- `flags.ts`, `owner-data.ts`: the diesel check follows the owner's switch and margin and says "check the tyres, air filter and load first".
- `sample-fleet.ts`, `db.ts`, `seed-data.ts`: the sample fleet has ₹500/day bhatta, 50% reward, +10% diesel check and truck costs; its history trips are settled with pay. Applied with the history or a reset, and once for an older database; never again on a restart.
- 75 labels in ten dictionaries. `docs/WHY.md`: why each feature works this way, for the presentation.
## How to verify
- `npm run check` → 1,067 tests pass.
- Owner (sample fleet) → Today → type *"Lakshmi Pune se Indore 700 km, 32,000 bhaada, return khaali"* → "Loses money" with prices and parts. Fleet → Trip money rules → switch the diesel check off and on.
- Driver Raju → **My pay**. Owner settles Lakshmi's trip → Raju sees "Trip settled", the reward and "Did you get this money?" → **Yes, I got it** → the owner's settled trip says "Driver says: money received".
## Tests
- New `tests/trip-money.test.ts` (36): reward maths, the cap, fills without litres, impossible prices, rules checking, the diesel switch and margin, bhaada maths and reading (and leaving other questions alone), pay at settlement, preview = result, rules changed after settlement, who may answer, the routes, the sample rules surviving a restart. Changed: flag wording in `flags.test.ts`, `owner-api.test.ts`; settlement fields in `settle.test.ts`.
- Checked in the browser (dev server): the rules card and switch, a spoken-style bhaada question, Raju's pay card, settlement and his answer.
## Out of scope / follow-ups
- Not tried on the phone with voice yet.
- The bhaada check has no diesel price service: a new fleet's price is assumed (and says so) until a fill with litres is recorded.
- The driver cannot yet ask for his pay by voice; he taps 🔊.
## Review log
- Round 1 (a fresh reviewer): FIXES, 6 findings, all fixed: a fill without litres looked like saved diesel; the settle preview left the reward out; "4521 ka bhaada kitna aaya" was taken for a bhaada check; a km figure could match a plate; the settled card hid during the next trip and the owner could wait for an answer never asked; the sample rules came back on every restart.
- Round 2 (the same reviewer): APPROVED. Noted, not blocking: "32000 bhaada mila hai" (a statement) gets the "say the km" hint; litres said too low but at a believable price still earn the capped reward, with the owner warned.
