"use client";

// The round speaker button on an answer card: says the answer again.

import { Icon } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { speakNatural } from "@/lib/speech/natural";

export function SpeakAgain({ speech, disabled }: { speech: string; disabled?: boolean }) {
  const { t, voiceLang } = useLang();
  return (
    <button
      type="button"
      aria-label={t("ask.again")}
      disabled={disabled}
      onClick={() => void speakNatural(speech, voiceLang)}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-gk-raised text-gk-text"
    >
      <Icon name="speaker" size={20} />
    </button>
  );
}
