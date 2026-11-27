"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { UnderstandResult } from "@/lib/ai";
import { formatInr } from "@/lib/money";
import { reply } from "@/lib/parser/questions";
import type { Lang, ParsedEntry } from "@/lib/types";
import {
  AUDIO_NOT_SAVED,
  DEFAULT_LANG,
  VOICE_NOTICES,
  detectVoiceSupport,
  startVoiceCapture,
  type NoticeKind,
  type VoiceCaptureHandle,
  type VoiceCaptureResult,
} from "@/lib/speech/stt";
import { EntryCardList } from "@/components/driver/EntryCard";
import LangChip from "@/components/driver/LangChip";
import MicButton, { type MicState } from "@/components/driver/MicButton";
import TypeInstead from "@/components/driver/TypeInstead";

export type InputVia = "voice" | "typed";

/**
 * The one seam for driver input: every finished utterance (spoken, typed, and later the
 * demo script) arrives here as text plus the voice clip, if one was kept. `via` is only
 * for display; a spoken note can arrive without a clip (Android, tiny clip).
 */
export type TranscriptHandler = (text: string, audio: Blob | null, via?: InputVia) => void;

export interface DriverHeader {
  truckPlate: string;
  driverName: string;
  /** Advance minus confirmed spends, whole rupees; can be negative. */
  balanceInr: number;
  /** True while the header shows placeholder numbers (real data arrives in Task 07). */
  sample?: boolean;
}

export const SAMPLE_HEADER: DriverHeader = {
  truckPlate: "AP39 TB 7788",
  driverName: "Suresh",
  balanceInr: 10000,
  sample: true,
};

/** The last utterance shown on screen ("You said"). */
interface LastHeard {
  text: string;
  via: InputVia;
  audioUrl: string | null;
  audioBytes: number;
}

interface Notice {
  kind: NoticeKind;
  /** For `noisy`: what the recogniser thought it heard. */
  heard?: string;
}

/**
 * What /api/understand made of the last utterance. Tasks 07/08 drive read-back,
 * confirm and questions from `result`; nothing is saved at this stage.
 */
type Understanding =
  | { status: "loading" }
  | { status: "done"; result: UnderstandResult }
  | { status: "error" };

interface DriverScreenProps {
  header?: DriverHeader;
  initialLang?: Lang;
}

// Voice support never changes while the page is open, so there is nothing to subscribe to.
// useSyncExternalStore gives "unknown" during server render and the real answer after
// hydration, without a hydration mismatch.
const subscribeNever = () => () => {};
const readVoiceSupport = () => detectVoiceSupport();
const serverVoiceSupport = () => "unknown" as const;

