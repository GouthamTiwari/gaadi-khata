"use client";

// Changing a saved entry from the list. What is wrong is tapped or typed; the app
// then shows the old and the new entry and asks for a yes, as it does by voice.
// The old row is kept as cancelled, so the owner sees what was changed. A bill paid
// more than one way opens with one amount per way; changing it replaces the whole bill.

import { useState, type FormEvent } from "react";
import { Button, Sheet, TextField } from "@/components/ui";
import { entryOfRow, type SavedEntry } from "@/lib/dialogue";
import { useLang } from "@/lib/i18n/LangProvider";
import { formatInr } from "@/lib/money";
import { CATEGORIES, PAYMENT_MODES, type Category, type ParsedEntry, type PaymentMode } from "@/lib/types";
import { categoryKey, paymentKey } from "./labels";

export interface EditFields {
  category: Category;
  amount: string;
  payment: PaymentMode;
  litres: string;
  place: string;
}

/** A saved entry, or a bill with its parts (the entry is then the bill's first part with the total). */
export type EditTarget = SavedEntry & { parts?: SavedEntry[] };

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

/**
 * A bill after the changes: one amount per part (each keeps how it was paid), the kind of
 * spend and place on every part, litres on the first. "same" when nothing changed, null
 * when an amount or the litres are not a number.
 */
export function editedBill(parts: readonly SavedEntry[], f: EditFields, amounts: readonly string[]): ParsedEntry[] | "same" | null {
  const clean = amounts.map((a) => a.replace(/[,\s₹]/g, ""));
  if (clean.length !== parts.length || clean.some((a) => !/^[1-9]\d{0,6}$/.test(a))) return null;
  const litres = f.litres.trim().replace(",", ".");
  if (f.category === "diesel" && litres !== "" && !(/^\d{1,4}(\.\d{1,3})?$/.test(litres) && Number(litres) > 0)) return null;
  const before = parts.map(entryOfRow);
  const place = f.place.trim().slice(0, 80) || null;
  const after = before.map((e, i): ParsedEntry => {
    const kept = f.category === e.category && f.category !== "diesel" ? { quantity: e.quantity, unit: e.unit } : { quantity: null, unit: null };
    const qty = i === 0 && f.category === "diesel" && litres !== "" ? { quantity: Number(litres), unit: "litre" } : kept;
    return { ...e, category: f.category, amount_inr: Number(clean[i]), ...qty, place };
  });
  return JSON.stringify(after) === JSON.stringify(before) ? "same" : after;
}

interface EditEntryProps {
  entry: EditTarget | null;
  onClose: () => void;
  /** `bill`: the entry is a bill, and these are its old and new parts. */
  onChange: (entry: SavedEntry, fixed: ParsedEntry, bill?: { old: SavedEntry[]; fixed: ParsedEntry[] }) => void;
  onRemove: (entry: SavedEntry, parts?: SavedEntry[]) => void;
}

export default function EditEntry({ entry, onClose, onChange, onRemove }: EditEntryProps) {
  const { t } = useLang();
  return (
    <Sheet open={entry !== null} onClose={onClose} title={t("edit.title")} closeLabel={t("common.close")}>
      {entry &&
        (entry.parts && entry.parts.length > 1 ? (
          <BillForm key={entry.id} entry={entry} parts={entry.parts} onClose={onClose} onChange={onChange} onRemove={onRemove} />
        ) : (
          <EditForm key={entry.id} entry={entry} onClose={onClose} onChange={onChange} onRemove={onRemove} />
        ))}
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

/** A bill: one amount per way it was paid; the kind of spend, litres and place as for one entry. */
function BillForm({ entry, parts, onClose, onChange, onRemove }: EditEntryProps & { entry: EditTarget; parts: SavedEntry[] }) {
  const { t } = useLang();
  const [f, setF] = useState(() => fieldsOf(parts[0]));
  const [amounts, setAmounts] = useState(() => parts.map((p) => String(p.amount_inr)));
  const fixed = editedBill(parts, f, amounts);
  const set = (part: Partial<EditFields>) => setF((old) => ({ ...old, ...part }));
  const { parts: _parts, ...first } = entry;
  void _parts;
  // The total of what is in the boxes now (shown while typing, before anything is valid).
  const typed = amounts.map((a) => Number(a.replace(/[,\s₹]/g, "")));
  const total = typed.every((n) => Number.isSafeInteger(n) && n > 0) ? typed.reduce((sum, n) => sum + n, 0) : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (fixed === null || fixed === "same") return;
    onClose();
    onChange(first, { ...fixed[0], amount_inr: total ?? fixed[0].amount_inr, payment_mode: "unknown" }, { old: parts, fixed });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        {parts.map((p, i) => (
          <TextField
            key={p.id}
            label={t(paymentKey(p.payment_mode))}
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            value={amounts[i]}
            onChange={(e) => setAmounts((old) => old.map((a, k) => (k === i ? e.target.value : a)))}
            error={/^[\d,\s₹]+$/.test(amounts[i]) || amounts[i] === "" ? null : t("err.wholeRupees")}
          />
        ))}
      </div>
      {total !== null && (
        <p className="text-callout text-gk-subtle">
          {t("tap.total")}: <span className="font-semibold text-gk-text tabular-nums">{formatInr(total)}</span>
        </p>
      )}
      <Choice label={t("field.category")} value={f.category} options={CATEGORIES.map((c) => [c, t(categoryKey(c))])} onPick={(category) => set({ category })} />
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
          onRemove(first, parts);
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
