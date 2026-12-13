"use client";

// Recording a spend by tapping, for when voice does not work (an engine, a loud
// hall, a blocked mic): pick what it was, then the amount on big keys. It ends in
// the same read-back as a spoken spend, so nothing is saved without a yes.
// "Paid more than one way": three cards (cash, UPI, credit), each with its own share;
// the number pad types into the lit one and the total is their sum. Two or three
// shares become one bill (lib/bills.ts).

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

/** The ways a bill can be split on the tap screen, in this order. */
export const SPLIT_WAYS = ["cash", "upi", "credit"] as const;
export type SplitWay = (typeof SPLIT_WAYS)[number];
export type SplitDigits = Record<SplitWay, string>;
export const NO_SPLIT: SplitDigits = { cash: "", upi: "", credit: "" };

/** The sum of the shares typed so far. */
export function splitTotal(shares: SplitDigits): number {
  return SPLIT_WAYS.reduce((sum, w) => sum + Number(shares[w] || 0), 0);
}

/**
 * A bill paid more than one way from the tap screen: one part per way with an amount, in
 * the order cash, UPI, credit; null when fewer than two ways have an amount.
 */
export function tappedSplit(category: Category, shares: SplitDigits): ParsedEntry[] | null {
  const parts = SPLIT_WAYS.filter((w) => Number(shares[w] || 0) > 0).map((w) => tappedEntry(category, shares[w], w));
  return parts.length >= 2 ? parts : null;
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
  /** One entry, or the parts of one bill paid more than one way. */
  onSubmit: (entries: ParsedEntry[]) => void;
}

export default function TapEntry({ open, onClose, onSubmit }: TapEntryProps) {
  const { t } = useLang();
  const [category, setCategory] = useState<Category | null>(null);
  const [digits, setDigits] = useState("");
  const [payment, setPayment] = useState<PaymentMode>("cash");
  // Paid more than one way: a share per card; the pad types into the lit card.
  const [split, setSplit] = useState(false);
  const [shares, setShares] = useState<SplitDigits>(NO_SPLIT);
  const [editing, setEditing] = useState<SplitWay>("cash");

  const clear = () => {
    setCategory(null);
    setDigits("");
    setPayment("cash");
    setSplit(false);
    setShares(NO_SPLIT);
    setEditing("cash");
  };
  const parts = split && category ? tappedSplit(category, shares) : null;
  const press = (k: (typeof KEYS)[number]) =>
    split ? setShares((s) => ({ ...s, [editing]: pressKey(s[editing], k) })) : setDigits((d) => pressKey(d, k));
  const toggleSplit = () => {
    if (split) {
      // Back to one payment: the total so far stays as the amount.
      const total = splitTotal(shares);
      setDigits(total > 0 ? String(total) : digits);
      setSplit(false);
      return;
    }
    // The amount typed so far is the first share, paid the way that was picked (if it has a card).
    const first: SplitWay = (SPLIT_WAYS as readonly string[]).includes(payment) ? (payment as SplitWay) : "cash";
    setShares({ ...NO_SPLIT, [first]: digits });
    // With an amount already typed, the pad moves on to the next card; else it starts on this one.
    setEditing(digits ? SPLIT_WAYS.find((w) => w !== first)! : first);
    setSplit(true);
  };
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
            <>
              <div role="group" aria-label={t("tap.split")} className="grid grid-cols-3 gap-2" dir="ltr">
                {SPLIT_WAYS.map((w) => (
                  <AmountBox key={w} label={t(paymentKey(w))} value={shares[w]} active={editing === w} onClick={() => setEditing(w)} />
                ))}
              </div>
              <output aria-live="polite" className="text-center text-callout text-gk-subtle" dir="auto">
                {t("tap.total")}: <span className="font-semibold text-gk-text tabular-nums">{formatInr(splitTotal(shares))}</span>
              </output>
            </>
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
          {split ? (
            <p className="text-center text-caption text-gk-subtle">{t("tap.splitHint")}</p>
          ) : (
            <PayChips label={t("field.payment")} value={payment} onChange={setPayment} />
          )}
          <button
            type="button"
            aria-pressed={split}
            onClick={toggleSplit}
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
              disabled={split ? parts === null : digits === ""}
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

/** One way's share on the split screen; the number pad types into the one that is lit. */
function AmountBox({ label, value, active, onClick }: { label: string; value: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-16 min-w-0 flex-col items-center justify-center rounded-[18px] px-1 ${active ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text"}`}
    >
      <span className="max-w-full truncate text-caption">{label}</span>
      <span className="max-w-full truncate text-body font-semibold tabular-nums">{formatInr(Number(value || 0))}</span>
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
