// Money helpers shared by server and browser code (no I/O, no DB imports).
// Every amount in the app is a whole number of rupees, stored as an INTEGER.

import type { Category } from "@/lib/types";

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
 * Driver's cash in hand: advance minus spends. Negative means the driver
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
 * - "spend":   money the driver paid out of his advance (diesel, toll, food, ...).
 *              Lowers the driver's balance.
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

/** Minimal shape needed to total up a trip's entries. */
export interface MoneyLine {
  category: Category;
  amount_inr: number;
}

export interface TripMoney {
  /** Advance given when the trip opened. */
  advanceInr: number;
  /** Sum of confirmed `driver_advance` entries (top-ups during the trip). */
  advanceTopUpsInr: number;
  /** advanceInr + advanceTopUpsInr. */
  totalAdvanceInr: number;
  /** Sum of every confirmed spend (all categories except driver_advance and freight_received). */
  spendsInr: number;
  /** Spend total per spend category (only categories that appear). */
  spendsByCategory: Partial<Record<Category, number>>;
  /** Sum of confirmed `freight_received` entries recorded by voice. */
  freightEntriesInr: number;
  /** Freight the owner typed in when closing the trip (0 while open). */
  freightAtCloseInr: number;
  /** freightEntriesInr + freightAtCloseInr. */
  freightReceivedInr: number;
  /** Driver's cash in hand: totalAdvanceInr − spendsInr. Freight never changes it. */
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
  let spendsInr = 0;
  let freightEntriesInr = 0;
  const spendsByCategory: Partial<Record<Category, number>> = {};

  for (const line of lines) {
    assertRupees(line.amount_inr);
    const effect = categoryEffect(line.category);
    if (effect === "advance") {
      advanceTopUpsInr += line.amount_inr;
    } else if (effect === "income") {
      freightEntriesInr += line.amount_inr;
    } else {
      spendsInr += line.amount_inr;
      spendsByCategory[line.category] = (spendsByCategory[line.category] ?? 0) + line.amount_inr;
    }
  }

  const totalAdvanceInr = advanceInr + advanceTopUpsInr;
  return {
    advanceInr,
    advanceTopUpsInr,
    totalAdvanceInr,
    spendsInr,
    spendsByCategory,
    freightEntriesInr,
    freightAtCloseInr,
    freightReceivedInr: freightEntriesInr + freightAtCloseInr,
    balanceInr: balance(totalAdvanceInr, spendsInr),
  };
}
