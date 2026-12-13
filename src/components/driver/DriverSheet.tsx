"use client";

// The frosted bottom sheet of the driver screen: what was heard, the entry
// cards, the read-back with ✓ / ✗, the app's questions with answer chips, and
// the "Saved" moment. All state lives in DriverScreen; this only draws it.

import { useEffect } from "react";
import type { UnderstandResult } from "@/lib/ai";
import { cashStanding, formatInr } from "@/lib/money";
import { buildReadback, readbackLang } from "@/lib/readback";
import type { Ask, DialogueState, Prompt } from "@/lib/dialogue";
import { NO_VOICE_NOTE, type VoicePlan } from "@/lib/speech/tts";
import type { AppLang } from "@/lib/langs";
import type { FieldConfidence, Lang, ParsedEntry } from "@/lib/types";
import { Button, CameraButton, FieldError, Icon, PhotoThumb, Sheet, Spinner } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import ChoiceChips from "./ChoiceChips";
import ConfirmBar, { SpokenLine, StepLine, type ConfirmStep } from "./ConfirmBar";
import { EntryCardList } from "./EntryCard";
import MicButton, { type MicState } from "./MicButton";
import { message } from "./labels";

export type InputVia = "voice" | "typed";

/** The last utterance shown on screen ("You said"). */
export interface LastHeard {
  text: string;
  via: InputVia;
  audioUrl: string | null;
  audioBytes: number;
}

/** What /api/understand made of the last utterance. Nothing is saved at this stage. */
export type Understanding = { status: "loading" } | { status: "done"; result: UnderstandResult } | { status: "error" };

/** What happened to the last save; shown until the sheet closes. `note` is a message key. */
export type Outcome =
  | { kind: "saved"; count: number; balanceInr: number | null; audioSaved: boolean; hadAudio: boolean; note?: string }
  | { kind: "discarded" };

/** The photo of the bill that will be saved with the entry under review. */
export interface BillPhoto {
  url: string | null;
  /** The picture is being made smaller; a yes has to wait for it. */
  busy: boolean;
  /** The last picture could not be used. */
  failed: boolean;
  /** The public sample fleet: warn before a real bill is photographed. */
  isSample: boolean;
  onOpen: () => void;
  onFile: (file: File) => void;
  onRemove: () => void;
}

interface DriverSheetProps {
  /** The server speaks with ElevenLabs: no "this phone has no voice" notes. */
  naturalVoice?: boolean;
  /** The entry was typed or tapped: show yes / no only; nothing is read out or listened for. */
  tapOnly?: boolean;
  open: boolean;
  /** Close is offered only when nothing waits for the driver. */
  closable: boolean;
  onClose: () => void;
  dlg: DialogueState;
  uiStep: ConfirmStep;
  plan: VoicePlan | null;
  lang: Lang;
  /** The user's app language (what the voice notes are in). */
  appLang: AppLang;
  /** The app's line in the user's language and script (null = the dialogue's own words). */
  spoken: string | null;
  lastHeard: LastHeard | null;
  understanding: Understanding | null;
  outcome: Outcome | null;
  mic: MicState;
  voiceBlocked: boolean;
  bill: BillPhoto;
  onYes: () => void;
  onNo: () => void;
  onChip: (id: string) => void;
  onMicStart: () => void;
  onMicStop: () => void;
  onType: () => void;
}

export default function DriverSheet(props: DriverSheetProps) {
  const { t } = useLang();
  const { open, closable, onClose, lastHeard, understanding, outcome, dlg } = props;
  const savedNow = outcome?.kind === "saved" && dlg.phase !== "review" && dlg.phase !== "asking";
  return (
    <Sheet open={open} onClose={() => closable && onClose()} modal={false} closeLabel={closable ? t("common.close") : undefined}>
      <div className="flex flex-col gap-4" aria-live="polite">
        {savedNow ? (
          <SavedView outcome={outcome} />
        ) : (
          <>
            {lastHeard && <HeardLine heard={lastHeard} />}
            {understanding?.status === "loading" && (
              <p role="status" className="flex items-center gap-3 py-6 text-body text-gk-subtle">
                <Spinner size={22} />
                {t("mic.thinking")}
              </p>
            )}
            {understanding?.status === "error" && (
              <div role="alert">
                <FieldError>{t("err.server")}</FieldError>
              </div>
            )}
            <DialogueBody {...props} />
          </>
        )}
      </div>
    </Sheet>
  );
}

function HeardLine({ heard }: { heard: LastHeard }) {
  const { t } = useLang();
  return (
    <section aria-label={t("heard.youSaid")} className="flex flex-col gap-1.5">
      <p className="flex items-center gap-1.5 text-caption font-medium text-gk-subtle">
        <Icon name={heard.via === "voice" ? "mic" : "keyboard"} size={15} />
        {t("heard.youSaid")}
      </p>
      <p className="break-words text-body text-gk-text/90">“{heard.text}”</p>
      {heard.via === "voice" && heard.audioUrl && (
        // The driver's own clip, kept on this phone until the next spend.
        <audio controls src={heard.audioUrl} className="h-10 w-full opacity-80" />
      )}
    </section>
  );
}

