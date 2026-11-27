"use client";

import type { Lang } from "@/lib/types";

// Picks which recogniser listens (hi-IN or te-IN). It does not limit what the driver may say:
// the understanding layer handles mixed Hindi, Telugu and English words either way.
export const LANG_CHIPS: ReadonlyArray<{ lang: Lang; label: string; sub: string }> = [
  { lang: "hi", label: "हिंदी / Hinglish", sub: "Hindi" },
  { lang: "te", label: "తెలుగు", sub: "Telugu / तेलुगु" },
];

interface LangChipProps {
  value: Lang;
  onChange: (lang: Lang) => void;
  /** Locked while listening: a running session keeps the language it started with. */
  disabled?: boolean;
}

export default function LangChip({ value, onChange, disabled = false }: LangChipProps) {
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="mb-2 text-sm font-semibold text-neutral-800">
        Voice language / बोली की भाषा
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {LANG_CHIPS.map((chip) => {
          const selected = chip.lang === value;
          return (
            <button
              key={chip.lang}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(chip.lang)}
              className={[
                "flex min-h-12 flex-col items-center justify-center rounded-full border-2 px-3 py-1 text-center",
                "focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400",
                "disabled:cursor-not-allowed disabled:opacity-60",
                selected
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-400 bg-white text-neutral-900 active:bg-neutral-100",
              ].join(" ")}
            >
              <span className="text-lg font-semibold leading-tight">{chip.label}</span>
              <span className={selected ? "text-xs text-neutral-200" : "text-xs text-neutral-600"}>
                {chip.sub}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
