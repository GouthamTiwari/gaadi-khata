"use client";

// The read-back + confirm step under the entry cards: what the app is saying,
// whether it is speaking or listening for yes / no, and two big buttons.
// Nothing is saved until ✓ (or a spoken yes) reaches DriverScreen.

import { Button, FieldError, Icon } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { message } from "./labels";

export type ConfirmStep = "speaking" | "listening" | "hearing" | "waiting" | "saving" | "error";

interface ConfirmBarProps {
  /** The read-back sentence (in the language actually spoken, or the driver's own when shown). */
  text: string;
  step: ConfirmStep;
  /** One small note about the voice (no Telugu voice, no voice at all). */
  voiceNote?: string | null;
  /** The last reply that was not a clear yes or no. */
  unclearReply?: string | null;
  /** Shown when saving failed (cards stay, buttons retry). */
  error?: string | null;
  /** Something of this entry is not ready yet, so it cannot be saved this moment. */
  holdYes?: boolean;
  /** Typed or tapped: nothing is read out or listened for, so the hint says "tap". */
  tapOnly?: boolean;
  onYes: () => void;
  onNo: () => void;
}

export default function ConfirmBar({ text, step, voiceNote, unclearReply, error, holdYes, tapOnly, onYes, onNo }: ConfirmBarProps) {
  const { t } = useLang();
  const saving = step === "saving";
  return (
    <section aria-label={t("confirm.title")} className="flex flex-col gap-3">
      <SpokenLine text={text} testId="readback-text" silent={tapOnly} />
      <StepLine step={step} waitingText={tapOnly ? t("confirm.tapYesNo") : undefined} />
      {voiceNote && !tapOnly && <p className="text-caption text-gk-subtle">{voiceNote}</p>}
      {unclearReply && <p className="break-words text-callout text-gk-yellow">{t("ask.unclear", { text: unclearReply })}</p>}
      {error && (
        <div role="alert">
          <FieldError>{message(t, error)}</FieldError>
        </div>
      )}
      <div className="gk-confirm grid grid-cols-2 gap-3 pt-1">
        <Button variant="secondary" size="lg" icon="xmark" onClick={onNo} disabled={saving}>
          {t("confirm.no")}
        </Button>
        <Button size="lg" icon="check" className="gk-yes" onClick={onYes} disabled={holdYes} loading={saving} loadingLabel={t("entry.saving")}>
          {t("confirm.yes")}
        </Button>
      </div>
    </section>
  );
}

/** What the app says, with a small speaker so it reads as "spoken". */
export function SpokenLine({ text, testId, silent }: { text: string; testId?: string; silent?: boolean }) {
  return (
    <p className="flex items-start gap-2.5 break-words text-title2 font-semibold leading-snug text-gk-text" data-testid={testId}>
      {!silent && <Icon name="speaker" size={22} className="mt-1 text-gk-subtle" />}
      <span className="min-w-0">{text}</span>
    </p>
  );
}

/** Speaking / listening / waiting, one quiet line. Listening shows a pulsing dot. */
export function StepLine({ step, waitingText }: { step: ConfirmStep; waitingText?: string | null }) {
  const { t } = useLang();
  const text =
    step === "speaking"
      ? t("confirm.reading")
      : step === "hearing"
        ? t("mic.thinking")
      : step === "listening"
        ? t("confirm.listening")
        : step === "saving"
          ? t("entry.saving")
          : step === "error"
            ? t("entry.discarded")
            : waitingText === undefined
              ? t("confirm.sayYesNo")
              : waitingText;
  if (!text) return null;
  return (
    <p role="status" className="flex items-center gap-2 text-callout text-gk-subtle">
      {step === "listening" && (
        <span aria-hidden className="relative inline-flex size-2.5">
          <span className="absolute inset-0 rounded-full bg-gk-text motion-safe:animate-ping" />
          <span className="relative size-2.5 rounded-full bg-gk-text" />
        </span>
      )}
      {text}
    </p>
  );
}
