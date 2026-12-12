import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { cleanLang } from "@/lib/auth/validate";
import { meJson, publicUser } from "@/lib/auth/views";
import { errorResponse } from "@/lib/owner-data";
import { getUser, setUserLang, setUserVoiceLang } from "@/lib/repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/me → { user, fleet, truck, trip }. For a driver, `truck` is his
 * assigned truck and `trip` its OPEN trip (either can be null: "ask your
 * owner"). For an owner both are null and fleet carries the joinCode.
 * 401 signed_out, 403 removed.
 */
export function GET(request: Request): Response {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  try {
    return Response.json(meJson(me.value.user, me.value.fleet));
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * PATCH /api/me { lang?, voiceLang? } → { user }. `lang` is the screen's language,
 * `voiceLang` the one the app listens and speaks in (null = the same as lang).
 * At least one is needed; a language outside the 10 is 400 and nothing changes.
 */
export async function PATCH(request: Request): Promise<Response> {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  const hasLang = body !== null && Object.hasOwn(body, "lang");
  const hasVoice = body !== null && Object.hasOwn(body, "voiceLang");
  if (!hasLang && !hasVoice) return jsonError(400, "invalid", "send lang and/or voiceLang");
  const lang = hasLang ? cleanLang(body.lang) : null;
  if (hasLang && !lang) return jsonError(400, "invalid", "lang: one of the 10 app languages");
  const voiceLang = hasVoice && body.voiceLang !== null ? cleanLang(body.voiceLang) : null;
  if (hasVoice && body.voiceLang !== null && !voiceLang) {
    return jsonError(400, "invalid", "voiceLang: one of the 10 app languages, or null for the same as lang");
  }
  try {
    const id = me.value.user.id;
    if (lang) setUserLang(id, lang);
    if (hasVoice) setUserVoiceLang(id, voiceLang);
    const user = getUser(id);
    if (!user) return jsonError(404, "not_found", "user not found");
    return Response.json({ user: publicUser(user) });
  } catch (err) {
    return errorResponse(err);
  }
}
