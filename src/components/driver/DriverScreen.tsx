"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { UnderstandResult } from "@/lib/ai";
import { finalReplyText, replyText } from "@/lib/confirm-flow";
import { Button, EmptyState, Icon, Panel, Screen, Spinner, SwitchRow, TruckTitle, useSession } from "@/components/ui";
import { useLang } from "@/lib/i18n/LangProvider";
import { formatInr } from "@/lib/money";
import DriverSheet, { type InputVia, type LastHeard, type Outcome, type Understanding } from "./DriverSheet";
import { NOTICE_KEY, cancelErrorKey, categoryKey, coreLang, message, paymentKey, saveErrorKey } from "./labels";
import {
  INITIAL_STATE,
  isBusy,
  isWaitingForDriver,
  step,
  type DialogueContext,
  type DialogueEvent,
  type DialogueState,
  type Effect,
  type SavedEntry,
} from "@/lib/dialogue";
import { browserStore, flushOutbox, newSaveKey, RETRY_MS, sendSave, waitingCount, type OutboxItem, type OutboxStore } from "@/lib/outbox";
import { parse } from "@/lib/parser";
import { shrinkPhoto } from "@/lib/photo";
import { readbackLang } from "@/lib/readback";
import { FALLBACK_MS, transcribeClip } from "@/lib/speech/transcribe";
import type { Lang, ParsedEntry } from "@/lib/types";
import {
  VOICE_NOTICES,
  browserVoiceEnv,
  detectVoiceSupport,
  shouldRecordOnly,
  startClipCapture,
  startVoiceCapture,
  type HeardText,
  type NoticeKind,
  type VoiceCaptureHandle,
  type VoiceCaptureResult,
} from "@/lib/speech/stt";
import { cancelSpeech, loadVoices, planVoice, playChime, ttsSupported, type VoicePlan } from "@/lib/speech/tts";
import { speakNatural } from "@/lib/speech/natural";
import { effectiveVoiceConfig } from "@/lib/speech/voice-service";
import { questionSpeech } from "@/lib/voice";
import type { AppLang } from "@/lib/langs";
import { idleReason, spokenLine } from "./speech";
import { isEcho } from "./echo";
import { useShareLocation } from "./useShareLocation";
import { type ConfirmStep } from "@/components/driver/ConfirmBar";
import DeliverySlip from "@/components/driver/DeliverySlip";
import { DriverDetails, DriverTopStrip, useDriverOverview } from "@/components/driver/DriverDashboard";
import { DriverPay } from "@/components/driver/DriverPay";
import MicButton, { type MicState } from "@/components/driver/MicButton";
import EditEntry, { type EditTarget } from "@/components/driver/EditEntry";
import TapEntry from "@/components/driver/TapEntry";
import TypeInstead from "@/components/driver/TypeInstead";

export type { InputVia };

/** Pause between the app finishing a sentence and the mic opening for the answer. */
const ECHO_GAP_MS = 350;
/** Shorter where the app records itself: opening the phone's mic takes about 0.2 s more. */
const ECHO_GAP_RECORD_MS = 120;
/** Times the mic opens again by itself when nothing was heard, before the app asks aloud. */
const QUIET_RETRIES = 1;

/**
 * The one seam for driver input: every finished utterance (spoken, typed, and later the
 * demo script) arrives here as text plus the voice clip, if one was kept. `via` is only
 * for display; a spoken note can arrive without a clip (Android, tiny clip).
 */
export type TranscriptHandler = (text: string, audio: Blob | null, via?: InputVia) => void;

/** GET /api/driver/<truckId>. */
interface DriverInfo {
  truck: { id: number; plate: string };
  driver: { id: number; name: string; lang: Lang } | null;
  trip: { id: number; status: "open" | "closed"; from_city: string; to_city: string } | null;
  balanceInr: number | null;
  balanceText: string | null;
}

/** Same cap as the server (src/lib/audio-store.ts); a bigger clip is left out, the entry still saves. */
const MAX_CLIP_BYTES = 2 * 1024 * 1024;

/** How long the automatic answer listening (haan / nahi, an amount, a choice) stays open. */
const CONFIRM_LISTEN_MS = 7000;
/** After a settled answer, wait this long for more words ("sari ... kaadu") before stopping. */
const CONFIRM_SETTLE_MS = 700;

/** After this many spends in a row that were not understood, the tap screen opens by itself. */
const MISSES_BEFORE_TAP = 2;

/** How long the "Saved" moment (or the app's last line) stays before the sheet slides away. */
const SHEET_LINGER_MS = 4000;
/** While there is no truck or no open trip, look again this often (the owner may fix it now). */
const EMPTY_RECHECK_MS = 10_000;

interface Notice {
  kind: NoticeKind;
  /** For `noisy`: what the recogniser thought it heard. */
  heard?: string;
}

/** "spend" = a new voice note (clip kept); "confirm" = an answer to the app's question (no clip). */
type CapturePurpose = "spend" | "confirm";

// Voice support never changes while the page is open, so there is nothing to subscribe to.
// useSyncExternalStore gives "unknown" during server render and the real answer after
// hydration, without a hydration mismatch.
const subscribeNever = () => () => {};
const readVoiceSupport = () => detectVoiceSupport();
const serverVoiceSupport = () => "unknown" as const;

function clipToSend(audio: Blob | null): Blob | null {
  if (!audio || audio.size === 0 || audio.size > MAX_CLIP_BYTES) return null;
  return audio.type.toLowerCase().startsWith("audio/") ? audio : null;
}

/** A slow network should not hold up the read-back longer than this. */
const UNDERSTAND_TIMEOUT_MS = 8_000;

function clipFileName(type: string): string {
  if (type.includes("mp4")) return "clip.m4a";
  if (type.includes("ogg")) return "clip.ogg";
  return "clip.webm";
}

/**
 * May an answer capture stop early? On a settled answer the parser understands
 * (haan / nahi, an amount, a category, a correction), with nothing still being
 * guessed. "personal" / "trip" are not parser words, so those end on the cap.
 */
function answerSettled(heard: HeardText, lang: Lang): boolean {
  if (heard.interimText.trim() !== "" || heard.finalText.trim() === "") return false;
  const { intent } = parse(heard.finalText, lang);
  return intent !== "unrecognised" && intent !== "empty";
}


/** Whether the phone has a network (false in airplane mode). Unknown counts as yes. */
export function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}
const readOnline = () => isOnline();
function subscribeOnline(change: () => void): () => void {
  window.addEventListener("online", change);
  window.addEventListener("offline", change);
  return () => {
    window.removeEventListener("online", change);
    window.removeEventListener("offline", change);
  };
}

