"use client";

import { useRef, useState } from "react";
import { Button, Card, FieldError } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { speakNatural } from "@/lib/speech/natural";
import { NO_VOICE_NOTE, cancelSpeech, speechTimeoutMs, type SpeakResult, type SpeakText } from "@/lib/speech/tts";
import type { Summary, SummaryLang } from "@/lib/summary";

/** /api/summary answer; `speechLang` is the spoken language, `speechHindi` comes with Telugu for the no-Telugu-voice fallback. */
type SummaryResponse = Summary & { speechLang?: SummaryLang; speechHindi?: string };

/**
 * Speech adapter (a prop so tests can fake it). Same shape as `speak` in
 * tts.ts: resolves when speaking ends, never rejects.
 */
export type SpeakFn = (what: SpeakText, lang: SummaryLang) => Promise<SpeakResult>;

/** The summary can run ~30 s, longer than tts.ts's 30 s cap for the short read-back. */
function summaryTimeoutMs(text: string): number {
  return Math.min(90_000, Math.max(speechTimeoutMs(text), 2_500 + text.length * 90));
}

// ElevenLabs when the server has it on, else the phone's voice.
const ttsSpeak: SpeakFn = (what, lang) => speakNatural(what, lang, { timeoutMs: summaryTimeoutMs(what.text) });
const ttsStop = () => cancelSpeech();

type Status = "idle" | "loading" | "speaking" | "done" | "failed";

interface SummaryButtonProps {
  /** Speech adapter; defaults to `speak` from tts.ts. */
  speak?: SpeakFn;
  stop?: () => void;
}

/**
 * "Today's account": fetches today's summary, shows it and reads it aloud in
 * the owner's language (Task 19 writes it in all ten, plates digit by digit).
 */
export default function SummaryButton({ speak: speakFn = ttsSpeak, stop = ttsStop }: SummaryButtonProps) {
  // Shown in the app language, spoken in the voice language.
  const { t, lang: appLang, voiceLang } = useLang();
  const lang: SummaryLang = appLang;
  const [status, setStatus] = useState<Status>("idle");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Ignores a late answer from an earlier press.
  const run = useRef(0);

  async function play() {
    const id = ++run.current;
    setStatus("loading");
    setNote(null);
    let data: SummaryResponse;
    try {
      const res = await fetch(`/api/summary?lang=${lang}&voice=${voiceLang}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = (await res.json()) as SummaryResponse;
    } catch {
      if (id === run.current) setStatus("failed");
      return;
    }
    if (id !== run.current) return;
    setSummary(data);
    setStatus("speaking");
    // tts.ts reads `hindiFallback` instead when Telugu is asked but no Telugu voice exists.
    const spokenIn = data.speechLang ?? data.lang;
    const result = await speakFn({ text: data.speech, hindiFallback: data.speechHindi }, spokenIn);
    if (id !== run.current) return;
    if (result.outcome === "unsupported") setNote(t("voice.noReadAloud"));
    else if (result.outcome === "error") setNote(t("voice.playFailed"));
    else if (result.plan?.noVoice) setNote(NO_VOICE_NOTE[spokenIn]);
    else if (result.plan?.teluguFallback) setNote(t("voice.teluguFallback"));
    setStatus("done");
  }

  function stopSpeaking() {
    run.current += 1;
    stop();
    setStatus("done");
  }

  const speaking = status === "speaking";
  return (
    <section aria-label={t("summary.button")} className="flex flex-col gap-3">
      <Button
        variant={speaking ? "secondary" : "primary"}
        icon={speaking ? "stop" : "speaker"}
        fullWidth
        loading={status === "loading"}
        loadingLabel={t("common.loading")}
        onClick={speaking ? stopSpeaking : () => void play()}
      >
        {speaking ? t("summary.stop") : t("summary.button")}
      </Button>
      <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {status === "failed" && (
          <div role="alert">
            <FieldError>{t("err.loadFailed")}</FieldError>
          </div>
        )}
        {summary && (
          <Card tone="raised" className="motion-safe:animate-gk-fade-in">
            <p lang={summary.lang} className="text-body leading-relaxed text-gk-text">
              {summary.display}
            </p>
          </Card>
        )}
        {note && <p className="text-caption text-gk-subtle">{note}</p>}
      </div>
    </section>
  );
}
