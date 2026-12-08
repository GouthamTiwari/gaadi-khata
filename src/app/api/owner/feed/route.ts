import { requireUser } from "@/lib/auth/guard";
import { errorResponse } from "@/lib/owner-data";
import { etagOf, ownerFeed } from "@/lib/owner-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/owner/feed (owner) → trucks, newest entries, fleet, overview, live
 * locations and paper alerts in one answer. The screens ask every 5 s, so it
 * carries an ETag: nothing changed → 304 with no body. The server's clock is
 * in X-Server-Time (also on a 304), so "5 min ago" keeps moving.
 */
export function GET(request: Request): Response {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  try {
    const now = Date.now();
    const body = JSON.stringify(ownerFeed(me.value.fleet, now));
    const etag = etagOf(body);
    const headers = { ETag: etag, "X-Server-Time": String(now), "Cache-Control": "private, no-cache" };
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
  } catch (err) {
    return errorResponse(err);
  }
}
