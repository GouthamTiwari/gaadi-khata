import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { cleanId } from "@/lib/auth/validate";
import { translator } from "@/lib/i18n";
import { langOrDefault } from "@/lib/i18n/core";
import { errorResponse } from "@/lib/owner-data";
import { tripSheet } from "@/lib/owner-feed";
import { getTrip, getUser } from "@/lib/repo";
import { tripMessage, whatsappUrl } from "@/lib/trip-message";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/owner/trips/<id>/whatsapp (owner) → a tiny page that goes on to
 * WhatsApp with the trip's account written in the driver's language. A page, not
 * a redirect: in Indian scripts the link is several KB, too long for a header
 * on some servers. Nothing is sent until the owner picks a chat and taps send.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const id = cleanId((await params).id);
  if (!id) return jsonError(400, "invalid", "trip id must be a positive whole number");
  try {
    const sheet = tripSheet(me.value.fleet, id);
    const driverId = getTrip(id)?.driver_id;
    const lang = langOrDefault((driverId ? getUser(driverId)?.lang : null) ?? me.value.user.lang);
    // encodeURIComponent leaves no quote, < or & in the link, so it is safe inside the page.
    const url = whatsappUrl(tripMessage(sheet, lang, translator(lang)));
    return new Response(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="referrer" content="no-referrer">` +
        `<title>WhatsApp</title><meta http-equiv="refresh" content="0;url=${url}"><p><a href="${url}">WhatsApp</a></p>`,
      { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return errorResponse(err);
  }
}
