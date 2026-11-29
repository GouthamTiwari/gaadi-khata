"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { UnderstandResult } from "@/lib/ai";
import { formatInr } from "@/lib/money";
import { finalReplyText, replyText } from "@/lib/confirm-flow";
import {
  INITIAL_STATE,
  isBusy,
  isWaitingForDriver,
  step,
  type Ask,
  type DialogueContext,
  type DialogueEvent,
  type DialogueState,
  type Effect,
  type Prompt,
  type SavedEntry,
} from "@/lib/dialogue";
import { parse } from "@/lib/parser";
import { buildReadback, readbackLang } from "@/lib/readback";
import type { FieldConfidence, Lang, ParsedEntry } from "@/lib/types";
import {
  AUDIO_NOT_SAVED,
  DEFAULT_LANG,
  VOICE_NOTICES,
  browserVoiceEnv,
  detectVoiceSupport,
  startVoiceCapture,
  type HeardText,
  type NoticeKind,
  type VoiceCaptureHandle,
  type VoiceCaptureResult,
} from "@/lib/speech/stt";
import {
  NO_TTS_NOTE,
  TELUGU_FALLBACK_NOTE,
  cancelSpeech,
  loadVoices,
  planVoice,
  playChime,
  speak,
  ttsSupported,
  type VoicePlan,
} from "@/lib/speech/tts";
import ChoiceChips from "@/components/driver/ChoiceChips";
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

/** How long the automatic answer listening (haan / nahi, an amount, a choice) stays open. */
const CONFIRM_LISTEN_MS = 7000;
/** After a settled answer, wait this long for more words ("sari ... kaadu") before stopping. */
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

/** What happened to the last save; shown until the next utterance. */
type Outcome =
  | { kind: "saved"; count: number; balanceText: string | null; audioSaved: boolean; hadAudio: boolean; note?: string }
  | { kind: "discarded" };

/** "spend" = a new voice note (clip kept); "confirm" = an answer to the app's question (no clip). */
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

