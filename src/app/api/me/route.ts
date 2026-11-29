import { requireUser } from "@/lib/auth/guard";
import { jsonError, readJsonObject } from "@/lib/auth/http";
import { cleanLang } from "@/lib/auth/validate";
import { meJson, publicUser } from "@/lib/auth/views";
import { errorResponse } from "@/lib/owner-data";
import { setUserLang } from "@/lib/repo";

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

/** PATCH /api/me { lang } → { user }. 400 for a language outside the 10. */
export async function PATCH(request: Request): Promise<Response> {
  const me = requireUser(request);
  if (!me.ok) return me.response;
  const body = await readJsonObject(request);
  const lang = cleanLang(body?.lang);
  if (!lang) return jsonError(400, "invalid", "lang: one of the 10 app languages");
  try {
    return Response.json({ user: publicUser(setUserLang(me.value.user.id, lang)) });
  } catch (err) {
    return errorResponse(err);
  }
}
