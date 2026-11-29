"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { UnderstandResult } from "@/lib/ai";
import { formatInr } from "@/lib/money";
import { canSaveReview, canStopEarly, decideReply, finalReplyText, replyText } from "@/lib/confirm-flow";
import { reply } from "@/lib/parser/questions";
import { buildReadback, buildReask, readbackLang, type ReadbackLang } from "@/lib/readback";
import type { FieldConfidence, Lang, ParsedEntry } from "@/lib/types";
import {
  AUDIO_NOT_SAVED,
  DEFAULT_LANG,
  VOICE_NOTICES,
  browserVoiceEnv,
  detectVoiceSupport,
  startVoiceCapture,
  type NoticeKind,
  type VoiceCaptureHandle,
  type VoiceCaptureResult,
} from "@/lib/speech/stt";
import { cancelSpeech, loadVoices, planVoice, playChime, speak, ttsSupported } from "@/lib/speech/tts";
import ConfirmBar, { type ConfirmStep } from "@/components/driver/ConfirmBar";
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

/** One truck in the picker (from /api/trucks). */
interface TruckOption {
  id: number;
  plate: string;
  driverName: string | null;
}

/** GET /api/driver/<truckId>. */
interface DriverInfo {
  truck: { id: number; plate: string };
  driver: { id: number; name: string; lang: Lang } | null;
  trip: { id: number; status: "open" | "closed"; from_city: string; to_city: string } | null;
  balanceInr: number | null;
  balanceText: string | null;
}

/** The seed's first truck (Raju, Telugu) is the default driver. */
const DEFAULT_PLATE = "TS08 UA 4521";
const TRUCK_STORAGE_KEY = "gaadi-khata.driver.truckId";

/** Same cap as the server (src/lib/audio-store.ts); a bigger clip is left out, the entry still saves. */
const MAX_CLIP_BYTES = 2 * 1024 * 1024;

/** How long the automatic "haan / nahi" listening stays open after the read-back. */
const CONFIRM_LISTEN_MS = 7000;
/** After a settled haan / nahi, wait this long for more words ("sari ... kaadu") before stopping. */
const CONFIRM_SETTLE_MS = 700;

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

/** What /api/understand made of the last utterance. Nothing is saved at this stage. */
type Understanding =
  | { status: "loading" }
  | { status: "done"; result: UnderstandResult }
  | { status: "error" };

/**
 * Entries waiting for the driver's yes/no. Holds everything the save needs, so a
 * truck or language change mid-review cannot send them to the wrong place.
 */
interface Review {
  id: number;
  entries: ParsedEntry[];
  confidence: FieldConfidence[];
  transcript: string;
  audio: Blob | null;
  /** The driver's chosen language (used to understand his yes/no). */
  lang: Lang;
  /** The language actually spoken (Hindi when Telugu has no voice here). */
  speakLang: ReadbackLang;
  truckId: number;
  tripId: number;
  /** The sentence on screen = the sentence being spoken. */
  text: string;
  /** The Telugu read-back, kept for the screen when Hindi is spoken instead. */
  teluguText: string | null;
  step: ConfirmStep;
  /** How many times the app has asked (the re-ask happens once). */
  asked: number;
  teluguFallback: boolean;
  ttsMissing: boolean;
  unclear: string | null;
  error: string | null;
}

/** What happened to the last review; shown until the next utterance. */
type Outcome =
  | { kind: "saved"; count: number; balanceText: string | null; audioSaved: boolean; hadAudio: boolean }
  | { kind: "discarded" };

type CapturePurpose = "spend" | "confirm";

interface DriverScreenProps {
  /** Language before the driver's own language is known (and if the DB has none). */
  initialLang?: Lang;
}

// Voice support never changes while the page is open, so there is nothing to subscribe to.
// useSyncExternalStore gives "unknown" during server render and the real answer after
// hydration, without a hydration mismatch.
const subscribeNever = () => () => {};
const readVoiceSupport = () => detectVoiceSupport();
const serverVoiceSupport = () => "unknown" as const;

function readSavedTruckId(): number | null {
  try {
    const raw = window.localStorage.getItem(TRUCK_STORAGE_KEY);
    return raw && /^\d+$/.test(raw) ? Number(raw) : null;
  } catch {
    return null; // private mode or blocked storage
  }
}

