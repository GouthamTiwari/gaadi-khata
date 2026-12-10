// POST /api/tts { text, lang } → audio/mpeg from ElevenLabs, sent on while it is made (optional, Task 19).
//
// Off unless TTS_PROVIDER=elevenlabs and ELEVENLABS_API_KEY are both set; then
// it answers 404 { error: "key_not_set" } and the client uses the browser voice.
// Signed-in users only, so a stranger who finds the URL cannot spend the
// owner's ElevenLabs characters. The key stays on the server: it is never in a
// response body, a header we send back, or a log line.
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { requireUser } from "@/lib/auth/guard";
import { limitResponse } from "@/lib/auth/rate";
import { isAppLang } from "@/lib/langs";
import { MAX_TTS_CHARS } from "@/lib/voice/chunks";
import { readElevenLabsConfig, synthesize, TtsError } from "@/lib/voice/elevenlabs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  const slow = limitResponse("tts", me.value.user.id);
  if (slow) return slow;

  const config = readElevenLabsConfig();
  if (!config) return jsonError(404, "key_not_set", "ElevenLabs is not set up; using the browser voice");

  const body = await readJsonObject(request);
  const text = typeof body?.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  const lang = body?.lang;
  if (!text) return jsonError(400, "bad_text", "Send some text to speak");
  if (text.length > MAX_TTS_CHARS) return jsonError(413, "too_long", `At most ${MAX_TTS_CHARS} characters per request`);
  if (!isAppLang(lang)) return jsonError(400, "bad_lang", "Unknown language");

  try {
    const { audio, cached, modelId } = await synthesize(text, lang, config);
    return new Response(audio as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=86400",
        "X-TTS-Cache": cached ? "hit" : "miss",
        "X-TTS-Model": modelId,
      },
    });
  } catch (err) {
    // TtsError messages never contain the key; anything else gets a fixed message.
    const code = err instanceof TtsError ? err.code : "upstream";
    console.warn(`[tts] ElevenLabs failed: ${code}`);
    const status = code === "timeout" ? 504 : 502;
    return jsonError(status, `tts_${code}`, "Natural voice unavailable; using the browser voice");
  }
}
