// Speech-to-text for the driver screen, using the browser's Web Speech API
// (Chrome exposes it as `webkitSpeechRecognition`, TECH_NOTES §5).
//
// Layout of this file:
//   1. pure helpers (language codes, result classification, error mapping): unit-tested in Node
//   2. driver-facing messages for every outcome (PROJECT_CONTEXT §4)
//   3. `startVoiceCapture`: runs one listening session (clip recorder first, then recognition)
//
// Nothing here touches `window` at import time, so it is safe to import from a server
// render. Browser objects arrive through a `VoiceEnv`, which tests replace with fakes.

import { APP_LANGS, isAppLang, langInfo, type AppLang } from "@/lib/langs";
import type { Lang } from "@/lib/types";
import {
  browserRecorderEnv,
  startRecorder,
  TIMESLICE_MS,
  type ClipRecorder,
  type RecorderEnv,
} from "@/lib/speech/recorder";
import { ANSWER, levelOfChunk, MAX_RECORD_MS, SpeechEnd, startMeter, type LevelMeter, type MeterFactory } from "@/lib/speech/level";

// ---------------------------------------------------------------------------
// 1. Pure helpers
// ---------------------------------------------------------------------------

/** BCP-47 tags of the ten app languages (docs/V2_CONTRACT.md §1). */
export type SpeechLangCode = (typeof APP_LANGS)[number]["bcp47"];

/** Hindi/Hinglish is the default recogniser (most drivers, and it copes with English numbers). */
export const DEFAULT_LANG: Lang = "hi";

/** App language (any of the ten) → BCP 47 tag for `SpeechRecognition.lang`. Unknown values fall back to Hindi. */
export function toSpeechLang(lang: Lang | AppLang): SpeechLangCode {
  return isAppLang(lang) ? langInfo(lang).bcp47 : "hi-IN";
}

/** BCP 47 tag (any case, `-` or `_`) → app language, or null if we do not support it. */
export function fromSpeechLang(code: string): AppLang | null {
  const prefix = code.trim().toLowerCase().split(/[-_]/)[0];
  return isAppLang(prefix) ? prefix : null;
}

/** Below this STT confidence the transcript is treated as noisy (TASKS 05). */
export const NOISY_CONFIDENCE = 0.5;
/** Fewer letters/digits than this is treated as noise (a lone "a", a cough, "..."). */
export const MIN_MEANINGFUL_CHARS = 2;

export type ResultQuality = "empty" | "noisy" | "ok";

// Letters, combining marks (Devanagari/Telugu vowel signs) and digits. Built with
// `new RegExp` because the tsconfig target (ES2017) rejects `\p{}` regex literals.
const MEANINGFUL_CHAR = new RegExp("[\\p{L}\\p{M}\\p{N}]", "gu");

/**
 * A confidence of 0 (or a missing / NaN value) means "not reported", not "certainly wrong":
 * Chrome reports 0 for interim results and some Android builds report 0 for every result.
 */
export function isReportedConfidence(confidence: number | null | undefined): confidence is number {
  return typeof confidence === "number" && Number.isFinite(confidence) && confidence > 0;
}

/**
 * empty: nothing (or only spaces) was recognised.
 * noisy: fewer than 2 letters/digits, or a reported confidence below 0.5.
 * ok: worth sending on.
 * Digits count as meaningful so a bare amount ("11400") answers "Kitne paise diye?";
 * marks count so "हाँ" (3 code points, 1 base letter) is not called noise.
 */
export function classifyResult({
  transcript,
  confidence,
}: {
  transcript: string;
  confidence?: number | null;
}): ResultQuality {
  const text = transcript.trim();
  if (!text) return "empty";
  const meaningful = text.match(MEANINGFUL_CHAR)?.length ?? 0;
  if (meaningful < MIN_MEANINGFUL_CHARS) return "noisy";
  if (isReportedConfidence(confidence) && confidence < NOISY_CONFIDENCE) return "noisy";
  return "ok";
}

