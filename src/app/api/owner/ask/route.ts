import { askLedger } from "@/lib/ask/answer";
import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { DEFAULT_LANG, isAppLang } from "@/lib/langs";
import { errorResponse } from "@/lib/owner-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A spoken question is a sentence, not a page. */
const MAX_CHARS = 300;

/**
 * POST /api/owner/ask (owner) { text, lang } or { question, lang } → the answer
 * from his own fleet's ledger, a "which one?" list, or "unknown". It only reads,
 * the question is not stored, and it goes to no other service.
 */
export async function POST(request: Request): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  const lang = isAppLang(body?.lang) ? body.lang : DEFAULT_LANG;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!body || (!text && !body.question)) return jsonError(400, "invalid", "Send a question");
  if (text.length > MAX_CHARS) return jsonError(413, "too_long", `At most ${MAX_CHARS} characters`);
  try {
    return Response.json(askLedger(me.value.fleet, text ? { text } : { question: body.question }, lang));
  } catch (err) {
    return errorResponse(err);
  }
}