function cancelErrorText(status: number): string {
  if (status === 409) return "Trip is closed, cannot cancel / ट्रिप बंद है, कैंसिल नहीं हो सकता";
  if (status === 404) return "That entry was not found / वह एंट्री नहीं मिली";
  return "Could not cancel, please try again / कैंसिल नहीं हुआ, फिर से कोशिश करें";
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
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // The dialogue (src/lib/dialogue.ts) and what the screen is doing for it right now.
  const [dlg, setDlgState] = useState<DialogueState>(INITIAL_STATE);
  const [uiStep, setUiStep] = useState<ConfirmStep>("waiting");
  const [voicePlan, setVoicePlan] = useState<VoicePlan | null>(null);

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
    /** Voice plan per language (voices load once). undefined = not looked up yet. */
    plans: Partial<Record<Lang, VoicePlan | null>>;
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
    plans: {},
  });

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

  // ---- voice plan (which language the app can speak here) ---------------------

  /** Looks up (once per language) which voice reads back; null when the browser cannot speak. */
  const planFor = useCallback(async (l: Lang): Promise<VoicePlan | null> => {
    const plans = session.current.plans;
    if (plans[l] !== undefined) return plans[l] ?? null;
    const plan = ttsSupported() ? planVoice(await loadVoices(), l) : null;
    plans[l] = plan;
    return plan;
  }, []);

  /** The dialogue's view of the world right now. */
  const contextNow = useCallback((): DialogueContext => {
    const s = session.current;
    const plan = s.plans[lang] ?? null;
    const trip = s.info?.trip ?? null;
    return {
      lang,
      speakLang: plan ? plan.speakLang : readbackLang(lang),
      // Unknown truck info: let the save itself report the problem.
      tripOpen: s.info ? trip?.status === "open" : true,
      tripId: trip?.id ?? null,
    };
  }, [lang]);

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

  // Refs to functions defined below, so callbacks always call the latest version.
  const handlers = useRef<{
    spend: (result: VoiceCaptureResult) => void;
    confirm: (result: VoiceCaptureResult) => void;
    effects: (effects: Effect[], state: DialogueState) => void;
  }>({ spend: () => {}, confirm: () => {}, effects: () => {} });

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
            // Stop early only on a SETTLED answer with nothing still being guessed, and
            // only after a short pause: an interim "sari" may still become "sari kaadu".
            clearTimeout(s.settleTimer);
            if (answerSettled(heard, captureLang)) {
              s.settleTimer = setTimeout(() => s.capture?.stop(), CONFIRM_SETTLE_MS);
            }
          },
          onDone,
        },
        // An answer is not kept as a clip, so the recorder is skipped for it.
        purpose === "confirm" ? { ...browserVoiceEnv(), recorder: {} } : undefined,
      );
      if (purpose === "confirm") {
        s.confirmTimer = setTimeout(() => s.capture?.stop(), CONFIRM_LISTEN_MS);
      }
      return true;
    },
    [],
  );

  // ---- the dialogue -----------------------------------------------------------

  /** Feeds one event to the pure dialogue and runs what it asks for. */
  const dispatch = useCallback(
    (event: DialogueEvent) => {
      const s = session.current;
      const { state, effects } = step(s.dlg, event, contextNow());
      s.dlg = state;
      setDlgState(state);
      handlers.current.effects(effects, state);
    },
    [contextNow],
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
    if (voiceBlocked || support === "unknown" || s.capture) {
      setUiStep("waiting");
      return;
    }
    setUiStep("listening");
    beginCapture("confirm", lang);
  }, [beginCapture, lang, support, voiceBlocked]);

  /** Speak a line (it is already on screen); then, if asked, listen for the answer. */
  const sayThen = useCallback(
    async (text: string, listen: boolean) => {
      const s = session.current;
      const token = ++s.sayToken;
      const plan = s.plans[lang] ?? null;
      if (listen) setUiStep("speaking");
      if (plan) {
        const res = await speak(text, plan.speakLang);
        // Cancelled (a tap, the mic, a newer line): stop here.
        if (res.outcome === "cancelled" || token !== s.sayToken) return;
      }
      if (listen) listenForAnswer();
    },
    [lang, listenForAnswer],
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
  const patchCancelled = async (entryId: number): Promise<number> => {
    try {
      const res = await fetch(`/api/entries/${entryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
      return res.status;
    } catch {
      return 0;
    }
  };

  /** Runs a `save` effect: the driver already said yes to exactly these entries. */
  const saveEntries = useCallback(
    async (e: Extract<Effect, { type: "save" }>) => {
      const s = session.current;
      const op = ++s.opSeq;
      const driver = s.info;
      setUiStep("saving");
      if (!driver?.trip) {
        dispatch({ type: "save_failed", message: saveErrorText(-1, "truck not loaded") });
        return;
      }
      const form = new FormData();
      form.append("entries", JSON.stringify(e.entries));
      form.append("transcript", e.transcript);
      form.append("truckId", String(driver.truck.id));
      form.append("tripId", String(driver.trip.id));
      const clip = clipToSend(e.audio);
      if (clip) form.append("audio", clip, clipFileName(clip.type));

      let status = 0;
      let body: { balanceInr?: number | null; balanceText?: string | null; audioSaved?: boolean; message?: string } = {};
      try {
        const res = await fetch("/api/entries", { method: "POST", body: form });
        status = res.status;
        body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } catch {
        if (op === s.opSeq) dispatch({ type: "save_failed", message: saveErrorText(status, body.message) });
        return;
      }

      // A correction of a saved entry: the corrected copy is saved first, then the old row
      // is marked cancelled. If that step fails nothing is lost; the driver is told.
      let note: string | undefined;
      if (e.replaces !== null) {
        const patched = await patchCancelled(e.replaces);
        note =
          patched === 200
            ? "Old entry marked cancelled / पुरानी एंट्री कैंसिल हुई"
            : "Old entry could not be cancelled, please cancel it / पुरानी एंट्री कैंसिल नहीं हुई";
        // The POST reply's balance still counts the old row; read the balance again after the cancel.
        await loadInfo(driver.truck.id);
        const fresh = s.info;
        if (fresh && fresh.truck.id === driver.truck.id) {
          body = { ...body, balanceInr: fresh.balanceInr, balanceText: fresh.balanceText };
        }
      }
      setNotice(null);
      setOutcome({
        kind: "saved",
        count: e.entries.length,
        balanceText: body.balanceText ?? null,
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
      if (op === s.opSeq) dispatch({ type: "save_done", count: e.entries.length });
    },
    [dispatch, loadInfo],
  );

  const cancelSaved = useCallback(
    async (entryId: number) => {
      const s = session.current;
      const op = ++s.opSeq;
      const status = await patchCancelled(entryId);
      if (op !== s.opSeq) return;
      if (status === 200) {
        if (s.info) void loadInfo(s.info.truck.id);
        dispatch({ type: "cancel_done" });
      } else dispatch({ type: "cancel_failed", message: cancelErrorText(status) });
    },
    [dispatch, loadInfo],
  );

  const runEffects = useCallback(
    (effects: Effect[], state: DialogueState) => {
      let listens = false;
      for (const e of effects) {
        switch (e.type) {
          case "say":
            listens ||= e.listen;
            void sayThen(e.text, e.listen);
            break;
          case "chime":
            playChime();
            break;
          case "offer_typing":
            setTypingChoice(true);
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
            void cancelSaved(e.entryId);
            break;
        }
      }
      // Waiting for an answer with nothing to say first: the buttons and chips wait.
      if (!listens && isWaitingForDriver(state)) setUiStep("waiting");
    },
    [cancelSaved, checkDuplicates, lookupEntries, saveEntries, sayThen],
  );

  const handleConfirmCapture = useCallback(
    (result: VoiceCaptureResult) => {
      if (!isWaitingForDriver(session.current.dlg)) return;
      if (result.outcome === "ok" || (result.outcome === "noisy" && result.transcript)) {
        // Judge the whole reply, including words still being guessed when listening stopped.
        answer(finalReplyText(result.transcript, session.current.replyHeard));
        return;
      }
      setUiStep("waiting");
      if (result.outcome === "aborted") return;
      if (result.outcome === "empty") {
        // Silence: the dialogue re-asks once, then gives up to idle (never stuck asking).
        dispatch({ type: "silence" });
        return;
      }
      if (VOICE_NOTICES[result.outcome].offerTyping) {
        setNotice({ kind: result.outcome });
        setTypingChoice(true);
      }
    },
    [answer, dispatch],
  );

  const chooseTruck = useCallback(
    (id: number) => {
      saveTruckId(id);
      session.current.truckId = id;
      session.current.info = null;
      setInfo(null);
      setTruckId(id);
      dispatch({ type: "reset" });
    },
    [dispatch],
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
      if (s.audioUrl) URL.revokeObjectURL(s.audioUrl);
      s.audioUrl = audio ? URL.createObjectURL(audio) : null;
      setLastHeard({ text, via, audioUrl: s.audioUrl, audioBytes: audio?.size ?? 0 });
      setOutcome(null);

      s.understand?.abort();
      const controller = new AbortController();
      s.understand = controller;
      const utteranceLang = lang;
      setUnderstanding({ status: "loading" });
      Promise.all([requestUnderstanding(text, utteranceLang, controller.signal), planFor(utteranceLang)])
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
    [answer, dispatch, lang, planFor],
  );
  // ---------------------------------------------------------------------------

  const handleSpendCapture = useCallback(
    (result: VoiceCaptureResult) => {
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
        void planFor(lang).then((plan) => {
          if (plan) void speak(VOICE_NOTICES[result.outcome as NoticeKind].say, plan.speakLang);
        });
      }
      if (VOICE_NOTICES[result.outcome].offerTyping) setTypingChoice(true);
    },
    [lang, onTranscript, planFor],
  );

  // The capture callbacks read these through a ref, so they always call the latest version.
  useEffect(() => {
    handlers.current = { spend: handleSpendCapture, confirm: handleConfirmCapture, effects: runEffects };
  }, [handleConfirmCapture, handleSpendCapture, runEffects]);

  const startListening = useCallback(() => {
    const s = session.current;
    // No new capture while the last utterance is still being understood or saved.
    if (s.capture || s.understand || isBusy(s.dlg)) return;
    if (voiceBlocked) {
      setNotice({ kind: support });
      setTypingChoice(true);
      return;
    }
    setNotice(null);
    if (isWaitingForDriver(s.dlg)) {
      // While the app waits for an answer, the mic listens for that answer.
      cancelSpeech();
      s.sayToken += 1;
      setUiStep("listening");
      beginCapture("confirm", lang);
      return;
    }
    beginCapture("spend", lang);
  }, [beginCapture, lang, support, voiceBlocked]);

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

  const shownNotice: Notice | null = notice ?? (voiceBlocked ? { kind: support } : null);
  const typingOpen = typingChoice ?? voiceBlocked;
  const busy = mic !== "idle";
  const waiting = isWaitingForDriver(dlg);
  const working = isBusy(dlg);
  const answerListening = busy && waiting && uiStep === "listening";
  const understandingLoading = understanding?.status === "loading";
  const inDialogue = waiting || working;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-4 pb-10 pt-4">
      <DriverHeaderCard
        info={info}
        error={infoError}
        trucks={trucks}
        truckId={truckId}
        onChooseTruck={chooseTruck}
        locked={busy || inDialogue}
      />

      {aiEnabled === false && (
        <p className="rounded-xl border-2 border-blue-800 bg-blue-50 px-3 py-2 text-sm text-neutral-900">
          AI key not set, using built-in parser / AI key nahi hai, built-in parser chal raha hai
        </p>
      )}

      <LangChip value={lang} onChange={setLangChoice} disabled={busy || inDialogue} />

      <section aria-label="Speak a spend / खर्चा बोलिए" className="flex flex-col items-center gap-4 pt-2">
        {/* Disabled while the last utterance is being understood or saved (startListening also refuses). */}
        <fieldset disabled={understandingLoading || working} className="contents">
          <MicButton state={mic} unavailable={voiceBlocked} onStart={startListening} onStop={stopListening} />
        </fieldset>

        {busy && (
          <div className="w-full rounded-2xl border-2 border-red-700 bg-red-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
              {answerListening ? "Hearing your answer / जवाब सुन रहे हैं" : "Hearing / सुन रहे हैं"}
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
        {understanding && <UnderstandingPanel understanding={understanding} />}
        <DialoguePanel
          dlg={dlg}
          uiStep={uiStep}
          plan={voicePlan}
          lang={lang}
          onYes={() => tap({ type: "tap_yes" })}
          onNo={() => tap({ type: "tap_no" })}
          onChip={(id) => tap({ type: "chip", id })}
        />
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
        disabled={(busy && !answerListening) || understandingLoading || working}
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
      {outcome.note && <p className="mt-1 text-sm font-semibold text-neutral-900">{outcome.note}</p>}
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

function UnderstandingPanel({ understanding }: { understanding: Understanding }) {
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
  return (
    <p className="text-sm text-neutral-700">
      {result.source === "ai"
        ? "Understood by AI, checked by built-in parser / AI ने समझा, पार्सर ने जाँचा"
        : "Understood by built-in parser / बिल्ट-इन पार्सर ने समझा"}
      {result.aiNote && <span className="block">AI note / AI नोट: {result.aiNote}</span>}
    </p>
  );
}

// ---- the dialogue on screen ----------------------------------------------------

interface DialoguePanelProps {
  dlg: DialogueState;
  uiStep: ConfirmStep;
  plan: VoicePlan | null;
  lang: Lang;
  onYes: () => void;
  onNo: () => void;
  onChip: (id: string) => void;
}

/** Every question and reply the app speaks is also shown here as text. */
function DialoguePanel({ dlg, uiStep, plan, lang, onYes, onNo, onChip }: DialoguePanelProps) {
  const teluguFallback = Boolean(plan?.teluguFallback);
  const ttsMissing = plan === null;
  switch (dlg.phase) {
    case "review":
    case "checking":
    case "saving": {
      const { draft } = dlg;
      const prompt: Prompt =
        dlg.phase === "review" ? dlg.prompt : { text: buildReadback(draft.entries, plan?.speakLang ?? readbackLang(lang)) };
      const stepNow: ConfirmStep = dlg.phase !== "review" ? "saving" : dlg.error ? "error" : uiStep;
      return (
        <section aria-label="Check and confirm / जाँचिए और पक्का कीजिए" className="flex flex-col gap-3">
          <DraftCards entries={draft.entries} confidence={draft.confidence} />
          <ConfirmBar
            text={prompt.text}
            teluguText={prompt.teluguText ?? null}
            step={stepNow}
            teluguFallback={teluguFallback && Boolean(prompt.teluguText)}
            ttsMissing={ttsMissing}
            unclearReply={dlg.phase === "review" ? dlg.unclear : null}
            error={dlg.phase === "review" ? dlg.error : null}
            onYes={onYes}
            onNo={onNo}
          />
        </section>
      );
    }
    case "asking":
      return (
        <section aria-label="App asks / ऐप पूछ रहा है" className="flex flex-col gap-3">
          <AskCards ask={dlg.ask} />
          <QuestionBox
            prompt={dlg.prompt}
            ask={dlg.ask}
            chips={dlg.chips}
            step={uiStep}
            unclear={dlg.unclear}
            teluguFallback={teluguFallback}
            ttsMissing={ttsMissing}
            onChip={onChip}
            onSkip={onNo}
          />
        </section>
      );
    case "looking":
      return <StatusLine text="Looking at your saved entries… / आपकी सेव एंट्री देख रहे हैं…" />;
    case "cancelling":
      return <StatusLine text="Cancelling… / कैंसिल हो रहा है…" />;
    case "saved":
      // A save shows the green Saved box (with the balance); a cancel shows its line here.
      return dlg.kind === "cancelled" ? <SaysBox prompt={dlg.message} /> : null;
    case "idle":
      return dlg.message ? <SaysBox prompt={dlg.message} /> : null;
  }
}

function StatusLine({ text }: { text: string }) {
  return (
    <p role="status" className="rounded-2xl bg-neutral-100 p-3 text-base text-neutral-900">
      {text}
    </p>
  );
}

function SaysBox({ prompt }: { prompt: Prompt }) {
  return (
    <div className="rounded-2xl border-2 border-blue-800 bg-blue-50 p-3" data-testid="app-says">
      <p className="text-sm font-semibold text-neutral-800">App says / ऐप कह रहा है</p>
      <p className="break-words text-lg font-bold text-neutral-900">{prompt.text}</p>
      {prompt.teluguText && <p className="break-words text-base text-neutral-900">తెలుగు: {prompt.teluguText}</p>}
    </div>
  );
}

function DraftCards({ entries, confidence }: { entries: ParsedEntry[]; confidence: FieldConfidence[] }) {
  if (!entries.length) return null;
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-neutral-900">Check these / ये देखिए</h2>
        <span className="text-sm text-neutral-700">Not saved yet / अभी सेव नहीं हुआ</span>
      </div>
      <EntryCardList entries={entries} confidence={confidence} />
    </>
  );
}

/** The cards a question is about: the unsaved draft, or the saved row to cancel / change. */
function AskCards({ ask }: { ask: Ask }) {
  switch (ask.kind) {
    case "cancel":
      return (
        <>
          <h2 className="text-lg font-bold text-neutral-900">Saved entry / सेव एंट्री</h2>
          <EntryCardList entries={[ask.entry]} confidence={[{}]} />
        </>
      );
    case "edit_saved":
      return (
        <>
          <h2 className="text-lg font-bold text-neutral-900">Saved now / अभी सेव है</h2>
          <EntryCardList entries={[ask.entry]} confidence={[{}]} />
          <h2 className="text-lg font-bold text-neutral-900">Change to / बदलकर</h2>
          <EntryCardList entries={[ask.fixed]} confidence={[{}]} />
        </>
      );
    default:
      return <DraftCards entries={ask.draft.entries} confidence={ask.draft.confidence} />;
  }
}

const ASK_STEP_TEXT: Record<ConfirmStep, string> = {
  speaking: "Asking… / पूछ रहे हैं…",
  listening: "Listening for your answer… / जवाब सुन रहे हैं…",
  waiting: "Tap an answer, press the mic, or type below / जवाब दबाइए, माइक दबाकर बोलिए या नीचे लिखिए",
  saving: "Saving… / सेव हो रहा है…",
  error: "Not saved / सेव नहीं हुआ",
};

interface QuestionBoxProps {
  prompt: Prompt;
  ask: Ask;
  chips: Extract<DialogueState, { phase: "asking" }>["chips"];
  step: ConfirmStep;
  unclear: string | null;
  teluguFallback: boolean;
  ttsMissing: boolean;
  onChip: (id: string) => void;
  onSkip: () => void;
}

/** Yes/no questions carry their own ✓ / ✗ chips; the others get a separate "not now". */
const HAS_OWN_NO = new Set<Ask["kind"]>(["duplicate", "cancel", "edit_saved", "field"]);

function QuestionBox({ prompt, ask, chips, step: stepNow, unclear, teluguFallback, ttsMissing, onChip, onSkip }: QuestionBoxProps) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border-2 border-amber-600 bg-amber-50 p-4">
      <div>
        <p className="text-sm font-semibold text-neutral-800">App asks / ऐप पूछ रहा है</p>
        <p className="break-words text-xl font-bold text-neutral-900" data-testid="question-text">
          {prompt.text}
        </p>
        {prompt.teluguText && (
          <p className="mt-1 break-words text-base text-neutral-900">
            <span className="font-semibold">Telugu / తెలుగు:</span> {prompt.teluguText}
          </p>
        )}
      </div>
      {teluguFallback && prompt.teluguText && (
        <p className="rounded-lg bg-amber-100 px-2 py-1 text-sm text-neutral-900 ring-2 ring-amber-600">
          {TELUGU_FALLBACK_NOTE.en} / {TELUGU_FALLBACK_NOTE.hi} / {TELUGU_FALLBACK_NOTE.te}
        </p>
      )}
      {ttsMissing && (
        <p className="rounded-lg bg-neutral-200 px-2 py-1 text-sm text-neutral-900">
          {NO_TTS_NOTE.en} / {NO_TTS_NOTE.hi}
        </p>
      )}
      <p role="status" className="flex items-center gap-2 text-base font-semibold text-neutral-900">
        {stepNow === "listening" && (
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-red-700 motion-safe:animate-pulse" />
        )}
        {ASK_STEP_TEXT[stepNow]}
      </p>
      {unclear && (
        <p className="break-words text-sm text-neutral-800">
          Did not understand / समझ नहीं आया: “{unclear}”
        </p>
      )}
      <ChoiceChips chips={chips} onPick={onChip} label={prompt.text} />
      {!HAS_OWN_NO.has(ask.kind) && (
        <button
          type="button"
          onClick={onSkip}
          className="min-h-12 rounded-2xl border-2 border-red-800 bg-white px-3 text-base font-bold text-red-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 active:bg-red-50"
        >
          ✗ Not now, don&apos;t save / अभी नहीं, सेव मत करो
        </button>
      )}
    </div>
  );
}
