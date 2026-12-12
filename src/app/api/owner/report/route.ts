import { requireUser } from "@/lib/auth/guard";
import { jsonError } from "@/lib/auth/http";
import { errorResponse } from "@/lib/owner-data";
import { fleetReport } from "@/lib/owner-feed";
import { parseDays } from "@/lib/reports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/owner/report?days=7|30|90 (owner) → Report for his own fleet. Anything else → 400. */
export function GET(request: Request): Response {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  const days = parseDays(new URL(request.url).searchParams.get("days"));
  if (!days) return jsonError(400, "invalid", "days must be 7, 30 or 90");
  try {
    return Response.json(fleetReport(me.value.fleet.id, days));
  } catch (err) {
    return errorResponse(err);
  }
}
