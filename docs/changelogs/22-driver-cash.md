# Task 22: Driver cash: only what the driver pays, and a clear "owner owes you"
Agent: builder (Opus) | Branch: task/22-driver-cash | Date: 2026-11-30

## The rule
A confirmed spend lowers the **driver's cash** only when he paid it himself.

| payment_mode | who paid | driver's cash |
|---|---|---|
| `cash`, `upi`, `unknown` (not said: assume his pocket) | driver | goes down |
| `fastag` (owner's wallet), `card` (owner's fuel card), `bank_transfer` (owner's bank) | owner | no change |
| `credit` (udhaar, paid later) | nobody yet: the owner still has to pay | no change |

- `spendsInr` = every confirmed spend, whoever paid. Total spent, spend by category, flags, the spoken summary and trip earning still use it.
- `driverPaidInr` = cash + UPI + unknown; `ownerPaidInr` = FASTag + card + bank transfer; `creditInr` = credit.
- `cashWithDriverInr = totalAdvanceInr − driverPaidInr` (`balanceInr` is kept as the same number for older callers).
- Settlement: due = cash with driver. Positive → the driver returns it; negative → the owner pays the driver that much. Credit is listed as "Still to pay (credit)" for the owner and is never part of what the driver owes.
- Screens never show a negative cash amount: below zero they show "Owner owes you ₹X" (driver) or "You owe {driver} ₹X" (owner), in amber, not red.

**Worked example.** Advance ₹10,000. Diesel ₹4,500 cash, toll ₹850 FASTag, food ₹220 UPI, new tyre (category repair) ₹6,000 credit.
- Total spent = 4,500 + 850 + 220 + 6,000 = **₹11,570**
- Driver paid = 4,500 + 220 = ₹4,720 → cash with driver = 10,000 − 4,720 = **₹5,280** (driver returns ₹5,280 at settlement)
- Paid by owner = **₹850**; still to pay on credit = **₹6,000**
- Goutham's case: advance ₹10,000, driver paid ₹35,900 → cash −₹25,900 → the screen says "Owner owes you ₹25,900" and "You spent ₹25,900 more than your advance".

## What changed
- src/lib/money.ts: `payerOf(payment_mode)` (driver / owner / credit), `MoneyLine.payment_mode` (optional; missing = not said = driver), new `TripMoney` fields `driverPaidInr`, `ownerPaidInr`, `creditInr`, `cashWithDriverInr`; `cashStanding()` turns a cash number into "with driver ₹X" / "owner owes ₹X" (never negative).
- src/lib/repo.ts: `getTripTotals` reads `payment_mode`, so every trip total (driver header, /api/me, /api/trucks, /api/fleet, settle) uses the new rule.
- src/lib/settle.ts: cash with driver = total advance − driver paid; settlement also returns the three payer totals.
- src/lib/overview.ts: driver dashboard bar is advance vs driver-paid; owner-paid and credit returned apart.
- src/components/driver/DriverDashboard.tsx, DriverScreen.tsx, DriverSheet.tsx: "Cash with you ₹X" or "Owner owes you ₹X" + hint, amber meter when over, small "Paid by owner (FASTag/card)" and "On credit" lines; the Saved view shows the same wording instead of "New balance −₹X".
- src/components/owner/cash-label.ts (new, pure), TruckCard.tsx, SettlePanel.tsx: "Cash with driver ₹X" or "You owe {driver} ₹X"; settle rows add Paid by driver, Paid by owner, Still to pay (credit).
- src/lib/i18n/dict/*.ts: 8 new keys in all 10 languages; unused `entry.newBalance` removed.
- summary.ts / summarySpeech: unchanged; the spoken summary only says spends and flags (all spends), never the cash balance, so it can not say a negative amount.

## How to verify
- `npm test` (27 files, 660 tests), `npm run lint`, `npm run typecheck`, `npm run build` → green.
- `next start -p 3022` with a temp DATA_DIR, no .env, entries added through POST /api/entries:
  - Raju (worked example above): "Cash with you ₹5,280", bar Advance ₹10,000 / Spent ₹4,720 / Left ₹5,280, "Paid by owner (FASTag/card) ₹850", "On credit ₹6,000"; Spent today ₹11,570.
  - Suresh (diesel ₹35,900 cash + toll ₹1,200 FASTag): "Owner owes you ₹25,900" in amber, "You spent ₹25,900 more than your advance", Left ₹0.
  - Owner Today: Lakshmi "Cash with driver ₹5,280"; Bahubali "You owe Suresh ₹25,900".
- Screenshots (360×780): scratchpad/shots22/01-driver-cash-with-you.png, 02-driver-owner-owes-you.png, 03-owner-today.png, 04-owner-today-full.png.

## Tests
- tests/money.test.ts: cash/UPI/unknown reduce cash; FASTag/card/bank transfer/credit do not; Goutham's −25,900 case; `payerOf`, `cashStanding`.
- tests/settle.test.ts: the worked example above (5,280 / 850 / 6,000 / 11,570) and the owner-pays case.
- tests/ui-screens.test.ts: `cashLabel` ("Cash with driver" / "You owe Raju" / "You owe the driver", Hindi).
- tests/dashboard.test.ts: driver overview with a FASTag toll (bar spent 11,620, owner-paid 850; today still 12,470).
- Updated tests that assumed every spend came from the driver's cash (repo, auth-fleet migration, entry-cancel now uses a cash toll).
- Result: 660/660 pass.

## Out of scope / follow-ups
- API fields `balanceInr` / `balanceText` still carry the signed number (e.g. "-₹1,400") for compatibility; no screen renders `balanceText` any more.
- A FASTag recharge paid by the driver in cash is still a "fastag" spend in the parser; the driver would need to say "cash".

## Review log
- Round 1: APPROVED (orchestrator review incl. screenshots and the settle example 5,280 / 850 / 6,000 / 11,570).
