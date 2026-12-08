"use client";

// Changing a saved entry from the list. What is wrong is tapped or typed; the app
// then shows the old and the new entry and asks for a yes, as it does by voice.
// The old row is kept as cancelled, so the owner sees what was changed.

import { useState, type FormEvent } from "react";
import { Button, Sheet, TextField } from "@/components/ui";
import { entryOfRow, type SavedEntry } from "@/lib/dialogue";
import { useLang } from "@/lib/i18n/LangProvider";
import { CATEGORIES, PAYMENT_MODES, type Category, type ParsedEntry, type PaymentMode } from "@/lib/types";
import { categoryKey, paymentKey } from "./labels";

export interface EditFields {
  category: Category;
  amount: string;
  payment: PaymentMode;
  litres: string;
  place: string;
}

export function fieldsOf(entry: SavedEntry): EditFields {
  return {
    category: entry.category,
    amount: String(entry.amount_inr),
    payment: entry.payment_mode,
    litres: entry.category === "diesel" && entry.quantity !== null ? String(entry.quantity) : "",
    place: entry.place ?? "",
  };
}

/**
 * The entry after the changes; "same" when nothing changed, null when the amount or the
 * litres are not a number. Details that were not shown (a tyre count, who was paid) stay,
 * unless the kind of spend changed.
 */
export function editedEntry(entry: SavedEntry, f: EditFields): ParsedEntry | "same" | null {
  const amount = f.amount.replace(/[,\s₹]/g, "");
  const litres = f.litres.trim().replace(",", ".");
  if (!/^[1-9]\d{0,6}$/.test(amount)) return null;
  if (f.category === "diesel" && litres !== "" && !(/^\d{1,4}(\.\d{1,3})?$/.test(litres) && Number(litres) > 0)) return null;
  const before = entryOfRow(entry);
  const kept = f.category === before.category && f.category !== "diesel" ? { quantity: before.quantity, unit: before.unit } : { quantity: null, unit: null };
  const after: ParsedEntry = {
    ...before,
    category: f.category,
    amount_inr: Number(amount),
    payment_mode: f.payment,
    ...(f.category === "diesel" && litres !== "" ? { quantity: Number(litres), unit: "litre" } : kept),
    place: f.place.trim().slice(0, 80) || null,
  };
  return JSON.stringify(after) === JSON.stringify(before) ? "same" : after;
}

interface EditEntryProps {
  entry: SavedEntry | null;
  onClose: () => void;
  onChange: (entry: SavedEntry, fixed: ParsedEntry) => void;
  onRemove: (entry: SavedEntry) => void;
}

export default function EditEntry({ entry, onClose, onChange, onRemove }: EditEntryProps) {
  const { t } = useLang();
  return (
    <Sheet open={entry !== null} onClose={onClose} title={t("edit.title")} closeLabel={t("common.close")}>
      {entry && <EditForm key={entry.id} entry={entry} onClose={onClose} onChange={onChange} onRemove={onRemove} />}
    </Sheet>
  );
}

function EditForm({ entry, onClose, onChange, onRemove }: EditEntryProps & { entry: SavedEntry }) {
  const { t } = useLang();
  const [f, setF] = useState(() => fieldsOf(entry));
  const fixed = editedEntry(entry, f);
  const set = (part: Partial<EditFields>) => setF((old) => ({ ...old, ...part }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (fixed === null || fixed === "same") return;
    onClose();
    onChange(entry, fixed);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        label={t("field.amount")}
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        value={f.amount}
        onChange={(e) => set({ amount: e.target.value })}
        error={/^[\d,\s₹]+$/.test(f.amount) || f.amount === "" ? null : t("err.wholeRupees")}
      />
      <Choice label={t("field.category")} value={f.category} options={CATEGORIES.map((c) => [c, t(categoryKey(c))])} onPick={(category) => set({ category })} />
      <Choice label={t("field.payment")} value={f.payment} options={PAYMENT_MODES.map((p) => [p, t(paymentKey(p))])} onPick={(payment) => set({ payment })} />
      <div className="grid grid-cols-2 gap-3">
        {f.category === "diesel" && (
          <TextField label={`${t("field.quantity")} (${t("unit.litre")})`} inputMode="decimal" autoComplete="off" dir="ltr" value={f.litres} onChange={(e) => set({ litres: e.target.value })} />
        )}
        <TextField label={t("field.place")} autoComplete="off" value={f.place} maxLength={80} onChange={(e) => set({ place: e.target.value })} />
      </div>
      <Button type="submit" fullWidth disabled={fixed === null || fixed === "same"}>
        {t("common.continue")}
      </Button>
      <Button
        variant="destructive"
        size="md"
        onClick={() => {
          onClose();
          onRemove(entry);
        }}
      >
        {t("edit.remove")}
      </Button>
    </form>
  );
}

function Choice<V extends string>({ label, value, options, onPick }: { label: string; value: V; options: [V, string][]; onPick: (v: V) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-callout text-gk-subtle">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            onClick={() => onPick(v)}
            className={`min-h-12 rounded-full px-4 text-callout font-medium ${v === value ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
