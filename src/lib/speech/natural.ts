// speakNatural(text, lang): the ElevenLabs voice when the server has it
// switched on (GET /api/config → ttsProvider "elevenlabs"), else the browser
// voice. Any failure (no key, timeout, network, audio that will not play)
// falls back to the browser voice, so the driver always hears something.
// cancelSpeech() from tts.ts stops it too. Client-only at call time; safe to import on the server.
import type { AppLang } from "@/lib/langs";
import type { Lang } from "@/lib/types";
import { chunkSpeech } from "@/lib/voice/chunks";
import { cancelSpeech, onCancelSpeech, speak, type SpeakOptions, type SpeakResult, type SpeakText } from "./tts";

/** The bits of HTMLAudioElement we use. */
export interface AudioLike {
  play(): Promise<void> | void;
  pause(): void;
  onended: (() => void) | null;
  onerror: (() => void) | null;
}

export interface NaturalDeps {
  fetch?: typeof fetch;
  /** Makes a player for a blob URL (tests pass a fake). */
  makeAudio?: (url: string) => AudioLike;
  createUrl?: (blob: Blob) => string;
  revokeUrl?: (url: string) => void;
  /** The browser fallback (tests pass a fake). */
  speakBrowser?: (what: SpeakText | string, lang: Lang | AppLang, options?: SpeakOptions) => Promise<SpeakResult>;
}

let providerPromise: Promise<"browser" | "elevenlabs"> | null = null;

/** Asks /api/config once per page load which voice provider is on. Never rejects. */
export function ttsProviderOnce(doFetch: typeof fetch = globalThis.fetch): Promise<"browser" | "elevenlabs"> {
  providerPromise ??= (async () => {
    try {
      const res = await doFetch("/api/config", { cache: "no-store" });
      const body = (await res.json()) as { ttsProvider?: string };
      return body.ttsProvider === "elevenlabs" ? "elevenlabs" : "browser";
    } catch {
      return "browser";
    }
  })();
  return providerPromise;
}

/** Tests: forget the cached provider. */
export function resetTtsProvider(): void {
  providerPromise = null;
}

/** Bumped by cancelSpeech(), so a natural speak in progress knows it was stopped. */
let naturalGeneration = 0;
let stopAudio: (() => void) | null = null;
onCancelSpeech(() => {
  naturalGeneration += 1;
  stopAudio?.();
  stopAudio = null;
});

/** Plays one MP3 blob; resolves true when it ended, false on error or stop. */
function playBlob(blob: Blob, deps: Required<Pick<NaturalDeps, "makeAudio" | "createUrl" | "revokeUrl">>): Promise<boolean> {
  return new Promise((resolve) => {
    const url = deps.createUrl(blob);
    const audio = deps.makeAudio(url);
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      stopAudio = null;
      deps.revokeUrl(url);
      resolve(ok);
    };
    stopAudio = () => {
      try {
        audio.pause();
      } catch {
        // Already stopped.
      }
      finish(false);
    };
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    try {
      void Promise.resolve(audio.play()).catch(() => finish(false));
    } catch {
      finish(false);
    }
  });
}

/**
 * Speaks `what` with ElevenLabs when it is on, else (or on any error) with the
 * browser voice. Resolves when speaking has ended; never rejects. A
 * cancelSpeech() or a newer speak settles it as `cancelled`.
 */
export async function speakNatural(
  what: SpeakText | string,
  lang: AppLang,
  options: SpeakOptions = {},
  deps: NaturalDeps = {},
): Promise<SpeakResult> {
  const speakBrowser = deps.speakBrowser ?? speak;
  const input: SpeakText = typeof what === "string" ? { text: what } : what;
  const doFetch = deps.fetch ?? globalThis.fetch;
  cancelSpeech(options.env);
  const mine = naturalGeneration;

  if (typeof doFetch !== "function" || (await ttsProviderOnce(doFetch)) !== "elevenlabs") {
    return speakBrowser(input, lang, options);
  }
  const players = {
    makeAudio: deps.makeAudio ?? ((url: string) => new Audio(url) as unknown as AudioLike),
    createUrl: deps.createUrl ?? ((blob: Blob) => URL.createObjectURL(blob)),
    revokeUrl: deps.revokeUrl ?? ((url: string) => URL.revokeObjectURL(url)),
  };

  const chunks = chunkSpeech(input.text);
  let played = 0;
  for (const chunk of chunks) {
    if (mine !== naturalGeneration) return { outcome: "cancelled", plan: null, provider: "elevenlabs" };
    let blob: Blob | null = null;
    try {
      const res = await doFetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: chunk, lang }),
      });
      if (res.ok && (res.headers.get("content-type") ?? "").includes("audio")) blob = await res.blob();
    } catch {
      blob = null;
    }
    if (mine !== naturalGeneration) return { outcome: "cancelled", plan: null, provider: "elevenlabs" };
    const ok = blob ? await playBlob(blob, players) : false;
    if (mine !== naturalGeneration) return { outcome: "cancelled", plan: null, provider: "elevenlabs" };
    if (!ok) {
      // Say the rest (or all of it) with the browser voice.
      const rest = chunks.slice(played).join(" ");
      return speakBrowser(played === 0 ? input : { text: rest }, lang, options);
    }
    played += 1;
  }
  return { outcome: "spoken", plan: null, provider: "elevenlabs" };
}
