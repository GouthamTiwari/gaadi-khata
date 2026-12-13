// speakNatural(text, lang): the ElevenLabs voice when the server has it
// switched on (GET /api/config → ttsProvider "elevenlabs"), else the browser
// voice. Any failure (no key, timeout, network, audio that will not play)
// falls back to the browser voice, so the driver always hears something.
// cancelSpeech() from tts.ts stops it too. Client-only at call time; safe to import on the server.
import type { AppLang } from "@/lib/langs";
import type { Lang } from "@/lib/types";
import { chunkSpeech } from "@/lib/voice/chunks";
import { cancelSpeech, onCancelSpeech, speak, type SpeakOptions, type SpeakResult, type SpeakText } from "./tts";
import { voiceServiceOff } from "./voice-service";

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
  createUrl?: (source: Blob | MediaSource) => string;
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
      return body.ttsProvider === "elevenlabs" && !voiceServiceOff() ? "elevenlabs" : "browser";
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

const MP3 = "audio/mpeg";
/** No more sound for this long in the middle of a sentence: the connection is gone. */
const STALL_MS = 10_000;
/** A sentence of at most 400 characters is over long before this, whatever the player reports. */
const LONGEST_MS = 90_000;

type Reader = ReadableStreamDefaultReader<Uint8Array>;

/** Rejects when `work` takes longer than `ms`. */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("too slow")), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Pushes the pieces into the player in order. False when the answer broke off. */
async function feedSource(source: MediaSource, reader: Reader): Promise<boolean> {
  const once = (target: EventTarget, name: string) => new Promise((r) => target.addEventListener(name, r, { once: true }));
  try {
    if (source.readyState !== "open") await within(once(source, "sourceopen"), STALL_MS);
    const buffer = source.addSourceBuffer(MP3);
    for (;;) {
      const { done, value } = await within(reader.read(), STALL_MS);
      if (done) break;
      buffer.appendBuffer(value as Uint8Array<ArrayBuffer>);
      await within(once(buffer, "updateend"), STALL_MS);
    }
    source.endOfStream();
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays one answer: while it still arrives where the browser can do that (Chrome, Edge,
 * Android), else once it is complete. True when it was heard to the end, false on an error
 * or a stop. `wanted` is asked again before any sound is made.
 */
async function playAnswer(
  res: Response,
  deps: Required<Pick<NaturalDeps, "makeAudio" | "createUrl" | "revokeUrl">>,
  wanted: () => boolean,
): Promise<boolean> {
  const live = res.body !== null && typeof MediaSource !== "undefined" && MediaSource.isTypeSupported(MP3);
  const source = live ? new MediaSource() : await within(res.blob(), LONGEST_MS);
  const reader = live ? (res.body!.getReader() as Reader) : null;
  if (!wanted()) {
    void reader?.cancel().catch(() => {});
    return false;
  }
  return new Promise((resolve) => {
    const url = deps.createUrl(source);
    const audio = deps.makeAudio(url);
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(limit);
      if (stopAudio === stop) stopAudio = null;
      if (!ok) {
        try {
          audio.pause();
        } catch {
          // Already stopped.
        }
        void reader?.cancel().catch(() => {});
      }
      deps.revokeUrl(url);
      resolve(ok);
    };
    const stop = () => finish(false);
    const limit = setTimeout(() => finish(true), LONGEST_MS);
    stopAudio = stop;
    audio.onended = () => finish(true);
    audio.onerror = stop;
    if (reader) void feedSource(source as MediaSource, reader).then((whole) => whole || stop());
    try {
      void Promise.resolve(audio.play()).catch(stop);
    } catch {
      stop();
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
    createUrl: deps.createUrl ?? ((source: Blob | MediaSource) => URL.createObjectURL(source)),
    revokeUrl: deps.revokeUrl ?? ((url: string) => URL.revokeObjectURL(url)),
  };

  const chunks = chunkSpeech(input.text);
  let played = 0;
  for (const chunk of chunks) {
    if (mine !== naturalGeneration) return { outcome: "cancelled", plan: null, provider: "elevenlabs" };
    let sound: Response | null = null;
    try {
      const res = await doFetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: chunk, lang }),
      });
      if (res.ok && (res.headers.get("content-type") ?? "").includes("audio")) sound = res;
    } catch {
      sound = null;
    }
    if (mine !== naturalGeneration) return { outcome: "cancelled", plan: null, provider: "elevenlabs" };
    const ok = sound ? await playAnswer(sound, players, () => mine === naturalGeneration).catch(() => false) : false;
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
