import { requireUser } from "@/lib/auth/guard";
import { errorResponse } from "@/lib/owner-data";
import { ownerOverview } from "@/lib/overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/owner/overview (owner) → { todayInr, weekInr, week: [{ dayStart, spendInr }] × 7,
 * todayByCategory: [{ category, amountInr, count }], serverTime } for his own fleet only.
 */
export function GET(request: Request): Response {
  const me = requireUser(request, "owner");
  if (!me.ok) return me.response;
  try {
    return Response.json(ownerOverview(me.value.fleet.id));
  } catch (err) {
    return errorResponse(err);
  }
}
