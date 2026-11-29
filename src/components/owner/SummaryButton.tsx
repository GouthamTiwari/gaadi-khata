"use client";

import { useRef, useState } from "react";
import {
  cancelSpeech,
  NO_TTS_NOTE,
  speak,
  speechTimeoutMs,
  TELUGU_FALLBACK_NOTE,
  type SpeakResult,
  type SpeakText,
} from "@/lib/speech/tts";
import type { Summary, SummaryLang } from "@/lib/summary";

/** /api/summary answer; `speechHindi` comes with lang=te for the no-Telugu-voice fallback. */
type SummaryResponse = Summary & { speechHindi?: string };

/**
 * Speech adapter (a prop so tests can fake it). Same shape as `speak` in
 * tts.ts: resolves when speaking ends, never rejects.
 */
export type SpeakFn = (what: SpeakText, lang: SummaryLang) => Promise<SpeakResult>;

/** The summary can run ~30 s, longer than tts.ts's 30 s cap for the short read-back. */
function summaryTimeoutMs(text: string): number {
  return Math.min(90_000, Math.max(speechTimeoutMs(text), 2_500 + text.length * 90));
}

const ttsSpeak: SpeakFn = (what, lang) => speak(what, lang, { timeoutMs: summaryTimeoutMs(what.text) });
const ttsStop = () => cancelSpeech();

/** What to show under the text after speaking, if anything. */
function noteFor(result: SpeakResult): string | null {
  if (result.outcome === "unsupported") return `${NO_TTS_NOTE.en} / ${NO_TTS_NOTE.hi}`;
  if (result.outcome === "error") return "Voice did not play; please read the text / आवाज़ नहीं चली, कृपया लिखा हुआ पढ़िए";
  if (result.plan?.teluguFallback) return `${TELUGU_FALLBACK_NOTE.en} / ${TELUGU_FALLBACK_NOTE.hi}`;
  return null;
}

// ---------------------------------------------------------------------------

const LANG_OPTIONS: { value: SummaryLang; label: string }[] = [
  { value: "hi", label: "Hindi / हिंदी" },
  { value: "te", label: "Telugu / తెలుగు" },
];

type Status = "idle" | "loading" | "speaking" | "done" | "failed";

interface SummaryButtonProps {
  /** Speech adapter; defaults to `speak` from tts.ts. */
  speak?: SpeakFn;
  stop?: () => void;
}

/** "Aaj ka hisaab": fetches today's summary, shows it and reads it aloud. */
export default function SummaryButton({ speak: speakFn = ttsSpeak, stop = ttsStop }: SummaryButtonProps) {
  const [lang, setLang] = useState<SummaryLang>("hi");
  const [status, setStatus] = useState<Status>("idle");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Ignores a late answer from an earlier press (or the other language).
  const run = useRef(0);

  async function play() {
    const id = ++run.current;
    setStatus("loading");
    setNote(null);
    let data: SummaryResponse;
    try {
      const res = await fetch(`/api/summary?lang=${lang}`, { cache: "no-store" });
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
    const result = await speakFn({ text: data.speech, hindiFallback: data.speechHindi }, data.lang);
    if (id !== run.current) return;
    setNote(noteFor(result));
    setStatus("done");
  }

  function chooseLang(next: SummaryLang) {
    if (next === lang) return;
    run.current += 1;
    stop();
    setLang(next);
    setSummary(null);
    setNote(null);
    setStatus("idle");
  }

  function stopSpeaking() {
    run.current += 1;
    stop();
    setStatus("done");
  }

  return (
    <section aria-label="Today's summary / आज का हिसाब" className="flex flex-col gap-3 rounded-2xl border-2 border-neutral-900 bg-amber-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void play()}
          disabled={status === "loading"}
          className="min-h-12 flex-1 basis-56 rounded-xl bg-neutral-900 px-4 text-lg font-bold text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 disabled:opacity-70"
        >
          🔊 Aaj ka hisaab / आज का हिसाब
        </button>
        <div role="group" aria-label="Summary language / भाषा" className="flex gap-2">
          {LANG_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={lang === o.value}
              onClick={() => chooseLang(o.value)}
              className={`min-h-12 rounded-xl border-2 border-neutral-900 px-3 text-base font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                lang === o.value ? "bg-neutral-900 text-white" : "bg-white text-neutral-900"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite" className="flex flex-col gap-2">
        {status === "loading" && <p className="text-base">Loading… / लोड हो रहा है…</p>}
        {status === "failed" && (
          <p role="alert" className="text-base font-semibold text-red-800">
            Could not load the summary. Try again. / हिसाब लोड नहीं हुआ, फिर से दबाएँ।
          </p>
        )}
        {summary && (
          <p lang={summary.lang} className="rounded-xl bg-white p-3 text-lg leading-relaxed text-neutral-900">
            {summary.display}
          </p>
        )}
        {note && <p className="text-sm text-neutral-800">{note}</p>}
      </div>

      {status === "speaking" && (
        <button
          type="button"
          onClick={stopSpeaking}
          className="min-h-12 self-start rounded-xl border-2 border-neutral-900 bg-white px-4 text-base font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
        >
          ■ Stop / रोकें
        </button>
      )}
    </section>
  );
}
