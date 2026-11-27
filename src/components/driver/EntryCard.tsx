// One understood spend as a card: what the driver will be asked to confirm.
// Display only; nothing here saves anything (saving comes after "haan", Task 07).
import type { ReactNode } from "react";
import { formatInr } from "@/lib/money";
import type { Category, FieldConfidence, ParsedEntry, PaymentMode } from "@/lib/types";

/** Below this, a field is shown amber with a "Check / जाँचें" marker (PROJECT_CONTEXT §4). */
export const LOW_CONFIDENCE = 0.7;

export function isLowConfidence(value: number | undefined): boolean {
  return typeof value === "number" && value < LOW_CONFIDENCE;
}

export const CATEGORY_DISPLAY: Record<Category, { icon: string; label: string }> = {
  diesel: { icon: "⛽", label: "Diesel / डीज़ल" },
  toll: { icon: "🛣️", label: "Toll / टोल" },
  driver_advance: { icon: "💵", label: "Advance / एडवांस" },
  loading_unloading: { icon: "📦", label: "Loading-unloading / लदाई-उतराई" },
  repair: { icon: "🔧", label: "Repair / मरम्मत" },
  food: { icon: "🍛", label: "Food / खाना" },
  police_rto: { icon: "👮", label: "Police / RTO / पुलिस" },
  parking: { icon: "🅿️", label: "Parking / पार्किंग" },
  freight_received: { icon: "💰", label: "Freight received / भाड़ा मिला" },
  other: { icon: "🧾", label: "Other / अन्य" },
};

export const PAYMENT_LABELS: Record<PaymentMode, string> = {
  cash: "Cash / नकद",
  upi: "UPI / यूपीआई",
  card: "Card / कार्ड",
  fastag: "FASTag / फ़ास्टैग",
  bank_transfer: "Bank transfer / बैंक ट्रांसफ़र",
  credit: "Credit, pay later / उधार",
  unknown: "Not said / नहीं बताया",
};

const UNIT_LABELS: Record<string, string> = {
  litre: "litre / लीटर",
  tyre: "tyre / टायर",
};

function quantityText(entry: ParsedEntry): string | null {
  if (entry.quantity === null) return null;
  const unit = entry.unit ? (UNIT_LABELS[entry.unit.toLowerCase()] ?? entry.unit) : "";
  return `${new Intl.NumberFormat("en-IN").format(entry.quantity)} ${unit}`.trim();
}

/** Amounts are whole rupees by contract; this guard only keeps a bad value from crashing the screen. */
function amountText(amount: number): string {
  return Number.isSafeInteger(amount) ? formatInr(amount) : `₹${amount}`;
}

interface EntryCardProps {
  entry: ParsedEntry;
  confidence?: FieldConfidence;
  /** 1-based position when several cards are shown, e.g. "1 of 2". */
  position?: { index: number; total: number };
}

export default function EntryCard({ entry, confidence = {}, position }: EntryCardProps) {
  const category = CATEGORY_DISPLAY[entry.category] ?? CATEGORY_DISPLAY.other;
  const low = (field: keyof ParsedEntry) => isLowConfidence(confidence[field]);
  const quantity = quantityText(entry);
  const anyLow = (Object.keys(confidence) as (keyof ParsedEntry)[]).some(low);

  const title = `${category.label}, ${amountText(entry.amount_inr)}`;
  return (
    <article
      aria-label={position ? `Entry ${position.index} of ${position.total}: ${title}` : title}
      className={`rounded-2xl border-2 bg-white p-4 ${anyLow ? "border-amber-600" : "border-neutral-900"}`}
    >
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="text-4xl leading-none">
          {category.icon}
        </span>
        <div className="min-w-0 flex-1">
          <Field low={low("category")} className="text-lg font-bold">
            {category.label}
          </Field>
          <Field low={low("amount_inr")} className="text-3xl font-bold">
            {amountText(entry.amount_inr)}
          </Field>
        </div>
        {position && position.total > 1 && (
          <span className="shrink-0 rounded-full bg-neutral-200 px-2 py-0.5 text-sm font-semibold text-neutral-900">
            {position.index}/{position.total}
          </span>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-2 text-base">
        {quantity && <Row label="Quantity / मात्रा" value={quantity} low={low("quantity") || low("unit")} />}
        {entry.place && <Row label="Place / जगह" value={entry.place} low={low("place")} />}
        <Row label="Paid by / भुगतान" value={PAYMENT_LABELS[entry.payment_mode] ?? entry.payment_mode} low={low("payment_mode")} />
        {entry.vehicle && <Row label="Vehicle / गाड़ी" value={entry.vehicle} low={low("vehicle")} />}
        {entry.counterparty && <Row label="Paid to / किसको" value={entry.counterparty} low={low("counterparty")} />}
      </dl>
    </article>
  );
}

/**
 * A value, amber when unsure. The marker is text (and read by screen readers),
 * so the warning never depends on colour alone.
 */
function Field({ low, className, children }: { low: boolean; className: string; children: ReactNode }) {
  if (!low) return <p className={`break-words text-neutral-900 ${className}`}>{children}</p>;
  return (
    <p className={`break-words rounded-lg bg-amber-100 px-2 text-neutral-900 ring-2 ring-amber-600 ${className}`}>
      {children} <CheckMarker />
    </p>
  );
}

function Row({ label, value, low }: { label: string; value: string; low: boolean }) {
  return (
    <div
      className={`flex flex-wrap items-baseline justify-between gap-x-3 rounded-lg px-2 py-1 ${
        low ? "bg-amber-100 ring-2 ring-amber-600" : "bg-neutral-100"
      }`}
    >
      <dt className="text-sm text-neutral-700">{label}</dt>
      <dd className="break-words font-semibold text-neutral-900">
        {value} {low && <CheckMarker />}
      </dd>
    </div>
  );
}

function CheckMarker() {
  return (
    <span className="ml-1 inline-block whitespace-nowrap rounded-full bg-amber-700 px-2 py-0.5 align-middle text-xs font-bold text-white">
      <span aria-hidden="true">⚠ </span>Check / जाँचें
    </span>
  );
}

/** Several spends in one sentence → one card each, in the order spoken. */
export function EntryCardList({ entries, confidence }: { entries: ParsedEntry[]; confidence: FieldConfidence[] }) {
  return (
    <ol className="flex flex-col gap-3" aria-label="Entries / एंट्री">
      {entries.map((entry, i) => (
        <li key={i}>
          <EntryCard entry={entry} confidence={confidence[i]} position={{ index: i + 1, total: entries.length }} />
        </li>
      ))}
    </ol>
  );
}
