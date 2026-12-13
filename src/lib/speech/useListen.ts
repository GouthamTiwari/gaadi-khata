"use client";

// One spoken sentence → text, for screens simpler than the driver's. The same
// rules as there: ElevenLabs hears the clip when the server has a key, the
// browser's recogniser otherwise (or after ElevenLabs failed).

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { AppLang } from "@/lib/langs";
import { effectiveVoiceConfig } from "./voice-service";
import {
  browserVoiceEnv,
  detectVoiceSupport,
  shouldRecordOnly,
  startClipCapture,
  startVoiceCapture,
  type NoticeKind,
  type VoiceCaptureHandle,
  type VoiceCaptureResult,
} from "./stt";
import { FALLBACK_MS, transcribeClip } from "./transcribe";

export type ListenState = "idle" | "starting" | "listening" | "finishing";

interface ListenHandlers {
  onText: (text: string) => void;
  /** Nothing usable was heard, and why. */
  onMiss: (kind: NoticeKind) => void;
}

export function useListen(lang: AppLang, { onText, onMiss }: ListenHandlers, held: RefObject<boolean>) {
  const [state, setState] = useState<ListenState>("idle");
  const [live, setLive] = useState("");
  const capture = useRef<VoiceCaptureHandle | null>(null);
  const serverHears = useRef(false);
  const downUntil = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    fetch("/api/config", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ sttProvider?: string }>) : null))
      .then((c) => {
        serverHears.current = effectiveVoiceConfig(c)?.sttProvider === "elevenlabs";
      })
      .catch(() => {
        // The browser's recogniser is used.
      });
    return () => {
      alive.current = false;
      capture.current?.abort();
    };
  }, []);

  const finish = useCallback(
    async (result: VoiceCaptureResult) => {
      capture.current = null;
      if (!alive.current) return;
      setLive("");
      const usable = result.outcome === "ok" || result.outcome === "noisy";
      let text = result.outcome === "ok" ? result.transcript : "";
      let failed = false;
      if (usable && result.audio && serverHears.current && Date.now() >= downUntil.current) {
        setState("finishing");
        const heard = await transcribeClip(result.audio, lang);
        if (!alive.current) return;
        failed = heard === null;
        if (failed) downUntil.current = Date.now() + FALLBACK_MS;
        text = heard ?? result.transcript;
      }
      setState("idle");
      if (text.trim()) onText(text.trim());
      else if (result.outcome !== "aborted") onMiss(failed ? "network" : usable ? "empty" : (result.outcome as NoticeKind));
    },
    [lang, onMiss, onText],
  );

  const start = useCallback(() => {
    if (capture.current || state !== "idle") return;
    const recordOnly = shouldRecordOnly(navigator.userAgent, serverHears.current && Date.now() >= downUntil.current);
    const support = detectVoiceSupport(browserVoiceEnv());
    if (!recordOnly && support !== "supported") {
      onMiss(support === "insecure" ? "insecure" : "unsupported");
      return;
    }
    setState("starting");
    const shared = { onListening: () => setState("listening"), onDone: (r: VoiceCaptureResult) => void finish(r) };
    capture.current = recordOnly ? startClipCapture({ ...shared, isHeld: () => held.current }) : startVoiceCapture({ lang, onInterim: setLive, ...shared });
  }, [finish, held, lang, onMiss, state]);

  const stop = useCallback(() => {
    if (!capture.current) return;
    setState("finishing");
    capture.current.stop();
  }, []);

  return { state, live, start, stop };
}
