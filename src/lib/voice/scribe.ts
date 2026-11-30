// Optional ElevenLabs Speech-to-Text (Scribe). Server-only.
//
// Why: the browser's recogniser listens in ONE language, but drivers mix
// languages in one sentence ("bara hazar, 80 liters petrol", Telugu with
// English numbers). Scribe hears mixed speech in 90+ languages. When a key is
// set, the clip the driver just recorded is sent here and Scribe's transcript
// replaces the browser's guess; any failure keeps the browser's text.
//
// On when ELEVENLABS_API_KEY is set (STT_PROVIDER=browser turns it off).
// The key goes only in the `xi-api-key` header and is never logged or returned.

import type { AppLang } from "@/lib/langs";

export const STT_URL = "https://api.elevenlabs.io/v1/speech-to-text";
export const DEFAULT_STT_MODEL = "scribe_v3";
export const STT_TIMEOUT_MS = 20_000;
export const MAX_CLIP_BYTES = 10 * 1024 * 1024;
/** Languages drivers mix into almost any sentence: English numbers and words, Hindi, Telugu. */
const SECONDARY = ["en", "hi", "te"] as const;

type Env = Record<string, string | undefined>;
const filled = (v: string | undefined) => (v && v.trim() !== "" ? v.trim() : null);

export interface SttConfig {
  apiKey: string;
  modelId: string;
}

export function readSttConfig(env: Env = process.env): SttConfig | null {
  if (filled(env.STT_PROVIDER)?.toLowerCase() === "browser") return null;
  const apiKey = filled(env.ELEVENLABS_API_KEY);
  if (!apiKey) return null;
  return { apiKey, modelId: filled(env.ELEVENLABS_STT_MODEL_ID) ?? DEFAULT_STT_MODEL };
}

/** What GET /api/config reports. Never exposes the key. */
export function sttProvider(env: Env = process.env): "browser" | "elevenlabs" {
  return readSttConfig(env) ? "elevenlabs" : "browser";
}

export class SttError extends Error {
  constructor(public code: "timeout" | "http" | "network" | "bad_reply", public status = 0) {
    super(`speech-to-text failed: ${code}${status ? ` ${status}` : ""}`);
  }
}

/** The multipart body. With `hinted`, the driver's language leads and the usual mix languages follow. */
export function sttForm(audio: Blob, lang: AppLang, modelId: string, hinted: boolean): FormData {
  const form = new FormData();
  form.append("model_id", modelId);
  form.append("file", audio, "clip.webm");
  form.append("tag_audio_events", "false");
  form.append("timestamps_granularity", "none");
  if (hinted) {
    form.append("language_code", lang);
    for (const code of SECONDARY) if (code !== lang) form.append("secondary_language_codes", code);
  }
  return form;
}

async function callScribe(form: FormData, config: SttConfig, fetchImpl: typeof fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STT_TIMEOUT_MS);
  try {
    const res = await fetchImpl(STT_URL, {
      method: "POST",
      headers: { "xi-api-key": config.apiKey },
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) throw new SttError("http", res.status);
    const data = (await res.json()) as { text?: unknown; language_code?: unknown };
    if (typeof data?.text !== "string") throw new SttError("bad_reply");
    return { text: data.text.trim(), language: typeof data.language_code === "string" ? data.language_code : null };
  } catch (err) {
    if (err instanceof SttError) throw err;
    if (controller.signal.aborted) throw new SttError("timeout");
    throw new SttError("network");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Transcribes one clip. Tries with language hints first (best for mixed speech);
 * if the service rejects the hints (a 4xx), retries once with automatic detection.
 */
export async function transcribe(
  audio: Blob,
  lang: AppLang,
  config: SttConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<{ text: string; language: string | null }> {
  try {
    return await callScribe(sttForm(audio, lang, config.modelId, true), config, fetchImpl);
  } catch (err) {
    const rejectedHints = err instanceof SttError && err.code === "http" && err.status >= 400 && err.status < 500
      && err.status !== 401 && err.status !== 429;
    if (!rejectedHints) throw err;
    return callScribe(sttForm(audio, lang, config.modelId, false), config, fetchImpl);
  }
}
