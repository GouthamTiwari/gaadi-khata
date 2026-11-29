"use client";

// Tappable answers under a question from the app: the two amounts, Trip /
// Personal, a category, or yes / no with words that say what each one does.
// Every chip is at least 56 px high, labelled in the user's language only.

import { Icon } from "@/components/ui";
import type { Chip } from "@/lib/dialogue";
import { useLang } from "@/lib/i18n/LangProvider";
import { chipIcon, chipLabel } from "./labels";

interface ChoiceChipsProps {
  chips: readonly Chip[];
  /** The kind of question (dialogue Ask kind): decides what yes / no say. */
  askKind: string;
  onPick: (id: string) => void;
  disabled?: boolean;
  /** Accessible name of the group, e.g. the question. */
  label: string;
}

export default function ChoiceChips({ chips, askKind, onPick, disabled = false, label }: ChoiceChipsProps) {
  const { t } = useLang();
  if (!chips.length) return null;
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-2">
      {chips.map((chip) => {
        const icon = chipIcon(chip);
        const primary = chip.id === "yes";
        return (
          <button
            key={chip.id}
            type="button"
            data-chip={chip.id}
            disabled={disabled}
            onClick={() => onPick(chip.id)}
            className={[
              "flex min-h-14 items-center justify-center gap-2 rounded-[18px] px-3 py-2 text-center text-callout font-semibold leading-tight",
              "break-words transition-transform duration-150 ease-gk-spring active:scale-[0.97] disabled:opacity-40",
              primary ? "bg-gk-text text-gk-ink" : "bg-gk-raised text-gk-text",
            ].join(" ")}
          >
            {icon && <Icon name={icon} size={20} strokeWidth={primary ? 2.2 : 1.8} />}
            <span className="min-w-0">{chipLabel(chip, askKind, t)}</span>
          </button>
        );
      })}
    </div>
  );
}