/** The driver's cash after a save, never as a negative number (task 22). */
function SavedCash({ cashInr }: { cashInr: number }) {
  const { t } = useLang();
  const s = cashStanding(cashInr);
  return (
    <p className="text-body text-gk-subtle tabular-nums">
      {t(s.kind === "owner_owes" ? "cash.ownerOwesYou" : "driver.balance")} {formatInr(s.amountInr)}
    </p>
  );
}

function SavedView({ outcome }: { outcome: Extract<Outcome, { kind: "saved" }> }) {
  const { t } = useLang();
  const savedWord = outcome.count > 1 ? t("entry.savedCount", { count: outcome.count }) : t("entry.saved");
  // Bahi look: a short buzz with the stamp, where the phone can (the chime plays as before).
  useEffect(() => {
    if (document.documentElement.dataset.ui === "bahi") navigator.vibrate?.(30);
  }, []);
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-6 text-center motion-safe:animate-gk-fade-in">
      <span className="flex size-20 items-center justify-center rounded-full bg-gk-green/15 text-gk-green">
        <Icon name="check" size={44} strokeWidth={2.6} />
      </span>
      {/* Classic shows the line; bahi shows it as a stamp (CSS shows exactly one of the two). */}
      <p className="gk-stamp-hide text-title font-semibold text-gk-text">{savedWord}</p>
      <p className="gk-stamp-word text-title">{savedWord}</p>
      {outcome.balanceInr !== null && <SavedCash cashInr={outcome.balanceInr} />}
      {outcome.note && <p className="text-callout text-gk-yellow">{message(t, outcome.note)}</p>}
      {outcome.hadAudio && !outcome.audioSaved && <p className="text-caption text-gk-subtle">{t("entry.noAudio")}</p>}
    </div>
  );
}

/**
 * The app's line on screen: the native-script line that is also spoken (Task 19),
 * else the dialogue's own words (the Telugu copy when its voice fell back to Hindi).
 */
function shownText(prompt: Prompt, lang: Lang, spoken: string | null = null): string {
  if (spoken) return spoken;
  return lang === "te" && prompt.teluguText ? prompt.teluguText : prompt.text;
}

function DialogueBody(props: DriverSheetProps) {
  const { t } = useLang();
  const { dlg, uiStep, plan, lang, appLang, spoken, onYes, onNo, onChip, naturalVoice } = props;
  const voiceNote = naturalVoice
    ? null
    : plan === null
      ? t("voice.noReadAloud")
      : plan.noVoice
        ? NO_VOICE_NOTE[appLang]
        : plan.teluguFallback && appLang === "te"
          ? t("voice.teluguFallback")
          : null;

  switch (dlg.phase) {
    case "review":
    case "checking":
    case "saving": {
      const { draft } = dlg;
      const prompt: Prompt =
        dlg.phase === "review" ? dlg.prompt : { text: buildReadback(draft.entries, plan?.speakLang ?? readbackLang(lang), draft.bills) };
      const stepNow: ConfirmStep = dlg.phase !== "review" ? "saving" : dlg.error ? "error" : uiStep;
      return (
        <>
          <Cards entries={draft.entries} confidence={draft.confidence} bills={draft.bills} />
          {dlg.phase === "review" && <BillRow bill={props.bill} />}
          <ConfirmBar
            text={shownText(prompt, lang, spoken)}
            step={stepNow}
            holdYes={props.bill.busy}
            tapOnly={props.tapOnly}
            voiceNote={voiceNote}
            unclearReply={dlg.phase === "review" ? dlg.unclear : null}
            error={dlg.phase === "review" ? dlg.error : null}
            onYes={onYes}
            onNo={onNo}
          />
          <AnswerTools {...props} />
        </>
      );
    }
    case "asking":
      return (
        <>
          <AskCards ask={dlg.ask} />
          <section aria-label={t("heard.appAsks")} className="flex flex-col gap-3">
            <div data-testid="question-text">
              <SpokenLine text={shownText(dlg.prompt, lang, spoken)} />
            </div>
            <StepLine step={uiStep} waitingText={null} />
            {voiceNote && <p className="text-caption text-gk-subtle">{voiceNote}</p>}
            {dlg.unclear && <p className="break-words text-callout text-gk-yellow">{t("ask.unclear", { text: dlg.unclear })}</p>}
            <ChoiceChips chips={dlg.chips} askKind={dlg.ask.kind} onPick={onChip} label={dlg.prompt.text} />
            {!HAS_OWN_NO.has(dlg.ask.kind) && (
              <Button variant="plain" size="md" icon="xmark" onClick={onNo} className="self-center text-gk-subtle">
                {t("ask.notNow")}
              </Button>
            )}
          </section>
          <AnswerTools {...props} />
        </>
      );
    case "looking":
      return <Working text={t("dlg.looking")} />;
    case "cancelling":
      return <Working text={t("dlg.cancelling")} />;
    case "saved":
      // A save shows the Saved view (with the balance); a cancel shows its line here.
      return dlg.kind === "cancelled" ? <Says prompt={dlg.message} lang={lang} icon="check" /> : null;
    case "idle":
      return dlg.message ? <Says prompt={dlg.message} lang={lang} spoken={spoken} icon="speaker" /> : null;
  }
}

