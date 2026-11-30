// Optional natural voices through ElevenLabs text-to-speech (server only).
//
// On only when TTS_PROVIDER=elevenlabs AND ELEVENLABS_API_KEY is a non-empty
// string (Docker Compose sets declared-but-empty vars to "", which counts as
// not set). Otherwise POST /api/tts answers 404 key_not_set and the browser's
// own voice is used, so the app needs no key.
//
// Only the text to speak and the language code go to ElevenLabs: no audio, no
// names, no ledger data beyond that sentence. The key is read here, sent only
// in the `xi-api-key` header to api.elevenlabs.io, and never logged or returned.
//
// Model support per language was checked on https://elevenlabs.io/docs/overview/models
// on 2026-11-29 (see docs/changelogs/19-voice.md). Never import this file from
// client code: it uses node:fs and node:crypto.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AppLang } from "@/lib/langs";

export type TtsProvider = "browser" | "elevenlabs";

export const ELEVENLABS_URL = "https://api.elevenlabs.io/v1/text-to-speech";
/** ElevenLabs must answer within this long, or the client falls back to the browser voice. */
export const TTS_TIMEOUT_MS = 8_000;
/** Refuse absurd upstream bodies (a 400-character sentence is ~100 KB of MP3). */
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

/**
 * "Talia - Warm Soft Guide", an ElevenLabs Infinity voice (permanent, available
 * to every account). The older default voices expire on 31 Dec 2026, so none
 * of them is used here. Any voice from "My Voices" can be set instead.
 */
export const DEFAULT_VOICE_ID = "OZ0L6eISlOejga3XjDFt";

/** Which of our languages each known model speaks (ElevenLabs models page, 2026-11-29). */
export const MODEL_LANGS: Record<string, readonly AppLang[]> = {
  eleven_v4: ["hi", "bn", "mr", "te", "ta", "gu", "ur", "kn", "ml", "en"],
  eleven_v4_turbo: ["hi", "bn", "mr", "te", "ta", "gu", "ur", "kn", "ml", "en"],
  eleven_v3: ["hi", "bn", "mr", "te", "ta", "gu", "ur", "kn", "ml", "en"],
  eleven_v3_conversational: ["hi", "bn", "mr", "te", "ta", "gu", "ur", "kn", "ml", "en"],
  eleven_multilingual_v2: ["hi", "ta", "en"],
  eleven_flash_v2_5: ["hi", "ta", "en"],
  eleven_turbo_v2_5: ["hi", "ta", "en"],
  eleven_flash_v2: ["en"],
  eleven_turbo_v2: ["en"],
};

/**
 * Default model per language, chosen for speed: the driver waits for every
 * read-back. Measured on 30 Nov 2026 for one Hindi sentence: eleven_v4 3.6 s,
 * eleven_v4_turbo 1.4 s, eleven_flash_v2_5 0.4 s. Flash v2.5 only speaks Hindi,
 * Tamil and English, so the other seven use v4 turbo. ELEVENLABS_MODEL_ID
 * overrides it (e.g. eleven_v4 for the richest, slowest voice).
 */
export const DEFAULT_MODEL: Record<AppLang, string> = {
  hi: "eleven_flash_v2_5",
  bn: "eleven_v4_turbo",
  mr: "eleven_v4_turbo",
  te: "eleven_v4_turbo",
  ta: "eleven_flash_v2_5",
  gu: "eleven_v4_turbo",
  ur: "eleven_v4_turbo",
  kn: "eleven_v4_turbo",
  ml: "eleven_v4_turbo",
  en: "eleven_flash_v2_5",
};

/** The API reference says `language_code` "is not supported for multilingual_v2 models", so it is left out there. */
const NO_LANGUAGE_CODE = new Set(["eleven_multilingual_v2", "eleven_multilingual_v1"]);

export interface ElevenLabsConfig {
  apiKey: string;
  voiceId: string;
  /** ELEVENLABS_MODEL_ID, or null for the per-language default. */
  modelOverride: string | null;
}

type Env = Record<string, string | undefined>;

const filled = (v: string | undefined) => (v && v.trim() !== "" ? v.trim() : null);

/** The ElevenLabs settings, or null when the feature is off (provider not chosen or key empty). */
export function readElevenLabsConfig(env: Env = process.env): ElevenLabsConfig | null {
  if (filled(env.TTS_PROVIDER)?.toLowerCase() !== "elevenlabs") return null;
  const apiKey = filled(env.ELEVENLABS_API_KEY);
  if (!apiKey) return null;
  return {
    apiKey,
    voiceId: filled(env.ELEVENLABS_VOICE_ID) ?? DEFAULT_VOICE_ID,
    modelOverride: filled(env.ELEVENLABS_MODEL_ID),
  };
}

/** What GET /api/config reports. Never exposes the key. */
export function ttsProvider(env: Env = process.env): TtsProvider {
  return readElevenLabsConfig(env) ? "elevenlabs" : "browser";
}