// Minimal shapes of the Web Speech objects we use (TypeScript's DOM lib does not ship them).
export interface RecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}
export interface RecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: RecognitionAlternativeLike;
}
export interface RecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: RecognitionResultLike;
}
export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: { results: RecognitionResultListLike }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
export type RecognitionCtor = new () => RecognitionLike;

export interface HeardText {
  /** Final (settled) text so far. */
  finalText: string;
  /** Text still being guessed; changes as the driver speaks. */
  interimText: string;
  /** Mean reported confidence of the final parts, or null if none was reported. */
  confidence: number | null;
}

/** Folds the browser's cumulative result list into final text, interim text and confidence. */
export function collectTranscript(results: RecognitionResultListLike): HeardText {
  const finals: string[] = [];
  const interims: string[] = [];
  const confidences: number[] = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const best = result && result.length > 0 ? result[0] : undefined;
    const text = best?.transcript.trim();
    if (!best || !text) continue;
    if (result.isFinal) {
      finals.push(text);
      if (isReportedConfidence(best.confidence)) confidences.push(best.confidence);
    } else {
      interims.push(text);
    }
  }
  const confidence = confidences.length
    ? confidences.reduce((sum, c) => sum + c, 0) / confidences.length
    : null;
  return { finalText: finals.join(" "), interimText: interims.join(" "), confidence };
}

/** What to show live while the driver speaks: settled text, then the current guess. */
export function liveText(heard: HeardText): string {
  return [heard.finalText, heard.interimText].filter(Boolean).join(" ");
}

export type RecognitionErrorKind =
  | "no-speech"
  | "not-allowed"
  | "network"
  | "aborted"
  | "no-mic"
  | "language"
  | "other";

/** Web Speech `error` codes → the cases the driver screen handles. */
export function mapRecognitionError(code: string): RecognitionErrorKind {
  switch (code) {
    case "no-speech":
      return "no-speech";
    case "not-allowed":
    case "service-not-allowed":
      return "not-allowed";
    case "network":
      return "network";
    case "aborted":
      return "aborted";
    case "audio-capture":
      return "no-mic";
    case "language-not-supported":
      return "language";
    default:
      return "other";
  }
}

/** Every way one listening session can end. Only `ok` produces a transcript to act on. */
export type CaptureOutcome =
  | "ok"
  | "empty"
  | "noisy"
  | "not-allowed"
  | "no-mic"
  | "network"
  | "language"
  | "unsupported"
  | "insecure"
  | "error"
  | "aborted";

/** Combines the recognition error (if any) with what was heard into one outcome. */
export function decideOutcome({
  error,
  transcript,
  confidence,
}: {
  error: RecognitionErrorKind | null;
  transcript: string;
  confidence: number | null;
}): CaptureOutcome {
  switch (error) {
    case "not-allowed":
    case "no-mic":
    case "network":
    case "language":
    case "aborted":
      // Network: any half-heard text is unreliable, so ask again rather than guess.
      return error;
    case "other":
      if (!transcript.trim()) return "error";
      return classifyResult({ transcript, confidence });
    default:
      // No error, or "no-speech": judge what was heard.
      return classifyResult({ transcript, confidence });
  }
}

/** Android Chrome repeats text in continuous mode, so there we let each session end on a pause. */
export function isAndroid(userAgent: string): boolean {
  return /android/i.test(userAgent);
}

/** Desktop: keep listening until the driver releases or taps stop. */
export function shouldUseContinuous(userAgent: string): boolean {
  return !isAndroid(userAgent);
}

/**
 * Android Chrome gives the mic to only one consumer (TECH_NOTES §7): recording there can
 * silence recognition. With the browser's recogniser, Android sessions keep no clip.
 */
export function shouldRecordAudio(userAgent: string): boolean {
  return !isAndroid(userAgent);
}

/**
 * When the server can turn a clip into text (ElevenLabs), phones record only and leave the
 * browser's recogniser off: mixed languages are understood, the voice note is kept, and a
 * one-word "haan" is heard. (On a Samsung S26 Ultra, 9 Dec 2026, Chrome's recogniser answered
 * "no match" to it every time; Scribe heard it every time, in about half a second.)
 */
