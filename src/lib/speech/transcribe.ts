// The browser side of the optional ElevenLabs transcription (POST /api/stt):
// sends a recorded clip and gets the words back. Used by the driver's mic and
// by the owner's "Ask".

import type { AppLang } from "@/lib/langs";

/** A slow network should not keep anyone waiting longer than this. */
const TRANSCRIBE_TIMEOUT_MS = 15_000;
/** After a failure, listen with the browser's own recogniser for this long. */
export const FALLBACK_MS = 2 * 60_000;

/** The words in the clip ("" = nobody spoke), or null when the service could not be used. */
export async function transcribeClip(audio: Blob, lang: AppLang): Promise<string | null> {
  try {
    const form = new FormData();
    form.append("audio", audio, "clip.webm");
    form.append("lang", lang);
    const res = await fetch("/api/stt", { method: "POST", body: form, signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = (await res.json()) as { text?: unknown };
    return typeof data.text === "string" ? data.text.trim() : null;
  } catch {
    return null;
  }
}