export default function DriverScreen({ header = SAMPLE_HEADER, initialLang = DEFAULT_LANG }: DriverScreenProps) {
  const support = useSyncExternalStore(subscribeNever, readVoiceSupport, serverVoiceSupport);
  const voiceBlocked = support === "unsupported" || support === "insecure";

  const [lang, setLang] = useState<Lang>(initialLang);
  const [mic, setMic] = useState<MicState>("idle");
  const [live, setLive] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  // null = follow the default (open when voice is blocked); true/false = the driver's choice.
  const [typingChoice, setTypingChoice] = useState<boolean | null>(null);
  const [lastHeard, setLastHeard] = useState<LastHeard | null>(null);
  const [understanding, setUnderstanding] = useState<Understanding | null>(null);
  // null until /api/config answers; false shows the "AI key not set" banner.
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);

  // Mutable session bits that must not trigger renders. One stable object, so the
  // unmount cleanup below sees the latest values.
  // `understand` is the in-flight /api/understand request. It is aborted when a newer
  // utterance arrives, so an old answer never replaces a new one.
  const session = useRef<{
    capture: VoiceCaptureHandle | null;
    audioUrl: string | null;
    understand: AbortController | null;
  }>({
    capture: null,
    audioUrl: null,
    understand: null,
  });

  useEffect(() => {
    const current = session.current;
    return () => {
      current.capture?.abort();
      current.capture = null;
      current.understand?.abort();
      if (current.audioUrl) URL.revokeObjectURL(current.audioUrl);
    };
  }, []);

  // Optional AI mode: the server only says yes or no, never sends a key.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/config", { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { aiEnabled?: unknown } | null) => {
        if (typeof data?.aiEnabled === "boolean") setAiEnabled(data.aiEnabled);
      })
      .catch(() => {
        // Unknown is fine: the parser works either way, there is just no banner.
      });
    return () => controller.abort();
  }, []);

  // ---- the seam -------------------------------------------------------------
  // Every finished utterance: show what was heard, then ask /api/understand for cards.
  // The clip stays here (Task 07 sends it with the confirmed entries).
  const onTranscript = useCallback<TranscriptHandler>(
    (text, audio, via = "typed") => {
      const s = session.current;
      if (s.audioUrl) URL.revokeObjectURL(s.audioUrl);
      s.audioUrl = audio ? URL.createObjectURL(audio) : null;
      setLastHeard({ text, via, audioUrl: s.audioUrl, audioBytes: audio?.size ?? 0 });

      s.understand?.abort();
      const controller = new AbortController();
      s.understand = controller;
      setUnderstanding({ status: "loading" });
      requestUnderstanding(text, lang, controller.signal)
        .then((result) => setUnderstanding({ status: "done", result }))
        .catch(() => {
          if (!controller.signal.aborted) setUnderstanding({ status: "error" });
        })
        .finally(() => {
          if (s.understand === controller) s.understand = null;
        });
    },
    [lang],
  );
  // ---------------------------------------------------------------------------

  const handleCaptureDone = useCallback(
    (result: VoiceCaptureResult) => {
      session.current.capture = null;
      setMic("idle");
      setLive("");
      if (result.outcome === "ok") {
        onTranscript(result.transcript, result.audio, "voice");
        return;
      }
      if (result.outcome === "aborted") {
        // Released during the first permission prompt: say the mic is now ready.
        if (result.beforeStart) setNotice({ kind: "ready" });
        return;
      }
      setNotice({ kind: result.outcome, heard: result.transcript || undefined });
      if (VOICE_NOTICES[result.outcome].offerTyping) setTypingChoice(true);
    },
    [onTranscript],
  );

  const startListening = useCallback(() => {
    if (session.current.capture) return;
    if (voiceBlocked) {
      setNotice({ kind: support });
      setTypingChoice(true);
      return;
    }
    setNotice(null);
    setLive("");
    setMic("starting");
    session.current.capture = startVoiceCapture({
      lang,
      onListening: () => setMic("listening"),
      onInterim: setLive,
      onDone: handleCaptureDone,
    });
  }, [handleCaptureDone, lang, support, voiceBlocked]);

  const stopListening = useCallback(() => {
    const capture = session.current.capture;
    if (!capture) return;
    setMic("finishing");
    capture.stop();
  }, []);

  const handleTyped = useCallback(
    (text: string) => {
      setNotice(null);
      onTranscript(text, null, "typed");
    },
    [onTranscript],
  );

  const shownNotice: Notice | null = notice ?? (voiceBlocked ? { kind: support } : null);
  const typingOpen = typingChoice ?? voiceBlocked;
  const busy = mic !== "idle";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-4 pb-10 pt-4">
      <DriverHeaderCard header={header} />

      {aiEnabled === false && (
        <p className="rounded-xl border-2 border-blue-800 bg-blue-50 px-3 py-2 text-sm text-neutral-900">
          AI key not set, using built-in parser / AI key nahi hai, built-in parser chal raha hai
        </p>
      )}

      <LangChip value={lang} onChange={setLang} disabled={busy} />

      <section aria-label="Speak a spend / खर्चा बोलिए" className="flex flex-col items-center gap-4 pt-2">
        <MicButton state={mic} unavailable={voiceBlocked} onStart={startListening} onStop={stopListening} />

        {busy && (
          <div className="w-full rounded-2xl border-2 border-red-700 bg-red-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
              Hearing / सुन रहे हैं
            </p>
            {/* Live guesses change many times a second; not announced, the final text is. */}
            <p aria-live="off" className="min-h-7 break-words text-lg text-neutral-900">
              {live || "…"}
            </p>
          </div>
        )}
      </section>

      <div aria-live="polite" className="flex flex-col gap-4 empty:hidden">
        {shownNotice && <NoticeBox notice={shownNotice} />}
        {lastHeard && <LastHeardCard heard={lastHeard} />}
        {understanding && <UnderstandingPanel understanding={understanding} lang={lang} />}
      </div>

      {!lastHeard && !shownNotice && !busy && (
        <p className="rounded-2xl bg-neutral-100 p-3 text-base text-neutral-800">
          Say it like a voice note / वॉइस नोट की तरह बोलिए:{" "}
          <span className="font-semibold">“Nagpur cross kiya, 120 litre diesel bhara, 11,400 diya UPI se”</span>
        </p>
      )}

      <TypeInstead open={typingOpen} onOpenChange={setTypingChoice} onSubmit={handleTyped} disabled={busy} />
    </main>
  );
}