export function shouldRecordOnly(userAgent: string, serverTranscribes: boolean): boolean {
  return serverTranscribes && (isAndroid(userAgent) || /iphone|ipad|ipod/i.test(userAgent));
}

/** Press shorter than this = tap (start and keep listening); longer = hold-to-talk. */
export const HOLD_THRESHOLD_MS = 400;

/** How a mic press ended: `hold` stops listening on release, `tap` keeps it on until the next tap. */
export function pressOutcome(heldMs: number): "hold" | "tap" {
  return heldMs >= HOLD_THRESHOLD_MS ? "hold" : "tap";
}

// ---------------------------------------------------------------------------
// 2. Messages for the driver (PROJECT_CONTEXT §4). `say` is the Hinglish line
//    Task 07/08 can speak aloud; `hi` and `en` are shown on screen.
// ---------------------------------------------------------------------------

export type NoticeKind = Exclude<CaptureOutcome, "ok" | "aborted"> | "ready";

export interface VoiceNotice {
  tone: "info" | "warn" | "error";
  say: string;
  hi: string;
  en: string;
  /** Extra tip shown under the message. */
  hint?: { hi: string; en: string };
  /** Open the typing box, because voice is unlikely to work right now. */
  offerTyping: boolean;
}

export const VOICE_NOTICES: Record<NoticeKind, VoiceNotice> = {
  empty: {
    tone: "info",
    say: "Kuch sunai nahi diya, phir se boliye",
    hi: "कुछ सुनाई नहीं दिया, फिर से बोलिए",
    en: "Nothing was heard. Please speak again.",
    offerTyping: false,
  },
  noisy: {
    tone: "warn",
    say: "Awaaz saaf nahi aayi, phir se boliye",
    hi: "आवाज़ साफ़ नहीं आई, फिर से बोलिए",
    en: "The voice was not clear. Please speak again.",
    hint: {
      hi: "शोर है? फ़ोन मुँह के पास रखिए, इंजन से दूर, या लिखकर भेजिए।",
      en: "Noisy here? Hold the phone close to your mouth, away from the engine, or type instead.",
    },
    offerTyping: true,
  },
  "not-allowed": {
    tone: "error",
    say: "Mic ki permission nahi mili, likh kar bhejiye",
    hi: "माइक की अनुमति नहीं मिली। नीचे लिखकर भेजिए।",
    en: "Microphone permission is blocked. Type below, or allow the mic in the browser's site settings.",
    offerTyping: true,
  },
  "no-mic": {
    tone: "error",
    say: "Mic nahi mila, likh kar bhejiye",
    hi: "माइक नहीं मिला। नीचे लिखकर भेजिए।",
    en: "No microphone was found. Please type below.",
    offerTyping: true,
  },
  network: {
    tone: "error",
    say: "Network ki dikkat hai, phir se boliye ya likhiye",
    hi: "नेटवर्क की दिक्कत है। फिर से बोलिए या लिखकर भेजिए।",
    en: "Network problem: the voice could not be understood. Try again or type.",
    offerTyping: true,
  },
  language: {
    tone: "error",
    say: "Ye bhasha is browser mein nahi chalti",
    hi: "इस ब्राउज़र में यह भाषा नहीं चलती। हिंदी चुनिए या लिखकर भेजिए।",
    en: "This language is not available for voice in this browser. Pick हिंदी or type.",
    offerTyping: true,
  },
  unsupported: {
    tone: "error",
    say: "Is browser mein awaaz nahi chalti, likh kar bhejiye",
    hi: "इस ब्राउज़र में आवाज़ से लिखना नहीं चलता। कृपया नीचे लिखिए।",
    en: "Voice not supported in this browser, please type. (Chrome works best.)",
    offerTyping: true,
  },
  insecure: {
    tone: "error",
    say: "Awaaz ke liye surakshit link chahiye, abhi likh kar bhejiye",
    hi: "आवाज़ के लिए https या localhost लिंक चाहिए। अभी नीचे लिखिए।",
    en: "Voice needs a secure link (https or localhost). Please type for now.",
    offerTyping: true,
  },
  error: {
    tone: "error",
    say: "Mic shuru nahi hua, phir se dabaiye",
    hi: "माइक शुरू नहीं हुआ। फिर से दबाइए या लिखकर भेजिए।",
    en: "Voice could not start. Try again or type.",
    offerTyping: true,
  },
  ready: {
    tone: "info",
    say: "Mic taiyaar hai, ab dabakar boliye",
    hi: "माइक तैयार है, अब दबाकर बोलिए।",
    en: "The mic is ready. Hold the button and speak.",
    offerTyping: false,
  },
};

