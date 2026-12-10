// POST /api/stt  (multipart: audio, lang) → { text, language }
// Optional ElevenLabs Scribe transcription of the driver's own clip, for mixed-language
// speech. Signed-in users only, so strangers cannot spend the account's credits.
// 404 key_not_set when no key: the screen then keeps the browser's transcript.

import { requireUser } from "@/lib/auth/guard";
import { limitResponse } from "@/lib/auth/rate";
import { DEFAULT_LANG, isAppLang } from "@/lib/langs";
import { MAX_CLIP_BYTES, readSttConfig, SttError, transcribe } from "@/lib/voice/scribe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const jsonError = (status: number, error: string, message: string) => Response.json({ error, message }, { status });

export async function POST(request: Request) {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  const slow = limitResponse("stt", me.value.user.id);
  if (slow) return slow;

  const config = readSttConfig();
  if (!config) return jsonError(404, "key_not_set", "ElevenLabs speech-to-text is not set up; using the browser's");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, "invalid", "Send multipart form data: audio, lang");
  }
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return jsonError(400, "invalid", "audio is required");
  if (audio.size > MAX_CLIP_BYTES) return jsonError(413, "too_large", "Clip is too large");
  if (audio.type && !audio.type.startsWith("audio/") && !audio.type.startsWith("video/webm")) {
    return jsonError(415, "bad_type", "Only audio clips are accepted");
  }
  const langField = form.get("lang");
  const lang = isAppLang(langField) ? langField : DEFAULT_LANG;

  try {
    const result = await transcribe(audio, lang, config);
    return Response.json(result);
  } catch (err) {
    const code = err instanceof SttError ? err.code : "error";
    console.warn(`[stt] ElevenLabs failed: ${code}`);
    return jsonError(502, "stt_failed", "Speech-to-text failed; using the browser's transcript");
  }
}