/** POST the transcript. Rejects on network or HTTP errors (shown as a "try again" line). */
async function requestUnderstanding(text: string, lang: Lang, signal: AbortSignal): Promise<UnderstandResult> {
  const res = await fetch("/api/understand", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, lang }),
    signal,
  });
  if (!res.ok) throw new Error(`understand failed: HTTP ${res.status}`);
  return (await res.json()) as UnderstandResult;
}

function DriverHeaderCard({ header }: { header: DriverHeader }) {
  return (
    <header className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold leading-tight">Gaadi Khata / गाड़ी खाता</h1>
        <Link
          href="/"
          className="inline-flex min-h-12 items-center rounded-lg px-3 text-base font-semibold text-blue-800 underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
        >
          Home / होम
        </Link>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-2xl bg-neutral-900 p-4 text-white">
        <div className="min-w-0">
          <dt className="text-sm text-neutral-300">Truck / ट्रक</dt>
          <dd className="break-words text-lg font-semibold">{header.truckPlate}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm text-neutral-300">Driver / ड्राइवर</dt>
          <dd className="break-words text-lg font-semibold">{header.driverName}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-sm text-neutral-300">Balance / बाकी</dt>
          <dd className={`text-3xl font-bold ${header.balanceInr < 0 ? "text-red-300" : "text-white"}`}>
            {formatInr(header.balanceInr)}
          </dd>
        </div>
      </dl>
      {header.sample && (
        <p className="text-sm text-neutral-700">Sample numbers for now / अभी नमूना आँकड़े</p>
      )}
    </header>
  );
}

const TONE_STYLES: Record<"info" | "warn" | "error", string> = {
  info: "border-blue-800 bg-blue-50",
  warn: "border-amber-600 bg-amber-50",
  error: "border-red-700 bg-red-50",
};

function NoticeBox({ notice }: { notice: Notice }) {
  const text = VOICE_NOTICES[notice.kind];
  return (
    <div role={text.tone === "error" ? "alert" : "status"} className={`rounded-2xl border-2 p-4 ${TONE_STYLES[text.tone]}`}>
      {notice.kind === "noisy" && (
        <span className="mb-2 inline-block rounded-full bg-amber-600 px-3 py-1 text-sm font-bold text-white">
          Noisy / शोर
        </span>
      )}
      <p className="text-lg font-bold text-neutral-900">{text.say}</p>
      <p className="text-base text-neutral-900">{text.hi}</p>
      <p className="text-base text-neutral-800">{text.en}</p>
      {notice.heard && (
        <p className="mt-2 break-words text-sm text-neutral-800">
          Heard / सुना: “{notice.heard}”
        </p>
      )}
      {text.hint && (
        <p className="mt-2 text-sm text-neutral-800">
          {text.hint.en} / {text.hint.hi}
        </p>
      )}
    </div>
  );
}

function LastHeardCard({ heard }: { heard: LastHeard }) {
  return (
    <section aria-label="You said / आपने कहा" className="rounded-2xl border-2 border-neutral-900 bg-white p-4">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-700">You said / आपने कहा</h2>
        <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-xs font-semibold text-neutral-900">
          {heard.via === "voice" ? "Voice / आवाज़" : "Typed / लिखा"}
        </span>
      </div>
      <p className="break-words text-xl font-semibold text-neutral-900">{heard.text}</p>
      {heard.via === "voice" &&
        (heard.audioUrl ? (
          <div className="mt-3 flex flex-col gap-1">
            <span className="text-sm text-neutral-700">
              Your clip / आपकी क्लिप ({Math.max(1, Math.round(heard.audioBytes / 1024))} KB)
            </span>
            <audio controls src={heard.audioUrl} className="h-12 w-full" />
          </div>
        ) : (
          <p className="mt-3 text-sm text-neutral-700">
            {AUDIO_NOT_SAVED.en} / {AUDIO_NOT_SAVED.hi}
          </p>
        ))}
    </section>
  );
}

