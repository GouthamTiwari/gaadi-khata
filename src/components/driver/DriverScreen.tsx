"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Lang } from "@/lib/types";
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

/** The last utterance shown on screen. Task 06 turns this into entry cards. */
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

  // Mutable session bits that must not trigger renders. One stable object, so the
  // unmount cleanup below sees the latest values.
  const session = useRef<{ capture: VoiceCaptureHandle | null; audioUrl: string | null }>({
    capture: null,
    audioUrl: null,
  });

  useEffect(() => {
    const current = session.current;
    return () => {
      current.capture?.abort();
      current.capture = null;
      if (current.audioUrl) URL.revokeObjectURL(current.audioUrl);
    };
  }, []);

  // ---- the seam -------------------------------------------------------------
  // For now it only shows the text. Task 06 sends it to /api/understand and shows cards.
  const onTranscript = useCallback<TranscriptHandler>((text, audio, via = "typed") => {
    const s = session.current;
    if (s.audioUrl) URL.revokeObjectURL(s.audioUrl);
    s.audioUrl = audio ? URL.createObjectURL(audio) : null;
    setLastHeard({ text, via, audioUrl: s.audioUrl, audioBytes: audio?.size ?? 0 });
  }, []);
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

// Until Task 03's formatInr is merged: Indian digit grouping, whole rupees, sign in front.
function formatRupees(amount: number): string {
  const digits = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.abs(amount));
  return `${amount < 0 ? "−" : ""}₹${digits}`;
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
            {formatRupees(header.balanceInr)}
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