/** Shown when the words came through but the clip did not (never blocks the flow). */
export const AUDIO_NOT_SAVED = {
  hi: "इस फ़ोन पर आवाज़ की क्लिप सेव नहीं हुई",
  en: "Audio clip not saved on this device",
} as const;

// ---------------------------------------------------------------------------
// 3. One listening session
// ---------------------------------------------------------------------------

export interface VoiceEnv {
  SpeechRecognition: RecognitionCtor | null;
  isSecureContext: boolean;
  userAgent: string;
  recorder: RecorderEnv;
  /** Loudness of the mic, for a recording without the recogniser. */
  meter?: MeterFactory;
}

/** Finds `SpeechRecognition` (standard) or `webkitSpeechRecognition` (Chrome) on a global. */
export function getSpeechRecognitionCtor(scope: unknown): RecognitionCtor | null {
  if (!scope || typeof scope !== "object") return null;
  const s = scope as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  const ctor = s.SpeechRecognition ?? s.webkitSpeechRecognition;
  return typeof ctor === "function" ? (ctor as RecognitionCtor) : null;
}

/** The real browser, read lazily. On the server it reports "no speech, not secure". */
export function browserVoiceEnv(): VoiceEnv {
  if (typeof window === "undefined") {
    return { SpeechRecognition: null, isSecureContext: false, userAgent: "", recorder: {} };
  }
  return {
    SpeechRecognition: getSpeechRecognitionCtor(window),
    // Mic and Chrome's recogniser only work on https:// or http://localhost.
    isSecureContext: window.isSecureContext !== false,
    userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent,
    recorder: browserRecorderEnv(),
    meter: startMeter,
  };
}

export type VoiceSupport = "unknown" | "supported" | "unsupported" | "insecure";

/** Can this browser do voice input? `unknown` during server render. */
export function detectVoiceSupport(env?: Pick<VoiceEnv, "SpeechRecognition" | "isSecureContext">): VoiceSupport {
  if (!env) {
    if (typeof window === "undefined") return "unknown";
    env = browserVoiceEnv();
  }
  if (!env.SpeechRecognition) return "unsupported";
  return env.isSecureContext ? "supported" : "insecure";
}

export interface VoiceCaptureResult {
  outcome: CaptureOutcome;
  /** What was heard; filled for `ok` and `noisy`, empty otherwise. */
  transcript: string;
  confidence: number | null;
  /** The clip, only for `ok` / `noisy`, and only if it was recorded and >= 1 KB. */
  audio: Blob | null;
  /** For `aborted`: the driver let go before listening began (e.g. during the permission prompt). */
  beforeStart?: boolean;
}

export interface VoiceCaptureOptions {
  /** Recognition language: any of the ten app languages (Task 19). */
  lang: Lang | AppLang;
  /** Recognition is really listening now. */
  onListening?: () => void;
  /** Live text as it changes. */
  onInterim?: (text: string) => void;
  /** Return the clip even when the recogniser understood nothing, so it can be heard again elsewhere. */
  keepClip?: boolean;
  /** Every recognition result, split into settled (final) and still-guessed (interim) text. */
  onHeard?: (heard: HeardText) => void;
  /** Called exactly once, always asynchronously. */
  onDone: (result: VoiceCaptureResult) => void;
}

export interface VoiceCaptureHandle {
  /** Finish listening and deliver what was heard. */
  stop(): void;
  /** Throw the session away (unmount, navigation). Delivers `aborted`. */
  abort(): void;
}

