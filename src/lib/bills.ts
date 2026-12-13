// Bills paid two ways ("diesel 1500: 500 cash, 1000 UPI"): the parts stay separate
// entries (each payer counts right), and a list of bill numbers beside them says which
// belong together. These helpers keep that list honest as entries come and go.
import type { ParsedEntry, ParseResult, PaymentMode } from "@/lib/types";

export type Bills = readonly (number | null)[];

/** The tags only when they still line up with the entries, with lone tags cleared; else undefined. */
export function validBills(entries: readonly unknown[], bills: Bills | undefined): (number | null)[] | undefined {
  if (!bills || bills.length !== entries.length) return undefined;
  const count = new Map<number, number>();
  for (const b of bills) if (b !== null) count.set(b, (count.get(b) ?? 0) + 1);
  const clean = bills.map((b) => (b !== null && (count.get(b) ?? 0) >= 2 ? b : null));
  return clean.some((b) => b !== null) ? clean : undefined;
}

/** Keeps the tags of the entries that stay. */
export function keepBills(bills: Bills | undefined, keep: (index: number) => boolean): (number | null)[] | undefined {
  return bills ? bills.filter((_, i) => keep(i)) : undefined;
}

/** One unit per bill (its parts) or per entry on its own, in the order first said. */
export function billUnits<T>(items: readonly T[], bills: Bills | undefined): T[][] {
  const tags = validBills(items, bills);
  if (!tags) return items.map((e) => [e]);
  const units: T[][] = [];
  const byBill = new Map<number, T[]>();
  items.forEach((item, i) => {
    const b = tags[i];
    if (b === null) units.push([item]);
    else if (byBill.has(b)) byBill.get(b)!.push(item);
    else {
      const unit = [item];
      byBill.set(b, unit);
      units.push(unit);
    }
  });
  return units;
}

/** The bill as one entry: its category, the total, the first part's details; payment "unknown" (see the parts). */
export function billTotal(parts: readonly ParsedEntry[]): ParsedEntry {
  const first = parts[0];
  if (parts.length === 1) return first;
  return { ...first, amount_inr: parts.reduce((a, p) => a + p.amount_inr, 0), payment_mode: "unknown" };
}

/** A saved row that may be part of a bill. */
interface BillRow {
  id: number;
  bill_id?: number | null;
  amount_inr: number;
  status?: string;
  flags?: readonly unknown[];
}

/**
 * Saved rows for a list: the parts of one bill (same bill_id and status) become one row
 * where its first part stood, with the total and `parts` for "₹500 cash + ₹1,000 UPI".
 * A bill with only one part left (the other cancelled) shows as that part.
 */
export function mergeBills<T extends BillRow>(rows: readonly T[]): (T & { parts?: T[] })[] {
  const key = (r: T) => `${r.bill_id}:${r.status ?? ""}`;
  const groups = new Map<string, T[]>();
  for (const r of rows) {
    if (r.bill_id == null) continue;
    const g = groups.get(key(r));
    if (g) g.push(r);
    else groups.set(key(r), [r]);
  }
  const out: (T & { parts?: T[] })[] = [];
  const shown = new Set<string>();
  for (const r of rows) {
    const g = r.bill_id == null ? undefined : groups.get(key(r));
    if (!g || g.length < 2) {
      out.push(r);
      continue;
    }
    if (shown.has(key(r))) continue;
    shown.add(key(r));
    const parts = [...g].sort((a, b) => a.id - b.id);
    const merged: T & { parts?: T[] } = { ...parts[0], amount_inr: parts.reduce((a, p) => a + p.amount_inr, 0), parts };
    if (Array.isArray(parts[0].flags)) (merged as BillRow).flags = parts.flatMap((p) => [...(p.flags ?? [])]);
    out.push(merged);
  }
  return out;
}

type Correction = NonNullable<ParseResult["correction"]>;

/** A bill said again whose shares do not add up to the total said with them. */
export function partsMismatch(fix: Correction): boolean {
  return !!fix.parts?.length && fix.parts.reduce((sum, p) => sum + p.amount_inr, 0) !== fix.value;
}

/** Numbers each unit of two or more parts as one bill; undefined when there is none. */
export function tagUnits(units: readonly (readonly unknown[])[]): (number | null)[] | undefined {
  let n = 0;
  const tags = units.flatMap((u) => {
    if (u.length < 2) return [null];
    n += 1;
    return u.map(() => n);
  });
  return n ? tags : undefined;
}

/**
 * A bill (its parts) or a lone entry, changed by a correction. Null when the change does not
 * fit, or for a lone entry with no shares said (the caller changes that one directly).
 * - Shares said again ("750 cash, 1250 UPI"): they become the parts; the kind of spend,
 *   place and the rest stay, litres and who was paid only on the first part.
 * - A new amount with a payment that one part has ("cash wala 1000 tha"): that part.
 * - A new total: the last part takes the difference; when that is not possible the bill
 *   becomes one entry of the new total with the payment open.
 * - One payment for all ("sab UPI tha"): one entry of the total.
 * - A kind of spend or a place: every part; litres: the first part.
 */
export function fixBill(parts: readonly ParsedEntry[], fix: Correction, paymentSaid?: PaymentMode): ParsedEntry[] | null {
  const first = parts[0];
  if (!first) return null;
  const v = fix.value;
  if (fix.parts?.length) {
    if (partsMismatch(fix) || fix.parts.some((p) => !Number.isSafeInteger(p.amount_inr) || p.amount_inr <= 0)) return null;
    return fix.parts.map((p, i) => ({
      ...first,
      ...(i > 0 ? { quantity: null, unit: null, counterparty: null } : {}),
      amount_inr: p.amount_inr,
      payment_mode: p.payment_mode,
    }));
  }
  if (parts.length < 2) return null;
  const total = parts.reduce((sum, p) => sum + p.amount_inr, 0);
  switch (fix.field) {
    case "amount_inr": {
      if (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0) return null;
      const named = paymentSaid && paymentSaid !== "unknown" ? parts.map((p) => p.payment_mode === paymentSaid) : [];
      if (named.filter(Boolean).length === 1) return parts.map((p, i) => (named[i] ? { ...p, amount_inr: v } : p));
      const rest = total - parts[parts.length - 1].amount_inr;
      if (v > rest) return parts.map((p, i) => (i === parts.length - 1 ? { ...p, amount_inr: v - rest } : p));
      return [{ ...first, amount_inr: v, payment_mode: "unknown" }];
    }
    case "payment_mode":
      return typeof v === "string" ? [{ ...first, amount_inr: total, payment_mode: v as PaymentMode }] : null;
    case "category":
      return typeof v === "string" ? parts.map((p) => ({ ...p, category: v as ParsedEntry["category"] })) : null;
    case "place":
      return typeof v === "string" && v.trim() ? parts.map((p) => ({ ...p, place: v.trim() })) : null;
    case "quantity":
      return typeof v === "number" && v > 0
        ? parts.map((p, i) => (i === 0 ? { ...p, quantity: v, unit: p.unit ?? (p.category === "diesel" ? "litre" : null) } : p))
        : null;
    default:
      return null;
  }
}