/** Yes/no questions carry their own ✓ / ✗ chips; the others get a separate "not now". */
const HAS_OWN_NO = new Set<Ask["kind"]>(["duplicate", "cancel", "edit_saved", "field"]);

/** Answer by voice or by typing without leaving the sheet (the big mic may be covered). */
function AnswerTools({ mic, voiceBlocked, onMicStart, onMicStop, onType }: DriverSheetProps) {
  const { t } = useLang();
  return (
    <div className="flex items-center justify-center gap-4 pt-1">
      {!voiceBlocked && (
        <MicButton size="compact" state={mic} onStart={onMicStart} onStop={onMicStop} label={t("mic.label")} />
      )}
      <button
        type="button"
        onClick={onType}
        aria-label={t("type.instead")}
        className="inline-flex size-14 items-center justify-center rounded-full bg-gk-raised text-gk-text active:scale-95"
      >
        <Icon name="keyboard" size={24} />
      </button>
    </div>
  );
}

function Working({ text }: { text: string }) {
  return (
    <p role="status" className="flex items-center gap-3 py-6 text-body text-gk-subtle">
      <Spinner size={22} />
      {text}
    </p>
  );
}

function Says({ prompt, lang, spoken = null, icon }: { prompt: Prompt; lang: Lang; spoken?: string | null; icon: "check" | "speaker" }) {
  const { t } = useLang();
  return (
    <div className="flex items-start gap-3 py-2" data-testid="app-says">
      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-gk-raised text-gk-text">
        <Icon name={icon} size={22} />
      </span>
      <p className="min-w-0 break-words pt-1.5 text-body font-medium text-gk-text">{message(t, shownText(prompt, lang, spoken))}</p>
    </div>
  );
}

function BillRow({ bill }: { bill: BillPhoto }) {
  const { t } = useLang();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-12 items-center gap-3">
        {bill.busy ? (
          <Spinner size={22} label={t("common.loading")} />
        ) : bill.url ? (
          <>
            <PhotoThumb src={bill.url} label={t("photo.bill")} className="size-16" />
            <CameraButton variant="plain" size="md" onOpen={bill.onOpen} onFile={bill.onFile}>
              {t("photo.retake")}
            </CameraButton>
            <button
              type="button"
              onClick={bill.onRemove}
              aria-label={t("photo.remove")}
              className="ms-auto inline-flex size-12 shrink-0 items-center justify-center rounded-full text-gk-subtle"
            >
              <Icon name="xmark" size={20} />
            </button>
          </>
        ) : (
          <CameraButton variant="secondary" size="md" fullWidth onOpen={bill.onOpen} onFile={bill.onFile}>
            {t("photo.add")}
          </CameraButton>
        )}
      </div>
      {bill.isSample && <p className="text-caption text-gk-yellow">{t("photo.sample")}</p>}
      {bill.failed && (
        <div role="alert">
          <FieldError>{t("photo.failed")}</FieldError>
        </div>
      )}
    </div>
  );
}

function Cards({ entries, confidence, bills }: { entries: ParsedEntry[]; confidence: FieldConfidence[]; bills?: (number | null)[] }) {
  if (!entries.length) return null;
  return <EntryCardList entries={entries} confidence={confidence} bills={bills} />;
}

/** One saved entry, or the parts of one bill shown as one card. */
function OneUnit({ entries }: { entries: ParsedEntry[] }) {
  return <EntryCardList entries={entries} confidence={entries.map(() => ({}))} bills={entries.length > 1 ? entries.map(() => 1) : undefined} />;
}

/** The cards a question is about: the unsaved draft, or the saved row to cancel / change. */
function AskCards({ ask }: { ask: Ask }) {
  const { t } = useLang();
  switch (ask.kind) {
    case "cancel":
      return (
        <>
          <h2 className="text-caption font-medium text-gk-subtle">{t("ask.savedEntry")}</h2>
          <OneUnit entries={ask.parts ?? [ask.entry]} />
        </>
      );
    case "edit_saved":
      return (
        <>
          <h2 className="text-caption font-medium text-gk-subtle">{t("ask.savedEntry")}</h2>
          <OneUnit entries={ask.bill?.old ?? [ask.entry]} />
          <h2 className="flex items-center gap-1.5 text-caption font-medium text-gk-subtle">
            <Icon name="chevron-down" size={16} />
            {t("ask.changeTo")}
          </h2>
          <OneUnit entries={ask.bill?.fixed ?? [ask.fixed]} />
        </>
      );
    default:
      return <Cards entries={ask.draft.entries} confidence={ask.draft.confidence} bills={ask.draft.bills} />;
  }
}
