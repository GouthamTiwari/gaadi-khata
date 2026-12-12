import { askLedger } from "@/lib/ask/answer";
import { requireUser } from "@/lib/auth/guard";
import { limitResponse } from "@/lib/auth/rate";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { DEFAULT_LANG, isAppLang } from "@/lib/langs";
import { errorResponse } from "@/lib/owner-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A spoken question is a sentence, not a page. */
const MAX_CHARS = 300;

/**
 * POST /api/owner/ask (owner) { text, lang }, { question, lang } or { bhaada, lang } → the answer
 * from his own fleet's ledger, a "which one?" list, or "unknown". It only reads,
 * the question is not stored, and it goes to no other service.
 */
export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const slow = limitResponse("ask", me.value.user.id);
  if (slow) return slow;
  const body = await readJsonObject(request);
  const lang = isAppLang(body?.lang) ? body.lang : DEFAULT_LANG;
  // Optional: the language the answer is spoken in, when the owner set a separate voice language.
  const voiceLang = isAppLang(body?.voiceLang) ? body.voiceLang : lang;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!body || (!text && !body.question && !body.bhaada)) return jsonError(400, "invalid", "Send a question");
  if (text.length > MAX_CHARS) return jsonError(413, "too_long", `At most ${MAX_CHARS} characters`);
  try {
    const ask = text ? { text } : body.bhaada ? { bhaada: body.bhaada } : { question: body.question };
    const shown = askLedger(me.value.fleet, ask, lang);
    // The words on screen in `lang`, the spoken answer in `voiceLang` (reading a question does not depend on either).
    if (voiceLang === lang) return Response.json(shown);
    return Response.json({ ...shown, speech: askLedger(me.value.fleet, ask, voiceLang).speech });
  } catch (err) {
    return errorResponse(err);
  }
}