export interface ClipCaptureOptions {
  onListening?: () => void;
  /** How loud the speaker is, 0..1, about ten times a second. */
  onLevel?: (level: number) => void;
  /** True while the button is held down: a pause then is only a pause. */
  isHeld?: () => boolean;
  /** An answer to a question ("haan") instead of a whole spend: shorter waits. */
  answer?: boolean;
  /**
   * Called exactly once, always asynchronously. `ok` carries a clip and no text: the caller
   * sends the clip to be transcribed.
   */
  onDone: (result: VoiceCaptureResult) => void;
}

/**
 * Records one clip without the browser's recogniser (see shouldRecordOnly). Ends on
 * stop(), when the speaker goes quiet, or after MAX_RECORD_MS. A silent clip is `empty`,
 * so nothing is sent for it. Never throws.
 */
export function startClipCapture(options: ClipCaptureOptions, env: VoiceEnv = browserVoiceEnv()): VoiceCaptureHandle {
  let clip: ClipRecorder | null = null;
  let meter: LevelMeter | null = null;
  let limit: ReturnType<typeof setTimeout> | undefined;
  let asked: "stop" | "abort" | null = null;
  let aborted = false;
  let done = false;
  const listenFor = () => (options.answer ? new SpeechEnd(ANSWER.silenceMs, ANSWER.noSpeechMs) : new SpeechEnd());
  const speech = listenFor();
  // The stand-in when the meter is dead: the same rules on the size of the recorded pieces.
  const bySize = listenFor();
  let meterWorks = false;
  let heardMs = 0;
  const onChunk = (bytes: number) => {
    heardMs += TIMESLICE_MS;
    if (heardMs <= TIMESLICE_MS) return; // the first piece carries the file's header
    if (bySize.push(levelOfChunk(bytes), heardMs) === "stop" && !meterWorks && !options.isHeld?.()) void end("stop");
  };

  const deliver = (outcome: CaptureOutcome, extra: Partial<VoiceCaptureResult> = {}) => {
    if (done) return;
    done = true;
    options.onDone({ outcome, transcript: "", confidence: null, audio: null, ...extra });
  };

  const end = async (how: "stop" | "abort") => {
    if (how === "abort") aborted = true; // also when the clip is already being finished
    if (asked) return;
    asked = how;
    if (!clip) return; // begin() sees `asked` once the mic is open
    clearTimeout(limit);
    meter?.stop();
    if (how === "abort") {
      clip.cancel();
      await Promise.resolve();
      return deliver("aborted");
    }
    const audio = await clip.stop();
    if (aborted) return deliver("aborted");
    const silent = meterWorks ? speech.silent : bySize.silent;
    deliver(audio && !silent ? "ok" : "empty", audio && !silent ? { audio } : {});
  };

  const begin = async () => {
    if (!env.isSecureContext) {
      await Promise.resolve();
      return deliver("insecure");
    }
    const started = await startRecorder(env.recorder, onChunk);
    if (started.status !== "recording") return deliver(started.status === "unavailable" ? "error" : started.status);
    clip = started.recorder;
    if (asked) {
      // Let go (or aborted) while the mic was opening, e.g. during the permission prompt.
      clip.cancel();
      return deliver("aborted", { beforeStart: asked === "stop" });
    }
    meter =
      env.meter?.(started.stream, (level, at) => {
        meterWorks ||= level > 0;
        options.onLevel?.(level);
        if (speech.push(level, at) === "stop" && !options.isHeld?.()) void end("stop");
      }) ?? null;
    limit = setTimeout(() => void end("stop"), options.answer ? ANSWER.maxMs : MAX_RECORD_MS);
    options.onListening?.();
  };

  void begin();
  return { stop: () => void end("stop"), abort: () => void end("abort") };
}

/** If the browser never fires `end` after stop/abort, finish anyway after this long. */
const END_WATCHDOG_MS = 5000;

/**
 * Starts one session: clip recorder first (TECH_NOTES §7), then recognition.
 * Never throws; every path ends in exactly one `onDone` call.
 */
