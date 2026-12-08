"use client";

// Recording a spend by tapping, for when voice does not work (an engine, a loud
// hall, a blocked mic): pick what it was, then the amount on big keys. It ends in
// the same read-back as a spoken spend, so nothing is saved without a yes.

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
  onSubmit: (entry: ParsedEntry) => void;
}

export default function TapEntry({ open, onClose, onSubmit }: TapEntryProps) {
  const { t } = useLang();
  const [category, setCategory] = useState<Category | null>(null);
  const [digits, setDigits] = useState("");
  const [payment, setPayment] = useState<PaymentMode>("cash");

  const clear = () => {
    setCategory(null);
    setDigits("");
    setPayment("cash");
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
          <output aria-live="polite" className="text-center text-large-title font-semibold tabular-nums" dir="ltr">
            {formatInr(Number(digits || 0))}
          </output>
          <div className="grid grid-cols-3 gap-2" dir="ltr">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                aria-label={k === "back" ? t("tap.erase") : k}
                onClick={() => setDigits((d) => pressKey(d, k))}
                className="flex min-h-14 items-center justify-center rounded-[18px] bg-gk-raised text-title font-semibold active:scale-[0.97]"
              >
                {k === "back" ? <Icon name="chevron-back" size={26} /> : k}
              </button>
            ))}
          </div>
          <div role="group" aria-label={t("field.payment")} className="flex flex-wrap justify-center gap-2">
            {PAY.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={payment === p}
                onClick={() => setPayment(p)}
                className={`min-h-12 rounded-full px-4 text-callout font-semibold ${
                  payment === p ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text"
                }`}
              >
                {t(paymentKey(p))}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <Button variant="secondary" size="lg" onClick={() => setCategory(null)}>
              {t("common.back")}
            </Button>
            <Button
              size="lg"
              disabled={digits === ""}
              onClick={() => {
                onSubmit(tappedEntry(category, digits, payment));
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
