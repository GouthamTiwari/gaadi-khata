"use client";

// Recording a spend by tapping, for when voice does not work (an engine, a loud
// hall, a blocked mic): pick what it was, then the amount on big keys. It ends in
// the same read-back as a spoken spend, so nothing is saved without a yes.
// "Paid two ways": the total, the part paid first and how; the rest is worked out
// and paid the second way. Both parts become one bill (lib/bills.ts).

import { useState } from "react";
import { Button, Icon, Sheet } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { formatInr } from "@/lib/money";
import { CATEGORIES, type Category, type ParsedEntry, type PaymentMode } from "@/lib/types";
import { CATEGORY_ICON, categoryKey, paymentKey } from "./labels";

/** Up to ₹99,99,999: more digits than that is a slip of the finger. */
const MAX_DIGITS = 7;
const PAY: readonly PaymentMode[] = ["cash", "upi", "fastag", "card", "credit"];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "back"] as const;

/** The amount after one key. Leading zeros and extra digits are ignored. */
export function pressKey(digits: string, key: (typeof KEYS)[number]): string {
  if (key === "back") return digits.slice(0, -1);
  const next = (digits + key).replace(/^0+/, "");
  return next.length > MAX_DIGITS ? digits : next;
}

/**
 * A bill paid two ways from the tap screen: [first part, the rest], or null when the
 * parts don't make sense (no part, a part as big as the total, or the same way twice).
 */
export function tappedSplit(category: Category, total: string, part: string, first: PaymentMode, second: PaymentMode): ParsedEntry[] | null {
  const t = Number(total);
  const p = Number(part);
  if (!(t > 0) || !(p > 0) || p >= t || first === second) return null;
  return [tappedEntry(category, String(p), first), tappedEntry(category, String(t - p), second)];
}

export function tappedEntry(category: Category, digits: string, payment: PaymentMode): ParsedEntry {
  return {
    category,
    amount_inr: Number(digits),
    quantity: null,
    unit: null,
    place: null,
    vehicle: null,
    payment_mode: payment,
    counterparty: null,
  };
}

interface TapEntryProps {
  open: boolean;
  onClose: () => void;
  /** One entry, or the two parts of one bill paid two ways. */
  onSubmit: (entries: ParsedEntry[]) => void;
}

export default function TapEntry({ open, onClose, onSubmit }: TapEntryProps) {
  const { t } = useLang();
  const [category, setCategory] = useState<Category | null>(null);
  const [digits, setDigits] = useState("");
  const [payment, setPayment] = useState<PaymentMode>("cash");
  // Paid two ways: the part paid first (its own digits), and how the rest was paid.
  const [split, setSplit] = useState(false);
  const [partDigits, setPartDigits] = useState("");
  const [payment2, setPayment2] = useState<PaymentMode>("upi");
  const [editing, setEditing] = useState<"total" | "part">("total");

  const clear = () => {
    setCategory(null);
    setDigits("");
    setPayment("cash");
    setSplit(false);
    setPartDigits("");
    setPayment2("upi");
    setEditing("total");
  };
  const parts = split && category ? tappedSplit(category, digits, partDigits, payment, payment2) : null;
  const rest = Math.max(0, Number(digits || 0) - Number(partDigits || 0));
  const press = (k: (typeof KEYS)[number]) =>
    split && editing === "part" ? setPartDigits((d) => pressKey(d, k)) : setDigits((d) => pressKey(d, k));
  const close = () => {
    clear();
    onClose();
  };

  return (
    <Sheet open={open} onClose={close} title={t(category ? categoryKey(category) : "field.category")} closeLabel={t("common.close")}>
      {category === null ? (
        <div className="grid grid-cols-2 gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className="flex min-h-16 items-center gap-3 rounded-[18px] bg-gk-raised px-3 py-2 text-start text-callout font-semibold leading-tight active:scale-[0.97]"
            >
              <Icon name={CATEGORY_ICON[c]} size={26} className="shrink-0" />
              <span className="min-w-0 break-words">{t(categoryKey(c))}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {split ? (
            <div className="grid grid-cols-2 gap-2" dir="ltr">
              <AmountBox label={t("tap.total")} value={digits} active={editing === "total"} onClick={() => setEditing("total")} />
              <AmountBox label={t("tap.firstPart")} value={partDigits} active={editing === "part"} onClick={() => setEditing("part")} />
            </div>
          ) : (
            <output aria-live="polite" className="text-center text-large-title font-semibold tabular-nums" dir="ltr">
              {formatInr(Number(digits || 0))}
            </output>
          )}
          <div className="grid grid-cols-3 gap-2" dir="ltr">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                aria-label={k === "back" ? t("tap.erase") : k}
                onClick={() => press(k)}
                className="flex min-h-14 items-center justify-center rounded-[18px] bg-gk-raised text-title font-semibold active:scale-[0.97]"
              >
                {k === "back" ? <Icon name="chevron-back" size={26} /> : k}
              </button>
            ))}
          </div>
          {split && <p className="text-center text-callout text-gk-subtle">{t("tap.firstPart")}: {formatInr(Number(partDigits || 0))}</p>}
          <PayChips label={t("field.payment")} value={payment} onChange={setPayment} />
          {split && (
            <>
              <p className="text-center text-callout text-gk-subtle">
                {t("tap.rest")}: {formatInr(rest)}
              </p>
              <PayChips label={t("tap.rest")} value={payment2} onChange={setPayment2} />
            </>
          )}
          <button
            type="button"
            aria-pressed={split}
            onClick={() => {
              setSplit((s) => !s);
              setEditing(split ? "total" : "part");
            }}
            className={`mx-auto flex min-h-12 items-center gap-2 rounded-full px-4 text-callout font-semibold ${
              split ? "bg-gk-text text-gk-ink" : "border border-gk-muted text-gk-text"
            }`}
          >
            <Icon name="cash" size={18} />
            {t("tap.split")}
          </button>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <Button variant="secondary" size="lg" onClick={() => setCategory(null)}>
              {t("common.back")}
            </Button>
            <Button
              size="lg"
              disabled={digits === "" || (split && parts === null)}
              onClick={() => {
                onSubmit(split && parts ? parts : [tappedEntry(category, digits, payment)]);
                close();
              }}
            >
              {t("common.continue")}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** A total or a part on the split screen; the number pad types into the one that is lit. */
function AmountBox({ label, value, active, onClick }: { label: string; value: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-16 flex-col items-center justify-center rounded-[18px] px-2 ${active ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text"}`}
    >
      <span className="text-caption">{label}</span>
      <span className="text-title2 font-semibold tabular-nums">{formatInr(Number(value || 0))}</span>
    </button>
  );
}

/** Cash, UPI, FASTag, card or credit: one choice. */
function PayChips({ label, value, onChange }: { label: string; value: PaymentMode; onChange: (p: PaymentMode) => void }) {
  const { t } = useLang();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap justify-center gap-2">
      {PAY.map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={value === p}
          onClick={() => onChange(p)}
          className={`min-h-12 rounded-full px-4 text-callout font-semibold ${value === p ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text"}`}
        >
          {t(paymentKey(p))}
        </button>
      ))}
    </div>
  );
}
