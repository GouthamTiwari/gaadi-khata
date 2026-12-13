// How a saved row was paid, in words: one mode, or each part of a bill paid two ways.
import { paymentKey } from "@/components/driver/labels";
import type { Translate } from "@/lib/i18n/core";
import { formatInr } from "@/lib/money";
import type { OwnerEntry } from "@/lib/owner-data";

/** A ledger row, or one bill paid two ways with its parts. */
export type BillEntry = OwnerEntry & { parts?: OwnerEntry[] };

/** "UPI", or "₹500 Cash + ₹1,000 UPI" for a bill paid two ways. */
export function paidText(entry: BillEntry, t: Translate): string {
  if (entry.parts && entry.parts.length > 1) {
    return entry.parts.map((p) => `${formatInr(p.amount_inr)} ${t(paymentKey(p.payment_mode))}`).join(" + ");
  }
  return t(paymentKey(entry.payment_mode));
}