export function startVoiceCapture(
  options: VoiceCaptureOptions,
  env: VoiceEnv = browserVoiceEnv(),
): VoiceCaptureHandle {
  type Phase = "preparing" | "listening" | "finalizing" | "done";
  let phase: Phase = "preparing";
  let stopRequested = false;
  let abortRequested = false;
  let recognition: RecognitionLike | null = null;
  let clip: ClipRecorder | null = null;
  let error: RecognitionErrorKind | null = null;
  let heard: HeardText = { finalText: "", interimText: "", confidence: null };
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  const deliver = (result: Partial<VoiceCaptureResult> & { outcome: CaptureOutcome }) => {
    if (phase === "done") return;
    phase = "done";
    clearTimeout(watchdog);
    options.onDone({ transcript: "", confidence: null, audio: null, ...result });
  };

  const finalize = async () => {
    if (phase === "finalizing" || phase === "done") return;
    phase = "finalizing";
    clearTimeout(watchdog);
    // Always yield once, so onDone never runs inside the caller's stop()/start() call.
    const audio = clip ? await clip.stop() : await Promise.resolve(null);
    if (abortRequested) return deliver({ outcome: "aborted" });
    // If the browser never settled the last words, the live guess is better than nothing.
    const transcript = heard.finalText || heard.interimText;
    const confidence = heard.finalText ? heard.confidence : null;
    const outcome = decideOutcome({ error, transcript, confidence });
    const keepsText = outcome === "ok" || outcome === "noisy";
    deliver({
      outcome,
      transcript: keepsText ? transcript : "",
      confidence: keepsText ? confidence : null,
      // "noisy" keeps the clip too: a server transcriber may still hear it (mixed languages).
      audio: keepsText || (options.keepClip && outcome === "empty") ? audio : null,
    });
  };

  const armWatchdog = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      try {
        recognition?.abort();
      } catch {
        // Already ended.
      }
      void finalize();
    }, END_WATCHDOG_MS);
  };

  const begin = async () => {
    const support = detectVoiceSupport(env);
    if (support !== "supported") {
      await Promise.resolve();
      return deliver({ outcome: support === "insecure" ? "insecure" : "unsupported" });
    }

    if (shouldRecordAudio(env.userAgent)) {
      const started = await startRecorder(env.recorder);
      if (started.status === "not-allowed" || started.status === "no-mic") {
        return deliver({ outcome: started.status });
      }
      if (started.status === "recording") clip = started.recorder;
    }

    // The driver let go (or we were aborted) while the mic was opening.
    if (stopRequested || abortRequested) {
      clip?.cancel();
      await Promise.resolve();
      return deliver({ outcome: "aborted", beforeStart: !abortRequested });
    }

    try {
      const Recognition = env.SpeechRecognition as RecognitionCtor;
      const rec = new Recognition();
      rec.lang = toSpeechLang(options.lang);
      rec.continuous = shouldUseContinuous(env.userAgent);
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.onstart = () => {
        if (phase === "preparing") phase = "listening";
        options.onListening?.();
      };
      rec.onresult = (event) => {
        heard = collectTranscript(event.results);
        options.onInterim?.(liveText(heard));
        options.onHeard?.(heard);
      };
      rec.onerror = (event) => {
        // Keep the first error; Chrome often follows a real error with "aborted".
        error ??= mapRecognitionError(event.error);
      };
      rec.onend = () => {
        void finalize();
      };
      recognition = rec;
      rec.start();
    } catch {
      clip?.cancel();
      clip = null;
      await Promise.resolve();
      deliver({ outcome: "error" });
    }
  };

  void begin();

  return {
    stop() {
      if (phase === "finalizing" || phase === "done" || stopRequested) return;
      stopRequested = true;
      if (!recognition) return; // begin() sees the flag once the mic is open
      armWatchdog();
      try {
        recognition.stop();
      } catch {
        void finalize();
      }
    },
    abort() {
      if (phase === "finalizing" || phase === "done" || abortRequested) return;
      abortRequested = true;
      if (!recognition) return;
      armWatchdog();
      try {
        recognition.abort();
      } catch {
        void finalize();
      }
    },
  };
}
