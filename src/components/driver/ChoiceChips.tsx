"use client";

// Tappable answers under a question from the app: the two amounts
// ("₹12,000 / ₹12,500"), "Trip / Personal", category choices, or haan / nahi
// with words that say what each answer does. Every chip is at least 48 px high
// and its label carries English + Hindi, so a driver can answer without speaking.
import type { Chip } from "@/lib/dialogue";

interface ChoiceChipsProps {
  chips: readonly Chip[];
  onPick: (id: string) => void;
  disabled?: boolean;
  /** Accessible name of the group, e.g. the question. */
  label: string;
}

export default function ChoiceChips({ chips, onPick, disabled = false, label }: ChoiceChipsProps) {
  if (!chips.length) return null;
  // Two chips side by side (amounts, trip/personal, yes/no); longer lists wrap in two columns.
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-2">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          data-chip={chip.id}
          disabled={disabled}
          onClick={() => onPick(chip.id)}
          className={[
            "flex min-h-14 items-center justify-center rounded-2xl border-2 px-3 py-2 text-center",
            "text-base font-bold leading-tight break-words",
            "focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 disabled:opacity-60",
            chip.id === "no"
              ? "border-red-800 bg-white text-red-900 active:bg-red-50"
              : "border-neutral-900 bg-white text-neutral-900 active:bg-neutral-100",
          ].join(" ")}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
