import { requireUser } from "@/lib/auth/guard";
import { errorResponse } from "@/lib/owner-data";
import { driverOverview } from "@/lib/overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/driver/overview (driver) → { truck, trip, totals, today, diesel, recent[], serverTime }
 * for the signed-in driver's own assigned truck and its open trip only (no
 * truck id in the URL, so another truck can never be asked for). Owners → 403.
 */
export function GET(request: Request): Response {
  const me = requireUser(request, "driver");
  if (!me.ok) return me.response;
  try {
    return Response.json(driverOverview(me.value.user.id));
  } catch (err) {
    return errorResponse(err);
  }
}
