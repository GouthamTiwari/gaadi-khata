// Money helpers shared by server and browser code (no I/O, no DB imports).
// Every amount in the app is a whole number of rupees, stored as an INTEGER.

import type { Category, PaymentMode } from "@/lib/types";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

/**
 * Indian-style rupee text: 150000 → "₹1,50,000", -1400 → "-₹1,400".
 * Negative values are allowed because a balance can go below zero.
 * Throws on fractions so a float never sneaks onto a screen unnoticed.
 */
export function formatInr(n: number): string {
  if (!Number.isSafeInteger(n)) {
    throw new RangeError(`formatInr expects whole rupees, got ${n}`);
  }
  return inrFormatter.format(n);
}

/** True for a whole, positive, safe-integer rupee amount (what every entry must be). */
export function isRupees(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0;
}

/** Throws unless `n` is a whole rupee amount greater than zero. */
export function assertRupees(n: unknown, label = "amount_inr"): asserts n is number {
  if (!isRupees(n)) {
    throw new RangeError(`${label} must be a whole number of rupees above 0, got ${String(n)}`);
  }
}

/** Same as assertRupees but also allows 0 (e.g. no freight recorded at settlement). */
export function assertRupeesOrZero(n: unknown, label = "amount_inr"): asserts n is number {
  if (!(n === 0 || isRupees(n))) {
    throw new RangeError(`${label} must be a whole number of rupees (0 or more), got ${String(n)}`);
  }
}

/** Adds rupee amounts, refusing anything that is not a whole number. */
export function sumRupees(amounts: readonly number[]): number {
  let total = 0;
  for (const a of amounts) {
    assertRupeesOrZero(a);
    total += a;
  }
  return total;
}

/**
 * Driver's cash in hand: advance minus what he paid himself. Negative means the driver
 * has paid out of his own pocket and the owner owes him.
 * `spends` may be one total or a list of amounts.
 */
export function balance(advance: number, spends: number | readonly number[]): number {
  assertRupeesOrZero(advance, "advance");
  const spent = typeof spends === "number" ? sumRupees([spends]) : sumRupees(spends);
  return advance - spent;
}

/**
 * How one confirmed entry moves the trip's money:
 * - "spend":   money paid for the trip (diesel, toll, food, ...). It lowers the
 *              driver's cash only when he paid it himself (see payerOf).
 * - "advance": `driver_advance`, extra cash handed to the driver during the trip.
 *              Raises the driver's balance (it is a top-up of the trip advance).
 * - "income":  `freight_received`, freight paid by the customer. It is the owner's
 *              income for the trip and does NOT change the driver's balance;
 *              it only shows up in trip totals and settlement.
 */
export type MoneyEffect = "spend" | "advance" | "income";

export function categoryEffect(category: Category): MoneyEffect {
  if (category === "driver_advance") return "advance";
  if (category === "freight_received") return "income";
  return "spend";
}

/**
 * Who actually paid a spend, from its payment mode. Only money the driver paid
 * himself comes out of the cash he holds:
 * - "driver": cash, UPI, or not said ("unknown"): assume his own pocket.
 * - "owner":  FASTag (owner's wallet), card (owner's fuel card) or a bank transfer
 *             from the owner. The driver's cash does not move.
 * - "credit": udhaar, to be paid later by the owner. The driver's cash does not move.
 */
export type Payer = "driver" | "owner" | "credit";

export function payerOf(mode: PaymentMode | undefined): Payer {
  if (mode === "fastag" || mode === "card" || mode === "bank_transfer") return "owner";
  if (mode === "credit") return "credit";
  return "driver";
}

/** Minimal shape needed to total up a trip's entries (no payment mode = not said = driver). */
export interface MoneyLine {
  category: Category;
  amount_inr: number;
  payment_mode?: PaymentMode;
}

export interface TripMoney {
  /** Advance given when the trip opened. */
  advanceInr: number;
  /** Sum of confirmed `driver_advance` entries (top-ups during the trip). */
  advanceTopUpsInr: number;
  /** advanceInr + advanceTopUpsInr. */
  totalAdvanceInr: number;
  /** Sum of EVERY confirmed spend, whoever paid (all categories except driver_advance and freight_received). */
  spendsInr: number;
  /** Spend total per spend category (only categories that appear; every payer). */
  spendsByCategory: Partial<Record<Category, number>>;
  /** Spends the driver paid himself: cash, UPI or not said. */
  driverPaidInr: number;
  /** Spends the owner paid directly: FASTag, card, bank transfer. */
  ownerPaidInr: number;
  /** Spends on credit (udhaar), still to be paid by the owner. */
  creditInr: number;
  /** Sum of confirmed `freight_received` entries recorded by voice. */
  freightEntriesInr: number;
  /** Freight the owner typed in when closing the trip (0 while open). */
  freightAtCloseInr: number;
  /** freightEntriesInr + freightAtCloseInr. */
  freightReceivedInr: number;
  /**
   * Driver's cash in hand: totalAdvanceInr − driverPaidInr. Negative means the
   * driver paid more than his advance from his own pocket and the owner owes him.
   */
  cashWithDriverInr: number;
  /** Same number as cashWithDriverInr (older name kept for existing callers). */
  balanceInr: number;
}

/**
 * Totals for one trip from its CONFIRMED lines (callers must drop cancelled
 * entries first). Pure, so the same rule is used by the DB layer, the owner
 * screen and tests.
 */
export function computeTripMoney(
  advanceInr: number,
  lines: readonly MoneyLine[],
  freightAtCloseInr = 0,
): TripMoney {
  assertRupeesOrZero(advanceInr, "advance_inr");
  assertRupeesOrZero(freightAtCloseInr, "freight_inr");

  let advanceTopUpsInr = 0;
  let freightEntriesInr = 0;
  const paid: Record<Payer, number> = { driver: 0, owner: 0, credit: 0 };
  const spendsByCategory: Partial<Record<Category, number>> = {};

  for (const line of lines) {
    assertRupees(line.amount_inr);
    const effect = categoryEffect(line.category);
    if (effect === "advance") {
      advanceTopUpsInr += line.amount_inr;
    } else if (effect === "income") {
      freightEntriesInr += line.amount_inr;
    } else {
      paid[payerOf(line.payment_mode)] += line.amount_inr;
      spendsByCategory[line.category] = (spendsByCategory[line.category] ?? 0) + line.amount_inr;
    }
  }

  const totalAdvanceInr = advanceInr + advanceTopUpsInr;
  const cashWithDriverInr = balance(totalAdvanceInr, paid.driver);
  return {
    advanceInr,
    advanceTopUpsInr,
    totalAdvanceInr,
    spendsInr: paid.driver + paid.owner + paid.credit,
    spendsByCategory,
    driverPaidInr: paid.driver,
    ownerPaidInr: paid.owner,
    creditInr: paid.credit,
    freightEntriesInr,
    freightAtCloseInr,
    freightReceivedInr: freightEntriesInr + freightAtCloseInr,
    cashWithDriverInr,
    balanceInr: cashWithDriverInr,
  };
}

/**
 * How a cash-with-driver number is shown: never as a negative amount.
 * ≥ 0 → "cash with driver ₹X"; < 0 → "owner owes the driver ₹X" (X positive).
 */
export function cashStanding(cashWithDriverInr: number): { kind: "with_driver" | "owner_owes"; amountInr: number } {
  return cashWithDriverInr < 0
    ? { kind: "owner_owes", amountInr: -cashWithDriverInr }
    : { kind: "with_driver", amountInr: cashWithDriverInr };
}