// ---- understanding result ----------------------------------------------------

const FIELD_LABELS: Partial<Record<keyof ParsedEntry, string>> = {
  amount_inr: "Amount / रकम",
  category: "Category / किस चीज़ का",
  payment_mode: "Paid by / भुगतान",
  quantity: "Quantity / मात्रा",
  place: "Place / जगह",
};

/**
 * The line the app says back for this result (spoken from Task 07 on): the
 * parser's question when there is one, else the fixed reply for the intent.
 */
function spokenLine(result: UnderstandResult, lang: Lang): { asking: boolean; text: string } | null {
  if (result.question) return { asking: true, text: result.question };
  switch (result.intent) {
    case "empty":
    case "unrecognised":
    case "no_expense":
      return { asking: false, text: reply(result.intent, lang) };
    case "confirm_yes":
    case "confirm_no":
      // Nothing is waiting for a yes/no yet (read-back and confirm arrive in Task 07).
      return {
        asking: false,
        text: lang === "te" ? "Ippudu confirm cheyyadaniki emi ledu" : "Abhi confirm karne ke liye kuch nahi hai",
      };
    default:
      return null;
  }
}

function correctionValue(correction: NonNullable<UnderstandResult["correction"]>): string {
  return correction.field === "amount_inr" && typeof correction.value === "number"
    ? formatInr(correction.value)
    : String(correction.value);
}

function UnderstandingPanel({ understanding, lang }: { understanding: Understanding; lang: Lang }) {
  if (understanding.status === "loading") {
    return (
      <p role="status" className="rounded-2xl bg-neutral-100 p-3 text-base text-neutral-900">
        Understanding… / समझ रहे हैं…
      </p>
    );
  }
  if (understanding.status === "error") {
    return (
      <p role="alert" className="rounded-2xl border-2 border-red-700 bg-red-50 p-3 text-base text-neutral-900">
        Could not check that right now, please try again / अभी समझ नहीं पाए, फिर से कोशिश करें
      </p>
    );
  }

  const { result } = understanding;
  const line = spokenLine(result, lang);
  return (
    <section aria-label="What the app understood / ऐप ने क्या समझा" className="flex flex-col gap-3">
      {result.entries.length > 0 && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-neutral-900">Check these / ये देखिए</h2>
            <span className="text-sm text-neutral-700">Not saved yet / अभी सेव नहीं हुआ</span>
          </div>
          <EntryCardList entries={result.entries} confidence={result.confidence} />
        </>
      )}

      {result.intent === "correction" && result.correction && (
        <p className="rounded-2xl border-2 border-blue-800 bg-blue-50 p-3 text-base text-neutral-900">
          Correction heard / सुधार सुना: {FIELD_LABELS[result.correction.field] ?? result.correction.field} →{" "}
          <span className="font-bold">{correctionValue(result.correction)}</span>
        </p>
      )}

      {line && (
        <div
          className={`rounded-2xl border-2 p-3 ${line.asking ? "border-amber-600 bg-amber-50" : "border-blue-800 bg-blue-50"}`}
        >
          <p className="text-sm font-semibold text-neutral-800">
            {line.asking ? "App asks / ऐप पूछ रहा है" : "App says / ऐप कह रहा है"}
          </p>
          <p className="break-words text-lg font-bold text-neutral-900">{line.text}</p>
          {result.options && result.options.length > 0 && (
            <p className="mt-1 text-base text-neutral-900">
              Options / विकल्प: {result.options.map((o) => formatInr(o)).join("  ·  ")}
            </p>
          )}
        </div>
      )}

      <p className="text-sm text-neutral-700">
        {result.source === "ai"
          ? "Understood by AI, checked by built-in parser / AI ने समझा, पार्सर ने जाँचा"
          : "Understood by built-in parser / बिल्ट-इन पार्सर ने समझा"}
        {result.aiNote && <span className="block">AI note / AI नोट: {result.aiNote}</span>}
      </p>
    </section>
  );
}