function saveTruckId(id: number): void {
  try {
    window.localStorage.setItem(TRUCK_STORAGE_KEY, String(id));
  } catch {
    // Not remembered; the default truck is used next time.
  }
}

function clipToSend(audio: Blob | null): Blob | null {
  if (!audio || audio.size === 0 || audio.size > MAX_CLIP_BYTES) return null;
  return audio.type.toLowerCase().startsWith("audio/") ? audio : null;
}

function clipFileName(type: string): string {
  if (type.includes("mp4")) return "clip.m4a";
  if (type.includes("ogg")) return "clip.ogg";
  return "clip.webm";
}

function saveErrorText(status: number, message: string | undefined): string {
  if (status === 409) return "Trip is closed, cannot save / ट्रिप बंद है, सेव नहीं हो सकता";
  if (status === 0) return "No network, not saved. Tap ✓ to try again / नेटवर्क नहीं, ✓ दबाकर फिर कोशिश करें";
  return `Could not save${message ? ` (${message})` : ""}. Tap ✓ to try again / सेव नहीं हुआ, ✓ दबाकर फिर कोशिश करें`;
}

export default function DriverScreen({ initialLang = DEFAULT_LANG }: DriverScreenProps) {
  const support = useSyncExternalStore(subscribeNever, readVoiceSupport, serverVoiceSupport);
  const voiceBlocked = support === "unsupported" || support === "insecure";

  // ---- who is driving --------------------------------------------------------
  const [trucks, setTrucks] = useState<TruckOption[] | null>(null);
  const [truckId, setTruckId] = useState<number | null>(null);
  const [info, setInfo] = useState<DriverInfo | null>(null);
  const [infoError, setInfoError] = useState(false);

  // null = follow the driver's language from the DB; set once the driver taps a chip.
  const [langChoice, setLangChoice] = useState<Lang | null>(null);
  const driverLang: Lang | null = info?.driver ? (info.driver.lang === "te" ? "te" : "hi") : null;
  const lang: Lang = langChoice ?? driverLang ?? initialLang;

  const [mic, setMic] = useState<MicState>("idle");
  const [live, setLive] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  // null = follow the default (open when voice is blocked); true/false = the driver's choice.
  const [typingChoice, setTypingChoice] = useState<boolean | null>(null);
  const [lastHeard, setLastHeard] = useState<LastHeard | null>(null);
  const [understanding, setUnderstanding] = useState<Understanding | null>(null);
  // null until /api/config answers; false shows the "AI key not set" banner.
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const [review, setReviewState] = useState<Review | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  // Mutable session bits that must not trigger renders. One stable object, so the
  // unmount cleanup and async callbacks always see the latest values.
  const session = useRef<{
    capture: VoiceCaptureHandle | null;
    /** Bumped for every capture; a result from an older capture is ignored. */
    captureSeq: number;
    purpose: CapturePurpose;
    confirmTimer: ReturnType<typeof setTimeout> | undefined;
    settleTimer: ReturnType<typeof setTimeout> | undefined;
    /** Everything heard so far in a confirm capture (settled + guessed words). */
    replyHeard: string;
    audioUrl: string | null;
    understand: AbortController | null;
    review: Review | null;
    reviewSeq: number;
    info: DriverInfo | null;
    truckId: number | null;
  }>({
    capture: null,
    captureSeq: 0,
    purpose: "spend",
    confirmTimer: undefined,
    settleTimer: undefined,
    replyHeard: "",
    audioUrl: null,
    understand: null,
    review: null,
    reviewSeq: 0,
    info: null,
    truckId: null,
  });

  /** Review lives in a ref (for async callbacks) and in state (for rendering). */
  const setReview = useCallback((next: Review | null) => {
    session.current.review = next;
    setReviewState(next);
  }, []);
  const patchReview = useCallback(
    (id: number, patch: Partial<Review>) => {
      const cur = session.current.review;
      if (!cur || cur.id !== id) return null;
      const next = { ...cur, ...patch };
      setReview(next);
      return next;
    },
    [setReview],
  );

  useEffect(() => {
    const current = session.current;
    return () => {
      current.capture?.abort();
      current.capture = null;
      clearTimeout(current.confirmTimer);
      current.understand?.abort();
      cancelSpeech();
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

  // The truck list for the picker; then the remembered truck, else TS08 UA 4521.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/trucks", { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { trucks?: Array<{ truck: { id: number; plate: string }; driver: { name: string } | null }> }) => {
        const list: TruckOption[] = (data.trucks ?? []).map((t) => ({
          id: t.truck.id,
          plate: t.truck.plate,
          driverName: t.driver?.name ?? null,
        }));
        setTrucks(list);
        const saved = readSavedTruckId();
        const pick = list.find((t) => t.id === saved) ?? list.find((t) => t.plate === DEFAULT_PLATE) ?? list[0];
        if (pick) {
          session.current.truckId = pick.id;
          setTruckId(pick.id);
        } else setInfoError(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setInfoError(true);
      });
    return () => controller.abort();
  }, []);

  const loadInfo = useCallback((id: number, signal?: AbortSignal) => {
    return fetch(`/api/driver/${id}`, { signal, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<DriverInfo>) : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        // Ignore an answer for a truck that is no longer selected.
        if (session.current.truckId !== id) return;
        session.current.info = data;
        setInfo(data);
        setInfoError(false);
      })
      .catch(() => {
        if (!signal?.aborted) setInfoError(true);
      });
  }, []);

  useEffect(() => {
    if (truckId === null) return;
    const controller = new AbortController();
    void loadInfo(truckId, controller.signal);
    return () => controller.abort();
  }, [truckId, loadInfo]);

  const chooseTruck = useCallback((id: number) => {
    saveTruckId(id);
    session.current.truckId = id;
    session.current.info = null;
    setInfo(null);
    setTruckId(id);
  }, []);

  // ---- listening ------------------------------------------------------------

  const stopConfirmTimer = () => {
    clearTimeout(session.current.confirmTimer);
    clearTimeout(session.current.settleTimer);
    session.current.confirmTimer = undefined;
    session.current.settleTimer = undefined;
  };

  /** Throws away any running capture (its late result is ignored by the sequence check). */
  const dropCapture = useCallback(() => {
    const s = session.current;
    stopConfirmTimer();
    if (s.capture) {
      s.captureSeq += 1;
      s.capture.abort();
      s.capture = null;
    }
    setMic("idle");
    setLive("");
  }, []);

  // Refs to functions defined below, so the capture callback always calls the latest.
  const handlers = useRef<{
    spend: (result: VoiceCaptureResult) => void;
    confirm: (result: VoiceCaptureResult) => void;
  }>({ spend: () => {}, confirm: () => {} });

  const beginCapture = useCallback(
    (purpose: CapturePurpose, captureLang: Lang) => {
      const s = session.current;
      if (s.capture) return false;
      cancelSpeech();
      const seq = ++s.captureSeq;
      s.purpose = purpose;
      s.replyHeard = "";
      setLive("");
      setMic("starting");
      const onDone = (result: VoiceCaptureResult) => {
        if (seq !== s.captureSeq) return; // an older, dropped session
        s.capture = null;
        stopConfirmTimer();
        setMic("idle");
        setLive("");
        handlers.current[purpose](result);
      };
      s.capture = startVoiceCapture(
        {
          lang: captureLang,
          onListening: () => setMic("listening"),
          onInterim: setLive,
          onHeard: (heard) => {
            if (purpose !== "confirm") return;
            s.replyHeard = replyText(heard);
            // Stop early only on a SETTLED yes/no with nothing still being guessed, and
            // only after a short pause: an interim "sari" may still become "sari kaadu".
            clearTimeout(s.settleTimer);
            if (canStopEarly(heard, captureLang)) {
              s.settleTimer = setTimeout(() => s.capture?.stop(), CONFIRM_SETTLE_MS);
            }
          },
          onDone,
        },
        // The yes/no reply is not kept as a clip, so the recorder is skipped for it.
        purpose === "confirm" ? { ...browserVoiceEnv(), recorder: {} } : undefined,
      );
      if (purpose === "confirm") {
        s.confirmTimer = setTimeout(() => s.capture?.stop(), CONFIRM_LISTEN_MS);
      }
      return true;
    },
    [],
  );

  // ---- read-back and confirm --------------------------------------------------

  /** Listen once for haan / nahi (only if voice works here; the buttons always do). */
  const listenForReply = useCallback(
    (reviewId: number) => {
      const r = session.current.review;
      if (!r || r.id !== reviewId) return;
      if (voiceBlocked || support === "unknown") {
        patchReview(reviewId, { step: "waiting" });
        return;
      }
      // A spend capture is already running (mic pressed while the read-back was being
      // prepared): never claim to listen for haan / nahi; that utterance replaces these cards.
      if (session.current.capture) {
        patchReview(reviewId, { step: "waiting" });
        return;
      }
      patchReview(reviewId, { step: "listening" });
      beginCapture("confirm", r.lang);
    },
    [beginCapture, patchReview, support, voiceBlocked],
  );

  /** Speak `text`, then listen for the reply. */
  const sayThenListen = useCallback(
    async (reviewId: number, text: string, speakLang: ReadbackLang, ttsMissing: boolean) => {
      if (!ttsMissing) {
        const res = await speak(text, speakLang);
        const cur = session.current.review;
        // Cancelled (✓/✗ tapped, mic pressed, new review) or the review is gone: stop here.
        if (res.outcome === "cancelled" || !cur || cur.id !== reviewId || cur.step !== "speaking") return;
      }
      listenForReply(reviewId);
    },
    [listenForReply],
  );

  const startReview = useCallback(
    async (result: UnderstandResult, transcript: string, audio: Blob | null, reviewLang: Lang) => {
      const s = session.current;
      const driver = s.info;
      if (!driver?.trip || driver.trip.status !== "open") {
        setNotice(null);
        setUnderstanding({ status: "done", result });
        return;
      }
      const id = ++s.reviewSeq;
      const wanted = readbackLang(reviewLang);
      // Decide the spoken language first, so the screen shows exactly what is said.
      const plan = ttsSupported() ? planVoice(await loadVoices(), reviewLang) : null;
      if (s.reviewSeq !== id) return;
      const speakLang: ReadbackLang = plan ? plan.speakLang : wanted;
      const text = buildReadback(result.entries, speakLang);
      const r: Review = {
        id,
        entries: result.entries,
        confidence: result.confidence,
        transcript,
        audio,
        lang: reviewLang,
        speakLang,
        truckId: driver.truck.id,
        tripId: driver.trip.id,
        text,
        teluguText: wanted === "te" && speakLang !== "te" ? buildReadback(result.entries, "te") : null,
        step: "speaking",
        asked: 1,
        teluguFallback: plan?.teluguFallback ?? false,
        ttsMissing: !plan,
        unclear: null,
        error: null,
      };
      setReview(r);
      void sayThenListen(id, text, speakLang, r.ttsMissing);
    },
    [sayThenListen, setReview],
  );

  /** Saves the review with this id, and only if it is still the one on screen. */
  const confirm = useCallback(async (reviewId: number) => {
    const r = session.current.review;
    if (!r || !canSaveReview(r, reviewId)) return;
    cancelSpeech();
    dropCapture();
    patchReview(r.id, { step: "saving", error: null });

    const form = new FormData();
    form.append("entries", JSON.stringify(r.entries));
    form.append("transcript", r.transcript);
    form.append("truckId", String(r.truckId));
    form.append("tripId", String(r.tripId));
    const clip = clipToSend(r.audio);
    if (clip) form.append("audio", clip, clipFileName(clip.type));

    let status = 0;
    let body: { balanceInr?: number | null; balanceText?: string | null; audioSaved?: boolean; message?: string } = {};
    try {
      const res = await fetch("/api/entries", { method: "POST", body: form });
      status = res.status;
      body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch {
      patchReview(r.id, { step: "error", error: saveErrorText(status, body.message) });
      return;
    }

    playChime();
    setReview(null);
    setUnderstanding(null);
    setNotice(null);
    setOutcome({
      kind: "saved",
      count: r.entries.length,
      balanceText: body.balanceText ?? null,
      audioSaved: Boolean(body.audioSaved),
      hadAudio: r.audio !== null,
    });
    // Show the new balance at once, then re-read the header from the server.
    const current = session.current.info;
    if (current && current.truck.id === r.truckId && typeof body.balanceInr === "number") {
      const next = { ...current, balanceInr: body.balanceInr, balanceText: body.balanceText ?? null };
      session.current.info = next;
      setInfo(next);
    }
    void loadInfo(r.truckId);
  }, [dropCapture, loadInfo, patchReview, setReview]);

  const discard = useCallback((reviewId: number) => {
    const r = session.current.review;
    if (!r || !canSaveReview(r, reviewId)) return;
    cancelSpeech();
    dropCapture();
    setReview(null);
    setUnderstanding(null);
    setNotice(null);
    setOutcome({ kind: "discarded" });
  }, [dropCapture, setReview]);

  /** A spoken or typed reply while the cards wait for yes/no. */
  const handleReply = useCallback(
    (text: string) => {
      const r = session.current.review;
      if (!r || r.step === "saving") return;
      const intent = decideReply(text, r.lang);
      if (intent === "yes") return void confirm(r.id);
      if (intent === "no") return discard(r.id);
      // Anything else (an expense, a correction, noise) is "not confirmed": keep the
      // cards and ask once more. Corrections and new spends here are Task 08.
      if (r.asked < 2) {
        const again = buildReask(r.entries, r.speakLang);
        patchReview(r.id, { asked: 2, unclear: text, step: "speaking", text: again });
        void sayThenListen(r.id, again, r.speakLang, r.ttsMissing);
      } else {
        patchReview(r.id, { unclear: text, step: "waiting" });
      }
    },
    [confirm, discard, patchReview, sayThenListen],
  );

  const handleConfirmCapture = useCallback((result: VoiceCaptureResult) => {
    const r = session.current.review;
    if (!r) return;
    if (result.outcome === "ok" || (result.outcome === "noisy" && result.transcript)) {
      // Judge the whole reply, including words still being guessed when listening stopped.
      handleReply(finalReplyText(result.transcript, session.current.replyHeard));
      return;
    }
    // Silence, a dropped session or a mic problem: the buttons still work.
    if (r.step === "listening") patchReview(r.id, { step: "waiting" });
    if (result.outcome !== "empty" && result.outcome !== "aborted" && VOICE_NOTICES[result.outcome].offerTyping) {
      setNotice({ kind: result.outcome });
    }
  }, [handleReply, patchReview]);

  // ---- the seam -------------------------------------------------------------
  // Every finished utterance: show what was heard, then ask /api/understand for cards.
  // An expense with entries goes straight to read-back + confirm.
  const onTranscript = useCallback<TranscriptHandler>(
    (text, audio, via = "typed") => {
      const s = session.current;
      // A new utterance replaces whatever cards were waiting: close that review first,
      // so ✓ can never save cards that are no longer on screen.
      if (s.review || s.reviewSeq) {
        cancelSpeech();
        if (s.capture && s.purpose === "confirm") dropCapture();
        s.reviewSeq += 1;
        setReview(null);
      }
      if (s.audioUrl) URL.revokeObjectURL(s.audioUrl);
      s.audioUrl = audio ? URL.createObjectURL(audio) : null;
      setLastHeard({ text, via, audioUrl: s.audioUrl, audioBytes: audio?.size ?? 0 });
      setOutcome(null);

      s.understand?.abort();
      const controller = new AbortController();
      s.understand = controller;
      const utteranceLang = lang;
      setUnderstanding({ status: "loading" });
      requestUnderstanding(text, utteranceLang, controller.signal)
        .then((result) => {
          setUnderstanding({ status: "done", result });
          if (result.intent === "expense" && result.entries.length > 0 && !result.needs_clarification) {
            void startReview(result, text, audio, utteranceLang);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setUnderstanding({ status: "error" });
        })
        .finally(() => {
          if (s.understand === controller) s.understand = null;
        });
    },
    [dropCapture, lang, setReview, startReview],
  );
  // ---------------------------------------------------------------------------

  const handleSpendCapture = useCallback((result: VoiceCaptureResult) => {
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
  }, [onTranscript]);

  // The capture callback reads these through a ref, so it always calls the latest version.
  useEffect(() => {
    handlers.current = { spend: handleSpendCapture, confirm: handleConfirmCapture };
  }, [handleConfirmCapture, handleSpendCapture]);

  const startListening = useCallback(() => {
    // No new capture while the last utterance is still being understood.
    if (session.current.capture || session.current.understand) return;
    if (voiceBlocked) {
      setNotice({ kind: support });
      setTypingChoice(true);
      return;
    }
    setNotice(null);
    const r = session.current.review;
    if (r) {
      // While cards wait for yes/no, the mic listens for the reply.
      if (r.step === "saving") return;
      cancelSpeech();
      patchReview(r.id, { step: "listening" });
      beginCapture("confirm", r.lang);
      return;
    }
    beginCapture("spend", lang);
  }, [beginCapture, lang, patchReview, support, voiceBlocked]);

  const stopListening = useCallback(() => {
    const capture = session.current.capture;
    if (!capture) return;
    stopConfirmTimer();
    setMic("finishing");
    capture.stop();
  }, []);

  const handleTyped = useCallback(
    (text: string) => {
      setNotice(null);
      if (session.current.review) {
        // Typed "haan" / "nahi" answers the read-back, like a spoken reply.
        dropCapture();
        handleReply(text);
        return;
      }
      onTranscript(text, null, "typed");
    },
    [dropCapture, handleReply, onTranscript],
  );

  const shownNotice: Notice | null = notice ?? (voiceBlocked ? { kind: support } : null);
  const typingOpen = typingChoice ?? voiceBlocked;
  const busy = mic !== "idle";
  const confirmListening = busy && review?.step === "listening";
  const understandingLoading = understanding?.status === "loading";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-4 pb-10 pt-4">
      <DriverHeaderCard
        info={info}
        error={infoError}
        trucks={trucks}
        truckId={truckId}
        onChooseTruck={chooseTruck}
        locked={busy || review !== null}
      />

      {aiEnabled === false && (
        <p className="rounded-xl border-2 border-blue-800 bg-blue-50 px-3 py-2 text-sm text-neutral-900">
          AI key not set, using built-in parser / AI key nahi hai, built-in parser chal raha hai
        </p>
      )}

      <LangChip value={lang} onChange={setLangChoice} disabled={busy} />

      <section aria-label="Speak a spend / खर्चा बोलिए" className="flex flex-col items-center gap-4 pt-2">
        {/* Disabled while the last utterance is being understood (startListening also refuses). */}
        <fieldset disabled={understandingLoading} className="contents">
          <MicButton state={mic} unavailable={voiceBlocked} onStart={startListening} onStop={stopListening} />
        </fieldset>

        {busy && (
          <div className="w-full rounded-2xl border-2 border-red-700 bg-red-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
              {confirmListening ? "Hearing your answer / जवाब सुन रहे हैं" : "Hearing / सुन रहे हैं"}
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
        {outcome && <OutcomeBox outcome={outcome} />}
        {lastHeard && <LastHeardCard heard={lastHeard} />}
        {understanding && (
          <UnderstandingPanel understanding={understanding} lang={lang} tripClosed={info?.trip?.status === "closed"} />
        )}
        {review && (
          <ConfirmBar
            text={review.text}
            teluguText={review.teluguText}
            step={review.step}
            teluguFallback={review.teluguFallback}
            ttsMissing={review.ttsMissing}
            unclearReply={review.unclear}
            error={review.error}
            onYes={() => void confirm(review.id)}
            onNo={() => discard(review.id)}
          />
        )}
      </div>

      {!lastHeard && !shownNotice && !busy && !outcome && (
        <p className="rounded-2xl bg-neutral-100 p-3 text-base text-neutral-800">
          Say it like a voice note / वॉइस नोट की तरह बोलिए:{" "}
          <span className="font-semibold">“Nagpur cross kiya, 120 litre diesel bhara, 11,400 diya UPI se”</span>
        </p>
      )}

      <TypeInstead
        open={typingOpen}
        onOpenChange={setTypingChoice}
        onSubmit={handleTyped}
        disabled={(busy && !confirmListening) || understandingLoading}
      />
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

interface HeaderProps {
  info: DriverInfo | null;
  error: boolean;
  trucks: TruckOption[] | null;
  truckId: number | null;
  onChooseTruck: (id: number) => void;
  /** No truck switching while listening or while cards wait for yes/no. */
  locked: boolean;
}

function DriverHeaderCard({ info, error, trucks, truckId, onChooseTruck, locked }: HeaderProps) {
  const balance = info?.balanceInr ?? null;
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

      {trucks && trucks.length > 0 && (
        <label className="flex flex-col gap-1 text-sm font-semibold text-neutral-800">
          Choose truck / ट्रक चुनें
          <select
            value={truckId ?? ""}
            onChange={(e) => onChooseTruck(Number(e.target.value))}
            disabled={locked}
            className="min-h-12 rounded-xl border-2 border-neutral-900 bg-white px-3 text-base font-semibold text-neutral-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 disabled:opacity-60"
          >
            {trucks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.plate}
                {t.driverName ? ` · ${t.driverName}` : ""}
              </option>
            ))}
          </select>
        </label>
      )}

      <dl className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-2xl bg-neutral-900 p-4 text-white">
        <div className="min-w-0">
          <dt className="text-sm text-neutral-300">Truck / ट्रक</dt>
          <dd className="break-words text-lg font-semibold">{info?.truck.plate ?? "…"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm text-neutral-300">Driver / ड्राइवर</dt>
          <dd className="break-words text-lg font-semibold">{info ? (info.driver?.name ?? "—") : "…"}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-sm text-neutral-300">Balance / बाकी</dt>
          <dd
            data-testid="driver-balance"
            className={`text-3xl font-bold ${balance !== null && balance < 0 ? "text-red-300" : "text-white"}`}
          >
            {balance === null ? (info ? "—" : "…") : formatInr(balance)}
          </dd>
        </div>
      </dl>
      {error && (
        <p role="alert" className="text-sm text-red-800">
          Could not load the truck, check the network / ट्रक की जानकारी नहीं मिली, नेटवर्क देखिए
        </p>
      )}
      {info?.trip?.status === "closed" && (
        <p className="rounded-lg bg-neutral-200 px-2 py-1 text-sm text-neutral-900">
          Trip closed, new spends cannot be saved / ट्रिप बंद है, नया खर्चा सेव नहीं होगा
        </p>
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

function OutcomeBox({ outcome }: { outcome: Outcome }) {
  if (outcome.kind === "discarded") {
    return (
      <p role="status" className="rounded-2xl border-2 border-neutral-900 bg-white p-4 text-lg font-bold text-neutral-900">
        ✗ Not saved, mic is ready / सेव नहीं किया, माइक तैयार है
      </p>
    );
  }
  return (
    <div role="status" className="rounded-2xl border-2 border-green-800 bg-green-50 p-4 text-neutral-900">
      <p className="text-lg font-bold">
        ✓ Saved / सेव हो गया{outcome.count > 1 ? ` (${outcome.count} entries / एंट्री)` : ""}
      </p>
      {outcome.balanceText && (
        <p className="text-base">
          New balance / नया बाकी: <span className="font-bold">{outcome.balanceText}</span>
        </p>
      )}
      {outcome.hadAudio && !outcome.audioSaved && (
        <p className="mt-1 text-sm text-neutral-800">
          {AUDIO_NOT_SAVED.en} / {AUDIO_NOT_SAVED.hi}
        </p>
      )}
      <p className="mt-1 text-sm text-neutral-800">Mic is ready for the next spend / अगले खर्चे के लिए माइक तैयार है</p>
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
 * The line the app shows for results that are not a read-back: the parser's
 * question when there is one, else the fixed reply for the intent.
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
      // Nothing is waiting for a yes/no right now.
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

function UnderstandingPanel({
  understanding,
  lang,
  tripClosed,
}: {
  understanding: Understanding;
  lang: Lang;
  tripClosed: boolean;
}) {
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
          {tripClosed && (
            <p className="rounded-lg bg-neutral-200 px-2 py-1 text-sm text-neutral-900">
              Trip closed, cannot save / ट्रिप बंद है, सेव नहीं हो सकता
            </p>
          )}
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