/**
 * The model for one language. An override is used whenever it can speak the
 * language (or is a model this table does not know, e.g. a newer one);
 * a known model that cannot (say flash v2.5 for Telugu) falls back to the default.
 */
export function chooseModel(lang: AppLang, override: string | null = null): string {
  if (override) {
    const langs = MODEL_LANGS[override];
    if (!langs || langs.includes(lang)) return override;
  }
  return DEFAULT_MODEL[lang];
}

/** Request body for ElevenLabs "Create speech". */
export function requestBody(text: string, lang: AppLang, modelId: string): Record<string, string> {
  const body: Record<string, string> = { text, model_id: modelId };
  if (!NO_LANGUAGE_CODE.has(modelId)) body.language_code = lang;
  return body;
}

/** sha256 of model|voice|lang|text: the cache file name. Same sentence + same voice = same file. */
export function cacheKey(modelId: string, voiceId: string, lang: AppLang, text: string): string {
  return createHash("sha256").update(`${modelId}|${voiceId}|${lang}|${text}`).digest("hex");
}

export function cacheDir(dataDir: string): string {
  return path.join(dataDir, "tts-cache");
}

/** Empty DATA_DIR counts as unset (same rule as db.ts, without loading SQLite here). */
export function ttsDataDir(env: Env = process.env): string {
  return filled(env.DATA_DIR) ?? "./data";
}

export type TtsErrorCode = "timeout" | "upstream" | "bad_audio" | "network";

export class TtsError extends Error {
  constructor(
    public code: TtsErrorCode,
    message: string,
    /** Upstream HTTP status, when there was one. */
    public upstreamStatus?: number,
  ) {
    super(message);
    this.name = "TtsError";
  }
}

export interface SynthesizeDeps {
  fetch?: typeof fetch;
  dataDir?: string;
  timeoutMs?: number;
}

export interface SynthesizeResult {
  audio: Uint8Array;
  cached: boolean;
  modelId: string;
}

async function readCache(file: string): Promise<Uint8Array | null> {
  try {
    const buf = await readFile(file);
    return buf.length > 0 ? new Uint8Array(buf) : null;
  } catch {
    return null;
  }
}

/** Writes via a temp file + rename, so a half-written MP3 is never served. Cache failures are not errors. */
async function writeCache(file: string, audio: Uint8Array): Promise<void> {
  try {
    await mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, audio);
    await rename(tmp, file);
  } catch {
    console.warn("[tts] could not write the audio cache");
  }
}

async function callElevenLabs(
  text: string,
  lang: AppLang,
  modelId: string,
  config: ElevenLabsConfig,
  doFetch: typeof fetch,
  timeoutMs: number,
): Promise<Uint8Array> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await doFetch(`${ELEVENLABS_URL}/${encodeURIComponent(config.voiceId)}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "audio/mpeg", "xi-api-key": config.apiKey },
      body: JSON.stringify(requestBody(text, lang, modelId)),
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    if (controller.signal.aborted) throw new TtsError("timeout", "ElevenLabs did not answer in time");
    throw new TtsError("network", "Could not reach ElevenLabs");
  }
  try {
    if (!res.ok) throw new TtsError("upstream", `ElevenLabs answered ${res.status}`, res.status);
    const audio = new Uint8Array(await res.arrayBuffer());
    if (audio.length === 0 || audio.length > MAX_AUDIO_BYTES) throw new TtsError("bad_audio", "ElevenLabs sent no usable audio");
    return audio;
  } catch (err) {
    if (err instanceof TtsError) throw err;
    if (controller.signal.aborted) throw new TtsError("timeout", "ElevenLabs did not answer in time");
    throw new TtsError("network", "The ElevenLabs answer broke off");
  } finally {
    clearTimeout(timer);
  }
}

/** Identical requests at the same moment share one upstream call. */
const inFlight = new Map<string, Promise<SynthesizeResult>>();

/**
 * MP3 for `text` in `lang`: from the disk cache when this exact sentence was
 * made before with the same model and voice, else from ElevenLabs (then cached).
 * Throws TtsError (never containing the key) on timeout or upstream failure.
 */
export async function synthesize(
  text: string,
  lang: AppLang,
  config: ElevenLabsConfig,
  deps: SynthesizeDeps = {},
): Promise<SynthesizeResult> {
  const modelId = chooseModel(lang, config.modelOverride);
  const key = cacheKey(modelId, config.voiceId, lang, text);
  const file = path.join(cacheDir(deps.dataDir ?? ttsDataDir()), `${key}.mp3`);

  const hit = await readCache(file);
  if (hit) return { audio: hit, cached: true, modelId };

  const running = inFlight.get(file);
  if (running) return running;
  const job = (async () => {
    const audio = await callElevenLabs(
      text,
      lang,
      modelId,
      config,
      deps.fetch ?? globalThis.fetch,
      deps.timeoutMs ?? TTS_TIMEOUT_MS,
    );
    await writeCache(file, audio);
    return { audio, cached: false, modelId };
  })();
  inFlight.set(file, job);
  try {
    return await job;
  } finally {
    inFlight.delete(file);
  }
}