export default function DriverScreen() {
  const support = useSyncExternalStore(subscribeNever, readVoiceSupport, serverVoiceSupport);
  const voiceBlocked = support === "unsupported" || support === "insecure";
  // Airplane mode or no signal: voice needs the internet, tapping and typing do not.
  const online = useSyncExternalStore(subscribeOnline, readOnline, () => true);

  // ---- who is driving --------------------------------------------------------
  // The signed-in driver's truck and open trip come from GET /api/me (no picker).
  const { me, status: sessionStatus, reload: reloadMe } = useSession("driver");
  const truckId = me?.truck?.id ?? null;
  const [info, setInfo] = useState<DriverInfo | null>(null);
  const [infoError, setInfoError] = useState(false);

  // Labels in the app language (t); listening, reading back and speaking in the
  // voice language, which is the app language unless Settings sets another.
  const { voiceLang, t } = useLang();
  const lang: Lang = coreLang(voiceLang);

  const [mic, setMic] = useState<MicState>("idle");
  const [live, setLive] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  // null = follow the default (open when voice is blocked); true/false = the driver's choice.
  const [typingChoice, setTypingChoice] = useState<boolean | null>(null);
  const [tapOpen, setTapOpen] = useState(false);
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [billUrl, setBillUrl] = useState<string | null>(null);
  const [billFailed, setBillFailed] = useState(false);
  const [billBusy, setBillBusy] = useState(false);
  const ring = useRef<HTMLSpanElement>(null);
  const held = useRef(false);
  // Recording only: no live words, so the hint says how to finish.
  const [recordOnly, setRecordOnly] = useState(false);
  const [lastHeard, setLastHeard] = useState<LastHeard | null>(null);
  const [understanding, setUnderstanding] = useState<Understanding | null>(null);
  // Optional ElevenLabs Scribe: when on, the recorded clip is re-transcribed for mixed-language speech.
  const scribeOn = useRef(false);
  // ElevenLabs speaks (server-side voice): the phone's own voice list does not matter then.
  const [naturalVoice, setNaturalVoice] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Saves kept on this phone until the network is back, and kept ones the server refused.
  const [queued, setQueued] = useState(0);
  // Mirrors session.tapOnly for the screen (the hint says "tap yes or no").
  const [tapOnly, setTapOnly] = useState(false);
  const [unsent, setUnsent] = useState(0);
  const box = useRef<OutboxStore | null>(null);
  // The dialogue (src/lib/dialogue.ts) and what the screen is doing for it right now.
  const [dlg, setDlgState] = useState<DialogueState>(INITIAL_STATE);
  const [uiStep, setUiStep] = useState<ConfirmStep>("waiting");
  const [voicePlan, setVoicePlan] = useState<VoicePlan | null>(null);
  // The app's current line in the driver's language (null = the dialogue's own words).
  const [spoken, setSpoken] = useState<string | null>(null);
  // Dashboard numbers around the mic; re-read whenever the balance info is re-read.
  const overview = useDriverOverview(info);
  const location = useShareLocation(me?.user.shareLocation, Boolean(me?.trip));
  const whereNow = location.current;

  // Mutable session bits that must not trigger renders. One stable object, so the
  // unmount cleanup and async callbacks always see the latest values.
  const session = useRef<{
    capture: VoiceCaptureHandle | null;
    /** Bumped for every capture; a result from an older capture is ignored. */
    captureSeq: number;
    purpose: CapturePurpose;
    confirmTimer: ReturnType<typeof setTimeout> | undefined;
    settleTimer: ReturnType<typeof setTimeout> | undefined;
    /** Everything heard so far in an answer capture (settled + guessed words). */
    replyHeard: string;
    audioUrl: string | null;
    understand: AbortController | null;
    info: DriverInfo | null;
    truckId: number | null;
    dlg: DialogueState;
    /** Bumped for every effect that calls the server; a late answer of an older one is ignored. */
    opSeq: number;
    /** Bumped for every spoken line; "listen afterwards" only for the newest one. */
    sayToken: number;
    /** The app's last spoken line, to recognise its own voice leaking back into the mic. */
    lastSpoken: string | null;
    /** One quiet re-listen per question after an echo; a second echo counts as silence. */
    echoRetried: boolean;
    /** Quiet re-listens after hearing nothing, per question. */
    quiet: number;
    /** The trip's saved entries, and how far this phone's clock is from the server's. */
    recent: SavedEntry[];
    skewMs: number;
    /** False after the driver left this screen: late answers must not speak, listen or save. */
    alive: boolean;
    /** Bumped whenever the photo or its entry changes; a photo still being made smaller for an older one is dropped. */
    billSeq: number;
    billBusy: boolean;
    /** Photo of the bill for the entry under review. */
    bill: { blob: Blob; url: string } | null;
    /** Spends in a row that were not understood. */
    misses: number;
    /** ElevenLabs just failed: use the browser's recogniser until this time. */
    scribeDownUntil: number;
    /** Voice plan per language (voices load once). undefined = not looked up yet. */
    plans: Partial<Record<AppLang, VoicePlan | null>>;
    /** The signed-in driver: the outbox sends only his saves. */
    userId: number | null;
    /** This round began by typing or tapping: the driver is looking at the screen, so nothing is read out or listened for. */
    tapOnly: boolean;
    /** Keys of saves being sent right now, so the outbox does not send them too. */
    sending: Set<string>;
    /** The outbox is being sent; one round at a time. */
    flushing: boolean;
  }>({
    capture: null,
    captureSeq: 0,
    purpose: "spend",
    confirmTimer: undefined,
    settleTimer: undefined,
    replyHeard: "",
    audioUrl: null,
    understand: null,
    info: null,
    truckId: null,
    dlg: INITIAL_STATE,
    opSeq: 0,
    sayToken: 0,
    lastSpoken: null,
    echoRetried: false,
    quiet: 0,
    recent: [],
    skewMs: 0,
    alive: true,
    billSeq: 0,
    billBusy: false,
    bill: null,
    misses: 0,
    scribeDownUntil: 0,
    plans: {},
    userId: null,
    tapOnly: false,
    sending: new Set(),
    flushing: false,
  });

  useEffect(() => {
    const current = session.current;
    current.alive = true;
    return () => {
      current.alive = false;
      current.capture?.abort();
      current.capture = null;
      clearTimeout(current.confirmTimer);
      current.understand?.abort();
      cancelSpeech();
      if (current.audioUrl) URL.revokeObjectURL(current.audioUrl);
      if (current.bill) URL.revokeObjectURL(current.bill.url);
    };
  }, []);

  // Which optional voice features are on: the server only says yes or no, never sends a key.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/config", { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((raw: { sttProvider?: unknown; ttsProvider?: unknown } | null) => {
        // Settings can switch ElevenLabs off on this phone (sample accounts), to show the free fallback.
        const data = effectiveVoiceConfig(raw);
        setNaturalVoice(data?.ttsProvider === "elevenlabs");
        scribeOn.current = data?.sttProvider === "elevenlabs";
      })
      .catch(() => {
        // Unknown is fine: the browser's own voice and ears are used.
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

  /** The outbox (IndexedDB), opened on first use. */
  const outbox = useCallback(() => (box.current ??= browserStore()), []);

  /** Sends the saves kept on this phone. Safe to call often: one round at a time. */
  const flushNow = useCallback(async () => {
    const s = session.current;
    if (s.userId === null || s.flushing) return;
    s.flushing = true;
    try {
      const r = await flushOutbox(outbox(), s.userId, s.sending);
      if (!s.alive) return;
      setQueued(r.left);
      if (r.refused.length > 0) setUnsent((n) => n + r.refused.length);
      if (r.sent > 0 && s.truckId !== null) void loadInfo(s.truckId);
    } catch {
      // The outbox could not be read; the next round tries again.
    } finally {
      s.flushing = false;
    }
  }, [loadInfo, outbox]);

  // Send what is waiting when the screen opens and whenever the network comes back.
  const userId = me?.user.id ?? null;
  useEffect(() => {
    session.current.userId = userId;
    if (userId === null) return;
    void flushNow();
    const onOnline = () => void flushNow();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [userId, flushNow]);

  // While something waits, try again now and then ("online" is not always reported).
  useEffect(() => {
    if (queued === 0) return;
    const timer = setInterval(() => {
      if (!document.hidden) void flushNow();
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [queued, flushNow]);

  useEffect(() => {
    session.current.truckId = truckId;
    if (truckId === null) return;
    const controller = new AbortController();
    void loadInfo(truckId, controller.signal);
    return () => controller.abort();
  }, [truckId, loadInfo]);

  // No truck or no open trip yet: look again now and then, so the screen comes
  // alive as soon as the owner assigns a truck or starts a trip.
  const waitingForOwner = sessionStatus === "ready" && (!me?.truck || !me?.trip);
  useEffect(() => {
    if (!waitingForOwner) return;
    const timer = setInterval(() => {
      if (!document.hidden) void reloadMe();
    }, EMPTY_RECHECK_MS);
    return () => clearInterval(timer);
  }, [waitingForOwner, reloadMe]);

  // The trip on /api/me changed (started or settled): refresh the balance header.
  const meTripId = me?.trip?.id ?? null;
  useEffect(() => {
    if (truckId !== null && meTripId !== null) void loadInfo(truckId);
  }, [meTripId, truckId, loadInfo]);

  // "Woh 1800 UPI tha" right after saving: the dialogue looks at these.
  useEffect(() => {
    if (!overview) return;
    session.current.recent = overview.recent;
    session.current.skewMs = overview.serverTime - Date.now();
  }, [overview]);

  // ---- voice plan (which language the app can speak here) ---------------------

  /** Looks up (once per language) which voice reads back; null when the browser cannot speak. */
  const planFor = useCallback(async (l: AppLang): Promise<VoicePlan | null> => {
    const plans = session.current.plans;
    if (plans[l] !== undefined) return plans[l] ?? null;
    const plan = ttsSupported() ? planVoice(await loadVoices(), l) : null;
    plans[l] = plan;
    return plan;
  }, []);

  /** The dialogue's view of the world right now. */
  const contextNow = useCallback((): DialogueContext => {
    const s = session.current;
    const plan = s.plans[voiceLang] ?? null;
    const trip = s.info?.trip ?? null;
    return {
      lang,
      speakLang: plan ? plan.speakLang : readbackLang(lang),
      // Unknown truck info: let the save itself report the problem.
      tripOpen: s.info ? trip?.status === "open" : true,
      tripId: trip?.id ?? null,
      askPayment: true,
      recent: s.recent,
      now: Date.now() + s.skewMs,
    };
  }, [voiceLang, lang]);

  // ---- listening ------------------------------------------------------------

  const scribeReady = () => scribeOn.current && Date.now() >= session.current.scribeDownUntil;

  /** One more spend that was not understood; after two, offer big buttons instead of "again". */
  const missed = useCallback(() => {
    const s = session.current;
    s.misses += 1;
    if (s.misses < MISSES_BEFORE_TAP) return;
    s.misses = 0;
    setTapOpen(true);
  }, []);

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

  // Refs to functions defined below, so callbacks always call the latest version.
  const handlers = useRef<{
    spend: (result: VoiceCaptureResult) => void;
    confirm: (result: VoiceCaptureResult) => void;
    effects: (effects: Effect[], state: DialogueState, line: string | null) => void;
  }>({ spend: () => {}, confirm: () => {}, effects: () => {} });

  const beginCapture = useCallback(
    (purpose: CapturePurpose, captureLang: AppLang) => {
      const s = session.current;
      if (s.capture || !s.alive) return false;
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
        if (ring.current) ring.current.style.transform = "";
        handlers.current[purpose](result);
      };
      if (shouldRecordOnly(navigator.userAgent, scribeReady())) {
        setRecordOnly(purpose === "spend");
        s.capture = startClipCapture({
          answer: purpose === "confirm",
          isHeld: () => held.current,
          onListening: () => {
            setMic("listening");
            // No live words in this mode, so the phone also says "go" in the hand.
            navigator.vibrate?.(30);
          },
          onLevel: (level) => {
            if (ring.current) ring.current.style.transform = `scale(${1 + Math.min(0.22, level * 1.5)})`;
          },
          onDone,
        });
        return true;
      }
      setRecordOnly(false);
      s.capture = startVoiceCapture(
        {
          lang: captureLang,
          keepClip: purpose === "confirm",
          onListening: () => setMic("listening"),
          onInterim: setLive,
          onHeard: (heard) => {
            if (purpose !== "confirm") return;
            s.replyHeard = replyText(heard);
            // Stop early only on a SETTLED answer with nothing still being guessed, and
            // only after a short pause: an interim "sari" may still become "sari kaadu".
            clearTimeout(s.settleTimer);
            if (answerSettled(heard, coreLang(captureLang))) {
              s.settleTimer = setTimeout(() => s.capture?.stop(), CONFIRM_SETTLE_MS);
            }
          },
          onDone,
        },
        // An answer's clip is only for a second opinion by ElevenLabs; without it the recorder is skipped.
        purpose === "confirm" && !scribeReady() ? { ...browserVoiceEnv(), recorder: {} } : undefined,
      );
      if (purpose === "confirm") {
        s.confirmTimer = setTimeout(() => s.capture?.stop(), CONFIRM_LISTEN_MS);
      }
      return true;
    },
    [],
  );

  // ---- the dialogue -----------------------------------------------------------

  const setBill = useCallback((blob: Blob | null) => {
    const s = session.current;
    if (s.bill) URL.revokeObjectURL(s.bill.url);
    s.bill = blob && { blob, url: URL.createObjectURL(blob) };
    s.billSeq += 1;
    s.billBusy = false;
    setBillUrl(s.bill?.url ?? null);
    setBillBusy(false);
    setBillFailed(false);
  }, []);

  /** Feeds one event to the pure dialogue and runs what it asks for. */
  const dispatch = useCallback(
    (event: DialogueEvent) => {
      const s = session.current;
      if (!s.alive) return;
      const before = s.dlg;
      const { state, effects } = step(before, event, contextNow());
      // The line in the driver's own language and script (Task 19), shown and spoken.
      const line = spokenLine(state, voiceLang, idleReason(before, event));
      s.dlg = state;
      if (state.phase !== "idle") s.misses = 0;
      // A bill belongs to the entry being reviewed: once that is saved or dropped, so is the photo.
      if ((s.bill || s.billBusy) && (state.phase === "idle" || state.phase === "saved" || state.phase === "looking")) setBill(null);
      setDlgState(state);
      setSpoken(line);
      handlers.current.effects(effects, state, line);
    },
    [voiceLang, contextNow, setBill],
  );

  /** A tap (✓, ✗, a chip): stop talking and listening first, then answer. */
  const tap = useCallback(
    (event: DialogueEvent) => {
      cancelSpeech();
      dropCapture();
      dispatch(event);
    },
    [dispatch, dropCapture],
  );

  /** A spoken or typed answer while the app waits: the parser reads it on this device. */
  const answer = useCallback(
    (text: string) => {
      if (!isWaitingForDriver(session.current.dlg)) return;
      dispatch({ type: "utterance", text, result: parse(text, lang) });
    },
    [dispatch, lang],
  );

  /** Listen once for the answer (only if voice works here; chips, buttons and typing always do). */
  const listenForAnswer = useCallback(() => {
    const s = session.current;
    if (!isWaitingForDriver(s.dlg)) return;
    if (voiceBlocked || support === "unknown" || s.capture || !isOnline()) {
      setUiStep("waiting");
      return;
    }
    setUiStep("listening");
    beginCapture("confirm", voiceLang);
  }, [voiceLang, beginCapture, support, voiceBlocked]);

  /** Speak a line (it is already on screen); then, if asked, listen for the answer. */
  const sayThen = useCallback(
    async (text: string, listen: boolean) => {
      const s = session.current;
      const token = ++s.sayToken;
      s.lastSpoken = text;
      s.echoRetried = false;
      s.quiet = 0;
      if (listen) setUiStep("speaking");
      // ElevenLabs when the server has it on, else the phone's voice (speakNatural falls back).
      const res = await speakNatural(text, voiceLang);
      // Cancelled (a tap, the mic, a newer line): stop here.
      if (res.outcome === "cancelled" || token !== s.sayToken) return;
      if (!listen) return;
      // Let the speaker's tail fade before the mic opens, so it does not hear itself.
      const gap = shouldRecordOnly(navigator.userAgent, scribeReady()) ? ECHO_GAP_RECORD_MS : ECHO_GAP_MS;
      await new Promise((resolve) => setTimeout(resolve, gap));
      if (token !== s.sayToken) return;
      listenForAnswer();
    },
    [voiceLang, listenForAnswer],
  );

  const checkDuplicates = useCallback(
    async (entries: ParsedEntry[]) => {
      const s = session.current;
      const op = ++s.opSeq;
      const truck = s.info?.truck.id;
      const indexes: number[] = [];
      if (truck) {
        for (const [i, e] of entries.entries()) {
          try {
            const q = new URLSearchParams({ truckId: String(truck), category: e.category, amount: String(e.amount_inr) });
            const res = await fetch(`/api/entries/duplicate?${q}`, { cache: "no-store" });
            const data = (await res.json().catch(() => ({}))) as { duplicate?: unknown };
            if (res.ok && data.duplicate) indexes.push(i);
          } catch {
            // No answer: treat as "not a duplicate"; the save itself will report a network problem.
          }
        }
      }
      if (op === s.opSeq) dispatch({ type: "duplicates_checked", indexes });
    },
    [dispatch],
  );

  const lookupEntries = useCallback(async () => {
    const s = session.current;
    const op = ++s.opSeq;
    const truck = s.info?.truck.id;
    try {
      if (!truck) throw new Error("no truck");
      const res = await fetch(`/api/entries/list?truckId=${truck}&limit=200`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { entries?: SavedEntry[]; serverTime?: number };
      if (op === s.opSeq) dispatch({ type: "lookup_done", rows: data.entries ?? [], now: data.serverTime ?? Date.now() });
    } catch {
      if (op === s.opSeq) dispatch({ type: "lookup_failed" });
    }
  }, [dispatch]);

  /** PATCH one row to cancelled. Returns the HTTP status (0 = no network). */
  const patchCancelled = async (entryId: number, wholeBill = false): Promise<number> => {
    try {
      const res = await fetch(`/api/entries/${entryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(wholeBill ? { status: "cancelled", wholeBill } : { status: "cancelled" }),
      });
      return res.status;
    } catch {
      return 0;
    }
  };

  /**
   * Runs a `save` effect: the driver already said yes to exactly these entries.
   * The save goes into the phone's outbox first, then is sent with its one-time key.
   * No network or no clear answer: it stays in the outbox and the driver hears it
   * is kept on the phone. The server refusing it (trip closed...) is shown as before.
   */
  const saveEntries = useCallback(
    async (e: Extract<Effect, { type: "save" }>) => {
      const s = session.current;
      const op = ++s.opSeq;
      const driver = s.info;
      setUiStep("saving");
      if (!driver?.trip || s.userId === null) {
        dispatch({ type: "save_failed", message: saveErrorKey(-1) });
        return;
      }
      const where = whereNow();
      const clip = clipToSend(e.audio);
      const item: OutboxItem = {
        key: newSaveKey(),
        userId: s.userId,
        truckId: driver.truck.id,
        tripId: driver.trip.id,
        entries: e.entries,
        transcript: e.transcript,
        confirmedAt: Date.now() + s.skewMs,
        lat: where?.lat ?? null,
        lng: where?.lng ?? null,
        audio: clip,
        audioName: clip ? clipFileName(clip.type) : null,
        photo: s.bill?.blob ?? null,
        replaces: e.replaces,
        ...(e.replaceBill ? { replaceBill: true } : {}),
        bills: e.bills,
      };
      const store = outbox();
      s.sending.add(item.key);
      let result;
      try {
        await store.put(item).catch(() => undefined);
        result = await sendSave(item);
        if (result.kind !== "later") await store.remove(item.key).catch(() => undefined);
      } finally {
        s.sending.delete(item.key);
      }

      if (result.kind === "later") {
        // Kept on the phone: it goes by itself when the network is back.
        setNotice(null);
        setOutcome({ kind: "saved", count: e.entries.length, balanceInr: null, audioSaved: false, hadAudio: false, note: "entry.queued" });
        setQueued(await waitingCount(store, item.userId).catch(() => 1));
        if (op === s.opSeq) dispatch({ type: "save_done", count: e.entries.length });
        return;
      }
      if (result.kind === "refused") {
        const gone = result.body.error === "already_changed";
        if (gone) void loadInfo(driver.truck.id); // the list was out of date
        if (op === s.opSeq) dispatch({ type: "save_failed", message: gone ? "edit.gone" : saveErrorKey(result.status) });
        return;
      }

      const body = result.body;
      const note = e.replaces === null ? undefined : "entry.oldCancelled";
      setNotice(null);
      setOutcome({
        kind: "saved",
        count: e.entries.length,
        balanceInr: typeof body.balanceInr === "number" ? body.balanceInr : null,
        audioSaved: Boolean(body.audioSaved),
        hadAudio: e.audio !== null,
        note,
      });
      // Show the new balance at once, then re-read the header from the server.
      const current = s.info;
      if (current && current.truck.id === driver.truck.id && typeof body.balanceInr === "number") {
        const next = { ...current, balanceInr: body.balanceInr, balanceText: body.balanceText ?? null };
        s.info = next;
        setInfo(next);
      }
      void loadInfo(driver.truck.id);
      // The network works: send anything still waiting from before.
      void flushNow();
      if (op === s.opSeq) dispatch({ type: "save_done", count: e.entries.length });
    },
    [dispatch, flushNow, loadInfo, outbox, whereNow],
  );

  const cancelSaved = useCallback(
    async (entryId: number, wholeBill = false) => {
      const s = session.current;
      const op = ++s.opSeq;
      const status = await patchCancelled(entryId, wholeBill);
      if (op !== s.opSeq) return;
      if (status === 200) {
        if (s.info) void loadInfo(s.info.truck.id);
        dispatch({ type: "cancel_done" });
      } else dispatch({ type: "cancel_failed", message: cancelErrorKey(status) });
    },
    [dispatch, loadInfo],
  );

  const runEffects = useCallback(
    (effects: Effect[], state: DialogueState, line: string | null) => {
      let listens = false;
      for (const e of effects) {
        switch (e.type) {
          case "say":
            // Typed or tapped: the line is on screen already; no voice, no listening.
            if (session.current.tapOnly) break;
            listens ||= e.listen;
            void sayThen(line ?? message(t, e.text), e.listen);
            break;
          case "chime":
            playChime();
            break;
          case "offer_typing":
            // "giveUp" comes after two unclear answers already, so do not wait for another miss.
            if (state.phase === "idle" && state.message?.key === "giveUp") setTapOpen(true);
            else missed();
            break;
          case "check_duplicates":
            void checkDuplicates(e.entries);
            break;
          case "lookup_entries":
            void lookupEntries();
            break;
          case "save":
            void saveEntries(e);
            break;
          case "cancel_entry":
            void cancelSaved(e.entryId, e.wholeBill === true);
            break;
        }
      }
      // Waiting for an answer with nothing to say first: the buttons and chips wait.
      if (!listens && isWaitingForDriver(state)) setUiStep("waiting");
    },
    [cancelSaved, checkDuplicates, lookupEntries, missed, saveEntries, sayThen, t],
  );

  /** Nothing was heard: listen once more quietly, then let the dialogue ask again (or wait for a tap). */
  const heardNothing = useCallback(() => {
    const s = session.current;
    if (s.quiet < QUIET_RETRIES) {
      s.quiet += 1;
      listenForAnswer();
      return;
    }
    setUiStep("waiting");
    dispatch({ type: "silence" });
  }, [dispatch, listenForAnswer]);

  /** The driver's answer in words. */
  const takeReply = useCallback(
    (reply: string) => {
      const s = session.current;
      // The app's own question leaking back from the speaker is not an answer.
      if (isEcho(reply, s.lastSpoken)) {
        if (!s.echoRetried) {
          s.echoRetried = true;
          listenForAnswer();
        } else {
          setUiStep("waiting");
        }
        return;
      }
      // He answered by voice: from here on the app talks back again.
      s.tapOnly = false;
      setTapOnly(false);
      answer(reply);
    },
    [answer, listenForAnswer],
  );

  const handleConfirmCapture = useCallback(
    (result: VoiceCaptureResult) => {
      const s = session.current;
      if (!isWaitingForDriver(s.dlg)) return;
      // Judge the whole reply, including words still being guessed when listening stopped.
      const reply = finalReplyText(result.transcript, s.replyHeard);
      const { intent } = parse(reply, lang);
      const clear = reply !== "" && intent !== "unrecognised" && intent !== "empty";
      // ElevenLabs hears the answer: always on a phone, elsewhere when the browser did not get it.
      if (result.audio && !clear && scribeReady()) {
        const question = s.dlg;
        setUiStep("hearing");
        void transcribeClip(result.audio, voiceLang).then((text) => {
          // Answered by a tap meanwhile, or the driver left: this one is too late.
          if (!s.alive || s.dlg !== question || s.capture) return;
          if (text === null) s.scribeDownUntil = Date.now() + FALLBACK_MS;
          const heard = (text ?? reply).trim();
          if (heard) takeReply(heard);
          else heardNothing();
        });
        return;
      }
      if (reply && (result.outcome === "ok" || result.outcome === "noisy")) {
        takeReply(reply);
        return;
      }
      if (result.outcome === "empty" || result.outcome === "ok") {
        heardNothing();
        return;
      }
      setUiStep("waiting");
      if (result.outcome === "aborted") return;
      // The sheet already offers ✓ / ✗, chips and a keyboard button, so only say why voice stopped.
      if (VOICE_NOTICES[result.outcome].offerTyping) setNotice({ kind: result.outcome });
    },
    [voiceLang, heardNothing, lang, takeReply],
  );

  // ---- the seam -------------------------------------------------------------
  // Every finished new utterance: show what was heard, ask /api/understand, hand the
  // result to the dialogue (read-back, a question, a cancel, a fixed reply...).
  const onTranscript = useCallback<TranscriptHandler>(
    (text, audio, via = "typed") => {
      const s = session.current;
      // While the app waits for an answer, any utterance is that answer.
      if (isWaitingForDriver(s.dlg)) {
        answer(text);
        return;
      }
      if (isBusy(s.dlg)) return;
      // A new spend: typed means the driver is reading the screen, spoken means he is listening.
      s.tapOnly = via !== "voice";
      setTapOnly(s.tapOnly);
      if (s.audioUrl) URL.revokeObjectURL(s.audioUrl);
      s.audioUrl = audio ? URL.createObjectURL(audio) : null;
      setLastHeard({ text, via, audioUrl: s.audioUrl, audioBytes: audio?.size ?? 0 });
      setOutcome(null);

      s.understand?.abort();
      const controller = new AbortController();
      s.understand = controller;
      const utteranceLang = lang;
      setUnderstanding({ status: "loading" });
      Promise.all([requestUnderstanding(text, utteranceLang, controller.signal), planFor(voiceLang)])
        .then(([result, plan]) => {
          if (controller.signal.aborted) return;
          setVoicePlan(plan);
          setUnderstanding({ status: "done", result });
          dispatch({ type: "utterance", text, result, audio });
        })
        .catch(() => {
          if (!controller.signal.aborted) setUnderstanding({ status: "error" });
        })
        .finally(() => {
          if (s.understand === controller) s.understand = null;
        });
    },
    [answer, voiceLang, dispatch, lang, planFor],
  );

  /** A spend entered by tapping: straight to the read-back, there is nothing to understand. */
  const handleTapped = useCallback(
    (entries: ParsedEntry[]) => {
      const s = session.current;
      if (isBusy(s.dlg) || s.understand || !entries.length) return;
      // Two or three entries from the tap screen are one bill paid more than one way (lib/bills.ts).
      const text = entries.map((e) => `${t(categoryKey(e.category))} ${formatInr(e.amount_inr)}, ${t(paymentKey(e.payment_mode))}`).join(" + ");
      setNotice(null);
      setOutcome(null);
      setUnderstanding(null);
      if (s.audioUrl) URL.revokeObjectURL(s.audioUrl);
      s.audioUrl = null;
      setLastHeard({ text, via: "typed", audioUrl: null, audioBytes: 0 });
      s.tapOnly = true;
      setTapOnly(true);
      void planFor(voiceLang).then((plan) => {
        setVoicePlan(plan);
        dispatch({ type: "reset" });
        dispatch({
          type: "utterance",
          text,
          audio: null,
          result: {
            intent: "expense",
            entries,
            confidence: entries.map(() => ({ category: 1, amount_inr: 1, payment_mode: 1 })),
            ...(entries.length > 1 ? { bills: entries.map(() => 1) } : {}),
            needs_clarification: false,
            clarification_reason: null,
          },
        });
      });
    },
    [voiceLang, dispatch, planFor, t],
  );

  /** A saved entry from the list: the app shows old and new and asks for a yes. */
  const handleFromList = useCallback(
    (event: Extract<DialogueEvent, { type: "edit" | "remove" }>) => {
      const s = session.current;
      if (isBusy(s.dlg) || isWaitingForDriver(s.dlg) || s.understand || s.capture) return;
      setNotice(null);
      setOutcome(null);
      setUnderstanding(null);
      setLastHeard(null);
      void planFor(voiceLang).then((plan) => {
        setVoicePlan(plan);
        dispatch(event);
      });
    },
    [voiceLang, dispatch, planFor],
  );
  // ---------------------------------------------------------------------------

  const handleSpendCapture = useCallback(
    (result: VoiceCaptureResult) => {
      // ElevenLabs Scribe (when a key is set) re-hears the clip: it understands mixed
      // languages in one sentence, which the browser's one-language recogniser cannot.
      if ((result.outcome === "ok" || result.outcome === "noisy") && result.audio && scribeReady()) {
        const audio = result.audio;
        setUnderstanding({ status: "loading" });
        void transcribeClip(audio, voiceLang).then((text) => {
          if (!session.current.alive) return;
          // The service failed: for the next minutes the browser listens instead.
          if (text === null) session.current.scribeDownUntil = Date.now() + FALLBACK_MS;
          const heard = text ?? result.transcript;
          if (heard.trim()) {
            onTranscript(heard, audio, "voice");
          } else {
            setUnderstanding(null);
            setNotice({ kind: text === null ? "network" : "empty" });
            if (text === null && !isOnline()) setTapOpen(true);
            else missed();
          }
        });
        return;
      }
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
      // Silence and noise are also said out loud ("Kuch sunai nahi diya, phir se boliye").
      if (result.outcome === "empty" || result.outcome === "noisy") {
        void speakNatural(questionSpeech(result.outcome === "empty" ? "silence" : "noise", voiceLang), voiceLang);
      }
      // "Say it again" may help once; a blocked or missing mic will not get better.
      // The network went while listening: straight to tapping, which works without it.
      if (result.outcome === "network" && !isOnline()) setTapOpen(true);
      else if (result.outcome === "empty" || result.outcome === "noisy" || result.outcome === "network" || result.outcome === "error") missed();
      else setTapOpen(true);
    },
    [voiceLang, missed, onTranscript],
  );

  // The capture callbacks read these through a ref, so they always call the latest version.
  useEffect(() => {
    handlers.current = { spend: handleSpendCapture, confirm: handleConfirmCapture, effects: runEffects };
  }, [handleConfirmCapture, handleSpendCapture, runEffects]);

  /**
   * Opens the tap screen once the finger on the mic is lifted. Opened under the finger, the
   * lift (and its click) would land on the new sheet's backdrop and close it at once.
   */
  const openTapAfterPress = useCallback(() => {
    if (!held.current) {
      setTapOpen(true); // keyboard or screen reader: no finger to wait for
      return;
    }
    const lifted = () => {
      window.removeEventListener("pointerup", lifted, true);
      window.removeEventListener("pointercancel", lifted, true);
      // After the click that follows the lift has gone by.
      window.setTimeout(() => setTapOpen(true), 150);
    };
    window.addEventListener("pointerup", lifted, true);
    window.addEventListener("pointercancel", lifted, true);
  }, []);

  const startListening = useCallback(() => {
    const s = session.current;
    // No new capture while the last utterance is still being understood or saved.
    if (s.capture || s.understand || s.billBusy || isBusy(s.dlg)) return;
    if (voiceBlocked) {
      setNotice({ kind: support });
      openTapAfterPress();
      return;
    }
    // No network: listening would only fail. An answer is tapped; a new spend opens the tap screen.
    if (!isOnline()) {
      if (isWaitingForDriver(s.dlg)) setUiStep("waiting");
      else openTapAfterPress();
      return;
    }
    setNotice(null);
    if (isWaitingForDriver(s.dlg)) {
      // While the app waits for an answer, the mic listens for that answer.
      cancelSpeech();
      s.sayToken += 1;
      setUiStep("listening");
      beginCapture("confirm", voiceLang);
      return;
    }
    beginCapture("spend", voiceLang);
  }, [voiceLang, beginCapture, support, voiceBlocked, openTapAfterPress]);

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
      if (isWaitingForDriver(session.current.dlg)) {
        // A typed answer, like a spoken one.
        cancelSpeech();
        dropCapture();
        answer(text);
        return;
      }
      onTranscript(text, null, "typed");
    },
    [answer, dropCapture, onTranscript],
  );

  const bill = {
    url: billUrl,
    failed: billFailed,
    isSample: Boolean(me?.fleet.isSample),
    // The camera covers the page: stop talking and listening first.
    busy: billBusy,
    onOpen: () => {
      session.current.sayToken += 1; // a read-back that just ended must not open the mic now
      cancelSpeech();
      dropCapture();
      setUiStep("waiting");
    },
    onFile: (file: File) => {
      const s = session.current;
      if (s.dlg.phase !== "review") return;
      const seq = ++s.billSeq;
      s.billBusy = true;
      setBillBusy(true);
      void shrinkPhoto(file).then((blob) => {
        if (!s.alive || seq !== s.billSeq) return;
        if (blob) setBill(blob);
        else {
          s.billBusy = false;
          setBillBusy(false);
          setBillFailed(true);
        }
        listenForAnswer();
      });
    },
    onRemove: () => setBill(null),
  };

  const typingOpen = typingChoice === true;
  const busy = mic !== "idle";
  const waiting = isWaitingForDriver(dlg);
  const working = isBusy(dlg);
  const answerListening = waiting && ((busy && uiStep === "listening") || uiStep === "hearing");
  const understandingLoading = understanding?.status === "loading";
  const inDialogue = waiting || working;

  /** Slide the sheet away once nothing waits for the driver (the X, Escape, or after a pause). */
  const dismissSheet = useCallback(() => {
    const s = session.current;
    if (isWaitingForDriver(s.dlg) || isBusy(s.dlg) || s.understand) return;
    setOutcome(null);
    setLastHeard(null);
    setUnderstanding(null);
    dispatch({ type: "reset" });
  }, [dispatch]);

  const sheetOpen =
    inDialogue ||
    understanding !== null ||
    outcome !== null ||
    lastHeard !== null ||
    dlg.phase === "saved" ||
    (dlg.phase === "idle" && dlg.message !== null);
  const lingering =
    sheetOpen && !inDialogue && !busy && understanding?.status !== "loading" && understanding?.status !== "error";
  useEffect(() => {
    if (!lingering) return;
    const timer = setTimeout(dismissSheet, SHEET_LINGER_MS);
    return () => clearTimeout(timer);
  }, [lingering, dismissSheet, outcome, dlg]);

  const settingsLink = (
    <Link
      href="/settings"
      aria-label={t("settings.title")}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-gk-surface text-gk-subtle transition-colors hover:text-gk-text"
    >
      <Icon name="gear" size={24} />
    </Link>
  );

  // ---- before the mic: session, truck and trip ---------------------------------
  if (sessionStatus !== "ready" || !me) {
    return (
      <Screen>
        <div className="flex justify-end">{settingsLink}</div>
        <div className="flex flex-1 items-center justify-center">
          {sessionStatus === "error" ? (
            <EmptyState
              icon="warning"
              title={t("err.loadFailed")}
              action={
                <Button variant="secondary" onClick={() => void reloadMe()}>
                  {t("common.retry")}
                </Button>
              }
            />
          ) : (
            <Spinner size={32} label={t("common.loading")} />
          )}
        </div>
      </Screen>
    );
  }
  if (!me.truck || !me.trip) {
    return (
      <Screen>
        <header className="flex items-start justify-between gap-3 pt-2">
          <h1 className="min-w-0 break-words text-large-title font-semibold">
            {me.truck ? <TruckTitle name={me.truck.name} plate={me.truck.plate} size="lg" /> : t("app.name")}
          </h1>
          {settingsLink}
        </header>
        {/* Between trips: the last settled trip's pay, and "did you get it?". */}
        {me.truck && <DriverPay data={overview} cashInr={null} disabled={false} />}
        {/* Alone, the message sits in the middle; under a settled trip it follows the card. */}
        <div className={`flex justify-center ${overview?.settled ? "pt-6" : "flex-1 items-center"}`}>
          <EmptyState
            icon={me.truck ? "calendar" : "truck"}
            title={t(me.truck ? "empty.noTrip" : "empty.noTruck")}
            hint={t(me.truck ? "empty.noTripHint" : "empty.noTruckHint")}
          />
        </div>
      </Screen>
    );
  }

  const balance = info?.balanceInr ?? null;
  const trip = info?.trip ?? null;
  const tripClosed = trip?.status === "closed";
  const hint =
    mic === "starting"
      ? t("mic.starting")
      : mic === "listening"
        ? live || (recordOnly ? `${t("mic.listening")} ${t("mic.tapStop")}` : t("mic.listening"))
        : mic === "finishing" || understandingLoading
          ? t("mic.thinking")
          : voiceBlocked
            ? t(NOTICE_KEY[support as NoticeKind])
            : t("mic.hold");

  return (
    <Screen className="overflow-x-hidden">
      <header className="flex items-start justify-between gap-3 pt-1">
        <div className="min-w-0">
          <p className="text-callout text-gk-subtle">{me.user.name}</p>
          <h1 className="mt-0.5 min-w-0">
            <TruckTitle name={overview?.truck?.name ?? me.truck.name} plate={me.truck.plate} size="lg" />
          </h1>
        </div>
        {settingsLink}
      </header>

      <DriverTopStrip
        data={overview}
        cashInr={balance}
        placeholder={info ? "—" : "…"}
        fallbackTrip={trip ? { from: trip.from_city, to: trip.to_city } : null}
      />
      {tripClosed && (
        <p className="mt-3 inline-flex items-center gap-1.5 self-start rounded-full bg-gk-raised px-3 py-1 text-caption text-gk-subtle">
          <Icon name="lock" size={14} />
          {t("empty.tripClosed")}
        </p>
      )}
      {infoError && (
        <p role="alert" className="mt-3 text-caption text-gk-yellow">
          {t("err.staleData")}
        </p>
      )}
      {!online && (
        <p role="status" data-testid="offline-banner" className="mt-3 flex items-start gap-2 rounded-[12px] bg-gk-yellow/15 px-3 py-2 text-caption font-medium text-gk-yellow">
          <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1 break-words">{t("offline.banner")}</span>
        </p>
      )}
      {queued > 0 && (
        <p
          role="status"
          data-testid="outbox-waiting"
          className="mt-3 inline-flex items-center gap-1.5 self-start rounded-full bg-gk-yellow/15 px-3 py-1 text-caption font-medium text-gk-yellow"
        >
          <Icon name="refresh" size={14} />
          {t("queue.waiting", { count: queued })}
        </p>
      )}
      {unsent > 0 && (
        <div role="alert" className="mt-3 flex items-center gap-2 text-caption text-gk-yellow">
          <Icon name="warning" size={16} />
          <span className="min-w-0 flex-1 break-words">{t("queue.refused", { count: unsent })}</span>
          <button type="button" onClick={() => setUnsent(0)} className="min-h-12 shrink-0 px-2 font-semibold text-gk-text">
            {t("common.close")}
          </button>
        </div>
      )}

      <section aria-label={t("mic.label")} className="flex flex-col items-center justify-center gap-3 pt-4 pb-2">
        <MicButton
          state={mic}
          unavailable={voiceBlocked}
          onStart={startListening}
          onStop={stopListening}
          label={t("mic.label")}
          describedBy="mic-hint"
          ringRef={ring}
          heldRef={held}
          // Disabled while the last utterance is being understood or saved (startListening also refuses).
          disabled={understandingLoading || working}
        />
        <p
          id="mic-hint"
          aria-live="off"
          className={`min-h-12 max-w-xs break-words text-center text-body ${mic === "listening" && live ? "text-gk-text" : "text-gk-subtle"}`}
        >
          {hint}
        </p>
        {notice && !busy && (
          <p role="status" className="flex max-w-xs items-start gap-2 text-callout text-gk-yellow">
            <Icon name="warning" size={18} className="mt-0.5" />
            <span className="min-w-0 break-words">
              {t(NOTICE_KEY[notice.kind])}
              {notice.heard && <span className="block text-gk-subtle">“{notice.heard}”</span>}
            </span>
          </p>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-center gap-x-2">
        <Button
          variant={voiceBlocked ? "primary" : "plain"}
          size="md"
          icon="keypad"
          aria-haspopup="dialog"
          onClick={() => setTapOpen(true)}
          disabled={busy || understandingLoading || inDialogue}
          className={voiceBlocked ? "" : "text-gk-subtle"}
        >
          {t("tap.instead")}
        </Button>
        <TypeInstead
          open={typingOpen}
          onOpenChange={setTypingChoice}
          onSubmit={handleTyped}
          disabled={(busy && !answerListening) || understandingLoading || working}
        />
      </footer>
      <EditEntry
        entry={editing}
        onClose={() => setEditing(null)}
        onChange={(entry, fixed, bill) =>
          handleFromList({
            type: "edit",
            entry,
            fixed,
            bill,
            text: (bill?.fixed ?? [fixed]).map((e) => `${t(categoryKey(e.category))} ${formatInr(e.amount_inr)}, ${t(paymentKey(e.payment_mode))}`).join(" + "),
          })
        }
        onRemove={(entry, parts) => handleFromList({ type: "remove", entry, parts })}
      />
      <TapEntry open={tapOpen} onClose={() => setTapOpen(false)} onSubmit={handleTapped} />

      <DriverPay data={overview} cashInr={balance} disabled={busy || inDialogue} />
      <DriverDetails data={overview} onOpen={setEditing} disabled={busy || understandingLoading || inDialogue} />

      {overview?.trip && (
        <DeliverySlip
          key={overview.trip.id}
          tripId={overview.trip.id}
          count={overview.trip.slipCount}
          isSample={Boolean(me.fleet.isSample)}
          onSent={() => truckId !== null && void loadInfo(truckId)}
        />
      )}

      <Panel aria-label={t("loc.title")} className="mt-3">
        <SwitchRow
          icon="pin"
          label={t("loc.title")}
          hint={t("loc.hint")}
          checked={location.sharing}
          disabled={location.busy}
          onChange={(on) => void location.setSharing(on)}
        />
        {me.fleet.isSample && <p className="mt-2 text-caption text-gk-yellow">{t("loc.sample")}</p>}
        {location.problem && (
          <p role="alert" className="mt-2 text-caption text-gk-yellow">
            {t(location.problem === "blocked" ? "loc.blocked" : "loc.failed")}
          </p>
        )}
      </Panel>

      <DriverSheet
        open={sheetOpen}
        closable={!inDialogue && !understandingLoading}
        onClose={dismissSheet}
        dlg={dlg}
        uiStep={uiStep}
        plan={voicePlan}
        lang={lang}
        appLang={voiceLang}
        naturalVoice={naturalVoice}
        tapOnly={tapOnly}
        spoken={spoken}
        lastHeard={lastHeard}
        understanding={understanding}
        outcome={outcome}
        mic={mic}
        voiceBlocked={voiceBlocked}
        bill={bill}
        onYes={() => tap({ type: "tap_yes" })}
        onNo={() => tap({ type: "tap_no" })}
        onChip={(id) => tap({ type: "chip", id })}
        onMicStart={startListening}
        onMicStop={stopListening}
        onType={() => setTypingChoice(true)}
      />
    </Screen>
  );
}

/**
 * POST the transcript. With no network (or the server failing) the phone uses the
 * same built-in rule parser itself, so a spend can still be read back, confirmed
 * and kept in the outbox. Only a cancelled request rejects.
 */
async function requestUnderstanding(text: string, lang: Lang, signal: AbortSignal): Promise<UnderstandResult> {
  try {
    const res = await fetch("/api/understand", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang }),
      // AbortSignal.any is missing on older phone browsers: then only the driver's cancel applies.
      signal: typeof AbortSignal.any === "function" ? AbortSignal.any([signal, AbortSignal.timeout(UNDERSTAND_TIMEOUT_MS)]) : signal,
    });
    if (res.ok) return (await res.json()) as UnderstandResult;
  } catch (err) {
    if (signal.aborted) throw err;
  }
  return understandOnPhone(text, lang);
}

/** The rule parser on the phone, the same one the server runs first. */
function understandOnPhone(text: string, lang: Lang): UnderstandResult {
  return { ...parse(text, lang), source: "parser" };
}

