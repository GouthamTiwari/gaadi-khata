// One understood spend as a card: what the driver will be asked to confirm.
// Display only; nothing here saves anything (saving comes after "haan").

import { Icon, StatusPill } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { billTotal, billUnits, type Bills } from "@/lib/bills";
import { formatInr } from "@/lib/money";
import type { FieldConfidence, ParsedEntry } from "@/lib/types";
import { CATEGORY_ICON, categoryKey, paymentKey } from "./labels";

/** Below this, a field is marked "Check" in yellow (PROJECT_CONTEXT §4). */
export const LOW_CONFIDENCE = 0.7;

export function isLowConfidence(value: number | undefined): boolean {
  return typeof value === "number" && value < LOW_CONFIDENCE;
}

/** Amounts are whole rupees by contract; this guard only keeps a bad value from crashing the screen. */
function amountText(amount: number): string {
  return Number.isSafeInteger(amount) ? formatInr(amount) : `₹${amount}`;
}

interface EntryCardProps {
  entry: ParsedEntry;
  confidence?: FieldConfidence;
  /** 1-based position when several cards are shown, e.g. "1 / 2". */
  position?: { index: number; total: number };
  /** One bill paid two ways: its parts, shown as "₹500 cash + ₹1,000 UPI" on this one card. */
  parts?: readonly ParsedEntry[];
}

export default function EntryCard({ entry, confidence = {}, position, parts }: EntryCardProps) {
  const { t } = useLang();
  const low = (field: keyof ParsedEntry) => isLowConfidence(confidence[field]);
  const category = t(categoryKey(entry.category in CATEGORY_ICON ? entry.category : "other"));
  const unit =
    entry.unit?.toLowerCase() === "litre" ? t("unit.litre") : entry.unit?.toLowerCase() === "tyre" ? t("unit.tyre") : entry.unit;
  const quantity =
    entry.quantity === null ? null : `${new Intl.NumberFormat("en-IN").format(entry.quantity)} ${unit ?? ""}`.trim();
  const amount = amountText(entry.amount_inr);

  const rows: { key: string; label: string; value: string; low: boolean }[] = [];
  if (quantity) rows.push({ key: "q", label: t("field.quantity"), value: quantity, low: low("quantity") || low("unit") });
  if (entry.place) rows.push({ key: "p", label: t("field.place"), value: entry.place, low: low("place") });
  const paidValue =
    parts && parts.length > 1
      ? parts.map((p) => `${amountText(p.amount_inr)} ${t(paymentKey(p.payment_mode))}`).join(" + ")
      : t(paymentKey(entry.payment_mode));
  rows.push({ key: "m", label: t("field.payment"), value: paidValue, low: low("payment_mode") });
  if (entry.vehicle) rows.push({ key: "v", label: t("field.vehicle"), value: entry.vehicle, low: low("vehicle") });
  if (entry.counterparty) rows.push({ key: "c", label: t("field.paidTo"), value: entry.counterparty, low: low("counterparty") });

  return (
    <article
      aria-label={position ? `${position.index}/${position.total}: ${category}, ${amount}` : `${category}, ${amount}`}
      className="gk-slip rounded-gk-card bg-gk-raised/60 p-4 ring-1 ring-inset ring-white/5"
    >
      <div className="flex items-center gap-3">
        <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-gk-text text-gk-ink">
          <Icon name={CATEGORY_ICON[entry.category] ?? "receipt"} size={26} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={`flex flex-wrap items-center gap-2 text-callout ${low("category") ? "gk-low text-gk-yellow" : "text-gk-subtle"}`}>
            <span>{category}</span>
            {low("category") && <CheckMark label={t("status.check")} />}
          </p>
          <p
            className={`gk-amount flex flex-wrap items-center gap-2 text-title font-semibold tabular-nums ${
              low("amount_inr") ? "gk-low text-gk-yellow" : "text-gk-text"
            }`}
          >
            <span>{amount}</span>
            {low("amount_inr") && <CheckMark label={t("status.check")} />}
          </p>
        </div>
        {position && position.total > 1 && (
          <span className="shrink-0 self-start rounded-full bg-gk-surface px-2.5 py-0.5 text-caption font-semibold text-gk-subtle" dir="ltr">
            {position.index}/{position.total}
          </span>
        )}
      </div>
      <dl className="mt-3 flex flex-col">
        {rows.map((r) => (
          <div key={r.key} className="flex flex-wrap items-center justify-between gap-x-3 border-t border-gk-muted/30 py-2">
            <dt className="text-callout text-gk-subtle">{r.label}</dt>
            <dd className={`flex items-center gap-2 break-words text-body font-medium ${r.low ? "gk-low text-gk-yellow" : "text-gk-text"}`}>
              <span>{r.value}</span>
              {r.low && <CheckMark label={t("status.check")} />}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

/** "Check" in words plus an icon, so an unsure field never relies on colour alone. */
function CheckMark({ label }: { label: string }) {
  return (
    <StatusPill tone="check" className="gk-check">
      {label}
    </StatusPill>
  );
}

/**
 * Several spends in one sentence → one card each, in the order spoken. A bill paid two
 * ways ("diesel 1500: 500 cash, 1000 UPI") is ONE card with the total and both payments.
 */
export function EntryCardList({ entries, confidence, bills }: { entries: ParsedEntry[]; confidence: FieldConfidence[]; bills?: Bills }) {
  const units = billUnits(
    entries.map((entry, i) => ({ entry, conf: confidence[i] ?? {} })),
    bills,
  );
  return (
    <ol className="flex flex-col gap-3">
      {units.map((unit, i) => {
        const parts = unit.map((u) => u.entry);
        // The card is as sure as its least sure part.
        const conf: FieldConfidence = {};
        for (const u of unit) for (const [k, v] of Object.entries(u.conf)) {
          const key = k as keyof FieldConfidence;
          if (typeof v === "number") conf[key] = Math.min(conf[key] ?? 1, v);
        }
        return (
          <li key={i}>
            <EntryCard
              entry={billTotal(parts)}
              confidence={conf}
              parts={parts.length > 1 ? parts : undefined}
              position={{ index: i + 1, total: units.length }}
            />
          </li>
        );
      })}
    </ol>
  );
}
