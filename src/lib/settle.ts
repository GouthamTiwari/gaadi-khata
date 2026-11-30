// Trip settlement maths. Pure (no I/O, no DB imports), so the owner screen
// can preview it as the owner types the freight and the server returns the
// same numbers after closing the trip.
//
// The rule (also in docs/changelogs/10-summary-settle.md):
//   total advance    = trip advance + driver_advance top-ups
//   spends           = every confirmed spend (not advances, not freight), whoever paid
//   driver paid      = spends paid cash, UPI or not said (his own pocket)
//   owner paid       = spends paid by FASTag, card or bank transfer (owner's money)
//   credit           = spends on udhaar: the owner still has to pay these
//   cash with driver = total advance − driver paid     (task 22, see 22-driver-cash.md)
//   freight received = freight_received entries + freight typed in at close
//   trip earning     = freight received − spends       (what the owner made)
//   due:  cash with driver > 0 → the driver returns that much to the owner
//         cash with driver < 0 → the owner pays the driver that much
//         cash with driver = 0 → nothing due
// Freight is the owner's income: it never changes what the driver owes or is
// owed, and freight at close REPLACES the trip's stored close freight (it is
// never added twice).

import { assertRupeesOrZero, type TripMoney } from "@/lib/money";

export type DueDirection = "driver_to_owner" | "owner_to_driver" | "none";

export interface Settlement {
  advanceInr: number;
  advanceTopUpsInr: number;
  totalAdvanceInr: number;
  spendsInr: number;
  driverPaidInr: number;
  ownerPaidInr: number;
  /** Credit (udhaar) the owner still has to pay; never part of what the driver owes. */
  creditInr: number;
  freightEntriesInr: number;
  freightAtCloseInr: number;
  freightReceivedInr: number;
  /** Driver's cash in hand (can be negative: he paid from his own pocket). */
  cashWithDriverInr: number;
  /** Who pays whom when the trip is settled, and how much (always ≥ 0). */
  due: { direction: DueDirection; amountInr: number };
  /** Freight received − spends. Negative means the trip lost money. */
  tripEarningInr: number;
}

/** The TripMoney fields settlement reads (TripTotals from repo.ts satisfies this). */
export type SettlementMoney = Pick<
  TripMoney,
  | "advanceInr"
  | "advanceTopUpsInr"
  | "totalAdvanceInr"
  | "spendsInr"
  | "driverPaidInr"
  | "ownerPaidInr"
  | "creditInr"
  | "freightEntriesInr"
  | "freightAtCloseInr"
>;

/**
 * Settlement for one trip. `freightAtCloseInr` overrides the stored value:
 * pass the number the owner is typing to preview an open trip; leave it out
 * for a closed trip (the stored value is used).
 */
export function computeSettlement(money: SettlementMoney, freightAtCloseInr?: number): Settlement {
  const atClose = freightAtCloseInr ?? money.freightAtCloseInr;
  assertRupeesOrZero(atClose, "freightInr");
  const cashWithDriverInr = money.totalAdvanceInr - money.driverPaidInr;
  const freightReceivedInr = money.freightEntriesInr + atClose;
  return {
    advanceInr: money.advanceInr,
    advanceTopUpsInr: money.advanceTopUpsInr,
    totalAdvanceInr: money.totalAdvanceInr,
    spendsInr: money.spendsInr,
    driverPaidInr: money.driverPaidInr,
    ownerPaidInr: money.ownerPaidInr,
    creditInr: money.creditInr,
    freightEntriesInr: money.freightEntriesInr,
    freightAtCloseInr: atClose,
    freightReceivedInr,
    cashWithDriverInr,
    due: dueFor(cashWithDriverInr),
    tripEarningInr: freightReceivedInr - money.spendsInr,
  };
}

export function dueFor(cashWithDriverInr: number): Settlement["due"] {
  if (cashWithDriverInr > 0) return { direction: "driver_to_owner", amountInr: cashWithDriverInr };
  if (cashWithDriverInr < 0) return { direction: "owner_to_driver", amountInr: -cashWithDriverInr };
  return { direction: "none", amountInr: 0 };
}

/** Largest freight the form accepts (₹99,99,999): a typo guard, not a business rule. */
export const MAX_FREIGHT_INR = 9_999_999;

/**
 * The freight box's text → whole rupees, or null if it is not a plain amount.
 * Accepts digits with Indian or Western commas and spaces ("45,000", "1,50,000").
 * Empty means 0 (no freight at close). Decimals, minus signs and words are refused.
 */
export function parseFreightInput(text: string): number | null {
  const cleaned = text.replace(/[\s,₹]/g, "");
  if (cleaned === "") return 0;
  if (!/^\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isSafeInteger(n) && n <= MAX_FREIGHT_INR ? n : null;
}
